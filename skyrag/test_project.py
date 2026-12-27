"""Tests that need no internet and no API key. Run: python -m pytest -q test_project.py"""
import hashlib
import json
import re
import shutil
import time

import httpx
import pytest
from fastapi.testclient import TestClient
from langchain_core.embeddings import Embeddings
from langchain_core.messages import AIMessage, ToolMessage

import agent
import app as web
import evaluate
import llm
import places
import rag
import sample
import sources
import traffic as traffic_module
from traffic import Traffic, shape


class WordEmbeddings(Embeddings):
    """Stand-in for Gemini embeddings: texts that share words get similar vectors."""

    def embed_query(self, text):
        v = [0.01] * 512
        for w in re.findall(r"[a-z0-9]+", text.lower()):
            v[int(hashlib.md5(w.encode()).hexdigest(), 16) % 512] += 1
        return v

    def embed_documents(self, texts):
        return [self.embed_query(t) for t in texts]


class Script:
    """Stand-in for Gemini: gives prepared replies, one after another."""

    def __init__(self, *replies):
        self.replies, self.seen = list(replies), []

    def bind_tools(self, tools):
        return self

    def invoke(self, messages):
        self.seen.append(messages)
        reply = self.replies.pop(0) if len(self.replies) > 1 else self.replies[0]
        return reply(messages) if callable(reply) else reply


def call(name, **args):
    return AIMessage("", tool_calls=[{"name": name, "args": args, "id": f"id{time.time_ns()}"}])


def no_internet(*a, **k):
    raise httpx.ConnectError("no internet")


@pytest.fixture(autouse=True)
def offline(monkeypatch, tmp_path):
    shutil.copytree("data/documents", tmp_path / "documents", ignore=lambda d, names: [n for n in names if n != "flight-guide.pdf"])
    monkeypatch.setattr(rag, "FOLDER", tmp_path / "documents")
    monkeypatch.setattr(rag, "DB_FOLDER", str(tmp_path / "db"))
    monkeypatch.setattr(llm, "embeddings", WordEmbeddings)
    monkeypatch.setattr(httpx, "get", no_internet)
    monkeypatch.setattr(traffic_module, "SAVED", str(tmp_path / "saved.json"))
    monkeypatch.setattr(traffic_module, "RECORDING", str(tmp_path / "saved.json"))   # not the real recording on this computer
    monkeypatch.setattr(web, "traffic", Traffic())
    for clear in (rag.store.cache_clear, rag.pages.cache_clear, sources.CACHE.clear):
        clear()
    yield
    rag.store.cache_clear()
    rag.pages.cache_clear()


def use(monkeypatch, *replies):
    script = Script(*replies)
    monkeypatch.setattr(llm, "chat", lambda: script)
    return script


# ---- places ----
def test_airports_and_flight_numbers():
    find = lambda t: places.find_airport(t)["iata"]
    assert [find(t) for t in ("Mumbai", "delhi", "bangalore", "VOPN" if False else "pune", "london", "goa", "lhr", "VABB")] == ["BOM", "DEL", "BLR", "PNQ", "LHR", "GOI", "LHR", "BOM"]
    assert places.find_airport("nowhere at all") is None
    assert places.to_callsign("6E 2341") == "IGO2341" and places.to_callsign("IGO2341") == "IGO2341"
    assert abs(places.distance_km(19.0887, 72.8679, 28.5556, 77.0952) - 1140) < 25


# ---- traffic ----
def state(icao, callsign, lat, lon, alt=9000, ground=False, speed=230, track=90, climb=0, squawk=None):
    return [icao, callsign, "India", int(time.time()), int(time.time()), lon, lat, alt, ground, speed, track, climb, None, alt, squawk, False, 0]


class Reply:
    def __init__(self, data, code=200, headers=None):
        self.data, self.status_code, self.headers = data, code, headers or {}

    def json(self):
        return self.data

    def raise_for_status(self):
        if self.status_code >= 400:
            raise httpx.HTTPError(f"status {self.status_code}")
        return self


def test_live_then_saved_then_simulated(monkeypatch):
    t = Traffic()
    t.refresh()
    assert t.mode == "simulated" and len(t.flights) > 500
    calls = []
    states = [state("aaa111", "IGO1  ", 19, 72), state("bbb222", "", 19, 72), state("ccc333", "AIC2", None, None), state("ddd444", "AIC3", 19, 72, ground=True)]
    monkeypatch.setattr(httpx, "get", lambda *a, **k: calls.append(1) or Reply({"states": states}))
    t = Traffic()
    t.refresh()
    t.refresh()
    assert t.mode == "live" and [f["cs"] for f in t.flights.values()] == ["IGO1"] and len(calls) == 1
    monkeypatch.setattr(httpx, "get", lambda *a, **k: calls.append(1) or Reply({}, 429, {"X-Rate-Limit-Retry-After-Seconds": "900"}))
    t = Traffic()
    t.refresh()
    assert t.mode == "saved" and t.wait_until > time.time() + 800
    t.refresh()
    assert len(calls) == 2                     # it waits and does not keep asking


