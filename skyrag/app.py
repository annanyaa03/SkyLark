"""Web server. Start it with: python app.py"""
import json
import logging
import os
from pathlib import Path

os.chdir(Path(__file__).resolve().parent)   # first, because the files below are read from this folder

import uvicorn
from fastapi import FastAPI, File, HTTPException, Response, UploadFile
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import sources
from details import details
from places import find_airport
from traffic import Traffic

HOSTED = bool(os.getenv("VERCEL"))   # on Vercel the project folder cannot be changed
log = logging.getLogger("uvicorn.error")
traffic = Traffic()
app = FastAPI(title="SkyLark")   # no middleware here: with it, Vercel sends every picture and script through Python, which is slow


class AskBody(BaseModel):
    question: str = Field(min_length=1, max_length=300)
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)
    selected: str | None = Field(None, max_length=12, pattern=r"^[A-Za-z0-9]+$")


class LibraryBody(BaseModel):
    question: str = Field(min_length=1, max_length=300)


def ai_call(function, *values):
    """Run something that needs Gemini, and give the page a clear message if it fails."""
    try:
        return function(*values)
    except Exception as e:
        log.warning("%s failed: %s", function.__name__, e)
        raise HTTPException(503, "The AI did not answer. The reason is in the terminal.")


def can_change():
    if HOSTED:
        raise HTTPException(400, "Documents can only be added or removed in the copy on your own computer.")


@app.get("/api/flights")
def flights(response: Response):
    if not traffic.start():
        traffic.refresh(wait=traffic.mode != "saved")
    response.headers["Cache-Control"] = "public, max-age=0, s-maxage=60, stale-while-revalidate=300"   # on Vercel, visitors share one copy for a minute
    fields = ("id", "cs", "country", "lat", "lon", "alt", "speed", "track", "climb", "squawk", "t")
    return {"mode": traffic.mode, "taken_at": traffic.taken_at, "fields": fields, "flights": [[f[k] for k in fields] for f in traffic.flights.values()]}


@app.get("/api/flight/{key}")
def flight(key: str):
    f = traffic.get(key)
    if not f:
        raise HTTPException(404, "That plane is no longer on the map.")
    return details(traffic, f)


@app.get("/api/satellites")
def satellite_orbits(response: Response):
    import satellites
    data = satellites.load()
    if not data:
        raise HTTPException(503, "Satellite data is not available right now.")
    response.headers["Cache-Control"] = "public, max-age=1800, s-maxage=3600"
    return {"fields": satellites.FIELDS, "groups": {g: d["rows"] for g, d in data.items()}, "friendly": satellites.FRIENDLY}


@app.get("/api/weather/{code}")
def weather(code: str):
    airport = find_airport(code)
    if not airport:
        raise HTTPException(404, "No airport has that code.")
    return {"weather": sources.weather(airport)}


@app.post("/api/ask")
def ask(body: AskBody):
    import agent   # the AI libraries are large, so they load with the first question and not with the map
    here = (body.lat, body.lon) if body.lat is not None and body.lon is not None else None
    return ai_call(agent.ask, traffic, body.question, here, body.selected)


@app.get("/api/library")
def library():
    import rag
    file = Path("results.json")
    return {"documents": [{"name": d, "pages": len(rag.pages(d)), "fixed": d == "flight-guide.pdf"} for d in rag.documents()], "results": json.loads(file.read_text(encoding="utf-8")) if file.exists() else None}


@app.post("/api/library/ask")
def library_ask(body: LibraryBody):
    import rag
    return ai_call(rag.answer, body.question)


@app.get("/api/library/{name}/{page}")
def library_page(name: str, page: int):
    import rag
    if name not in rag.documents() or not 1 <= page <= len(rag.pages(name)):
        raise HTTPException(404, "That page is not in the library.")
    return {"text": rag.pages(name)[page - 1], "pages": len(rag.pages(name))}


@app.post("/api/library/upload")
def upload(file: UploadFile = File()):
    can_change()
    import rag
    data = file.file.read(15_000_001)
    if len(data) > 15_000_000:
        raise HTTPException(413, "The file is larger than 15 MB.")
    try:
        return {"name": rag.add(file.filename or "document", data)}
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        log.warning("Upload failed: %s", e)
        raise HTTPException(503, "The document could not be added. The reason is in the terminal.")


@app.post("/api/library/{name}/remove")
def remove(name: str):
    can_change()
    import rag
    ai_call(rag.remove, name)
    return library()


_TTS_CACHE: dict[tuple[str, str, str], bytes] = {}
_TTS_VOICES = {
    "en-US-GuyNeural",
    "en-US-AndrewNeural",
    "en-US-BrianNeural",
    "en-US-AriaNeural",
    "en-US-AvaNeural",
    "en-IN-PrabhatNeural",
    "en-IN-NeerjaNeural",
}


@app.get("/api/tts")
async def tts(text: str, voice: str = "en-US-GuyNeural", rate: str = "+12%"):
    clean = text.strip()
    if not clean or len(clean) > 600:
        raise HTTPException(400, "Invalid text length.")
    chosen = voice if voice in _TTS_VOICES else "en-US-GuyNeural"
    safe_rate = rate if len(rate) <= 6 and rate.endswith("%") and rate[0] in "+-" else "+12%"
    key = (chosen, safe_rate, clean)
    audio = _TTS_CACHE.get(key)
    if audio is None:
        try:
            import edge_tts
            comm = edge_tts.Communicate(clean, chosen, rate=safe_rate)
            chunks = bytearray()
            async for chunk in comm.stream():
                if chunk.get("type") == "audio":
                    chunks.extend(chunk["data"])
            if not chunks:
                raise RuntimeError("Empty audio stream")
            audio = bytes(chunks)
            if len(_TTS_CACHE) >= 64:
                _TTS_CACHE.pop(next(iter(_TTS_CACHE)))
            _TTS_CACHE[key] = audio
        except Exception as e:
            log.warning("TTS failed: %s", e)
            raise HTTPException(503, "Neural TTS unavailable.")
    return Response(content=audio, media_type="audio/mpeg", headers={"Cache-Control": "public, max-age=3600"})


app.mount("/documents", StaticFiles(directory="data/documents"))
app.mount("/", StaticFiles(directory="static", html=True))   # must come after the API routes

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)