def test_arrivals_departures_and_unusual():
    t, bom = Traffic(), places.find_airport("BOM")
    t.refresh()
    arriving = t.arriving(bom)
    assert arriving and all(f["climb"] < 0 and f["km"] <= 300 for f in arriving) and arriving == sorted(arriving, key=lambda f: f["eta_min"])
    assert not {f["id"] for f in arriving} & {f["id"] for f in t.leaving(bom)}
    assert {f["squawk"] for f in t.unusual()} == {"7700", "7600"}


def test_circling_is_measured():
    t = Traffic()
    t.refresh()
    assert shape(t.path(t.get(sample.HOLDING))).startswith("circling")
    other = next(f for f in t.flights.values() if f["id"] != "simhold")
    assert not shape(t.path(other)).startswith("circling")


# ---- look-ups ----
def test_route_that_does_not_fit_is_not_trusted(monkeypatch):
    port = lambda iata, lat, lon: {"iata_code": iata, "icao_code": iata, "name": iata, "municipality": iata, "country_iso_name": "XX", "latitude": lat, "longitude": lon}

    def get(url, **k):
        if "callsign" in url:
            return Reply({"response": {"flightroute": {"origin": port("JFK", 40.6, -73.8), "destination": port("LAX", 33.9, -118.4), "airline": {"name": "Test Air"}}}})
        if "aircraft" in url:
            return Reply({"response": {"aircraft": {"manufacturer": "Airbus", "type": "A320", "registration": "VT-XYZ", "registered_owner": "A Person"}}})
        return Reply({"path": []})
    monkeypatch.setattr(httpx, "get", get)
    f = {"id": "aaa111", "cs": "TST1", "lat": 19, "lon": 72, "alt": 9000, "speed": 230, "track": 90, "climb": 0, "squawk": "", "t": time.time()}
    d = agent.details(Traffic(), f)
    assert d["route"]["airline"] == "Test Air" and d["route_fits"] is False
    assert "A Person" not in json.dumps(d)     # owners stay private


# ---- documents ----
def test_guide_search_and_pages():
    found = rag.search("Why do planes fly in circles in a holding pattern?")
    assert found[0]["page"] == 1 and len(found) == 4 and found[0]["score"] >= found[1]["score"]


def test_answer_checks_its_sources(monkeypatch):
    use(monkeypatch, AIMessage('```json\n{"found": true, "answer": "An emergency.", "passages": [1, 9], "quote": "7700 means an emergency."}\n```'))
    a = rag.answer("What does the code 7700 mean?")
    assert a["found"] and len(a["sources"]) == 1 and a["sources"][0]["page"] == 4 and a["sources"][0]["quote"]
    use(monkeypatch, AIMessage('{"found": true, "answer": "Yes", "passages": [9], "quote": "made up"}'))
    assert rag.answer("Anything")["found"] is False


def pdf(text):
    from io import BytesIO

    from reportlab.pdfgen import canvas
    out = BytesIO()
    c = canvas.Canvas(out)
    c.drawString(50, 700, text)
    c.save()
    return out.getvalue()


def test_upload_and_remove():
    with TestClient(web.app) as client:
        send = lambda name, data: client.post("/api/library/upload", files={"file": (name, data, "application/pdf")})
        assert send("My Notes!.pdf", pdf("Zebra seating rules say that zebras always board the aircraft last of all.")).json() == {"name": "my-notes.pdf"}
        assert rag.search("zebra seating rules")[0]["document"] == "my-notes.pdf"
        assert send("My Notes!.pdf", pdf("again")).status_code == 400 and send("x.pdf", b"hello").status_code == 400 and send("empty.pdf", pdf("")).status_code == 400
        assert client.get("/api/library/my-notes.pdf/1").status_code == 200 and client.get("/api/library/..%2Fapp.py/1").status_code == 404
        assert len(client.post("/api/library/my-notes.pdf/remove", json={}).json()["documents"]) == 1
        assert all(p["document"] == "flight-guide.pdf" for p in rag.search("zebra seating rules"))
        client.post("/api/library/flight-guide.pdf/remove", json={})
        assert rag.documents() == ["flight-guide.pdf"]


# ---- the agent ----
def test_agent_uses_tools_moves_the_globe_and_cites(monkeypatch):
    script = use(monkeypatch, call("flight_details", flight="AI 2471"), call("search_library", question="why planes fly in circles holding pattern"),
                 AIMessage("It has turned about six times, so it is likely waiting to land [1]. Made up [7]."))
    r = agent.ask(Traffic(), "Why is AI 2471 circling?")
    assert r["scene"]["select"] == "simhold" and r["scene"]["view"]["km"] == 700
    assert "[7]" not in r["answer"] and [s["number"] for s in r["sources"]] == [1] and [s["tool"] for s in r["steps"]] == ["flight_details", "search_library"]
    result = next(m for m in script.seen[1] if isinstance(m, ToolMessage))
    assert "circling" in result.content and "Mumbai" in result.content
    assert "SIMULATED" in script.seen[0][0].content


def test_agent_finds_planes_and_reports_problems(monkeypatch):
    use(monkeypatch, call("find_flights", place="Mumbai", direction="arriving"), AIMessage("Done"))
    r = agent.ask(Traffic(), "Landing in Mumbai?")
    assert r["scene"]["airport"] == "BOM" and r["scene"]["flights"] and r["steps"][0]["count"] == len(r["scene"]["flights"])
    use(monkeypatch, call("find_flights", place="me"), call("no_such_tool"), AIMessage("Please share your location."))
    r = agent.ask(Traffic(), "What is above me?")
    assert "not shared" in r["steps"][0]["problem"] and "failed" in r["steps"][1]["problem"]
    use(monkeypatch, call("find_flights", airline="IndiGo"), AIMessage("Done"))
    assert agent.ask(Traffic(), "IndiGo planes?")["steps"][0]["count"] > 20


def test_agent_always_stops(monkeypatch):
    use(monkeypatch, lambda m: call("unusual_flights") if len(m) < 40 else AIMessage("x"))
    with pytest.raises(ValueError):
        agent.ask(Traffic(), "Loop forever")


# ---- the website ----
def test_web_routes(monkeypatch):
    with TestClient(web.app) as client:
        d = client.get("/api/flights").json()
        assert d["mode"] == "simulated" and len(d["flights"][0]) == len(d["fields"])
        one = client.get("/api/flight/" + sample.HOLDING).json()
        assert one["route"]["to"]["iata"] == "BOM" and one["route_fits"] and one["path_shape"].startswith("circling")
        assert client.get("/api/flight/NOPE99").status_code == 404 and client.get("/api/weather/BOM").json() == {"weather": None}
        use(monkeypatch, AIMessage("Hello."))
        assert client.post("/api/ask", json={"question": "Hi"}).json()["answer"] == "Hello."
        assert client.post("/api/ask", json={"question": "Hi", "selected": "bad value!"}).status_code == 422
        monkeypatch.setattr(llm, "chat", no_internet)
        assert client.post("/api/ask", json={"question": "Hi"}).status_code == 503
        for page in ("", "globe.html", "airport.html", "library.html", "world.json", "documents/flight-guide.pdf"):
            assert client.get("/" + page).status_code == 200


def test_weather_is_read(monkeypatch):
    monkeypatch.setattr(httpx, "get", lambda *a, **k: Reply([{"rawOb": "METAR VABB", "temp": 27, "dewp": 24, "wdir": 270, "wspd": 8, "visib": 2.5, "clouds": [{"cover": "FEW", "base": 2000}]}]))
    w = sources.weather(places.find_airport("BOM"))
    assert w["temperature_c"] == 27 and w["clouds"] == ["FEW 2000"]


def test_scoring():
    assert evaluate.is_correct({"found": True, "answer": "It means an emergency."}, 4, [["emergency"]])
    assert evaluate.is_correct({"found": False, "answer": ""}, None, []) and not evaluate.is_correct({"found": True, "answer": "Lots"}, None, [])


def test_satellites(monkeypatch):
    import satellites as s
    from datetime import datetime, timedelta, timezone
    epoch = (datetime.now(timezone.utc) - timedelta(hours=6)).strftime("%Y-%m-%dT%H:%M:%S.%f")
    row = lambda name, number, turns, tilt: [name, "1998-067A", epoch, turns, .0006, tilt, 120.0, 80.0, 30.0, 0, "U", number, 999, 1, .0001, .0001, 0]
    now = time.time()
    monkeypatch.setattr(s, "memory", {"stations": {"time": now, "rows": [row("ISS (ZARYA)", 25544, 15.5, 51.64)]}, "gps-ops": {"time": now, "rows": [row(f"GPS {i}", 40000 + i, 2.0056, 55) for i in range(3)]}, "weather": {"time": now, "rows": []}, "starlink": {"time": now, "rows": []}})
    s.items.cache_clear()
    iss = s.find("ISS")[0]
    assert iss["name"] == "International Space Station" and 380 < iss["height_km"] < 470 and 27000 < iss["speed_kmh"] < 28200 and abs(iss["lat"]) < 52
    assert len(s.find("GPS satellites")) == 3 and 19500 < s.find("GPS")[0]["height_km"] < 20700
    assert round(s.elevation({"lat": iss["lat"], "lon": iss["lon"]}, iss)) == 90 and s.elevation({"lat": -iss["lat"], "lon": iss["lon"] - 180}, iss) < 0
    scene = {"passages": []}
    tool = {t.name: t for t in agent.make_tools(Traffic(), scene, None)}["find_satellites"]
    assert tool.invoke({"name": "ISS"})["count"] == 1 and scene["satellite"] == 25544 and scene["view"]["km"] == 5000
    assert "problem" in tool.invoke({"place": "me"})
    s.items.cache_clear()
