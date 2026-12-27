"""Look-ups for one plane or one airport: route, aircraft and weather. Results are kept in memory for a short time."""
import time

import httpx

import sample

CACHE = {}


def remember(key, seconds, load):
    saved = CACHE.get(key)
    if saved and time.time() - saved[0] < seconds:
        return saved[1]
    try:
        value = load()
    except Exception as e:
        print("Look-up failed:", key, e)
        value = None
    CACHE[key] = (time.time() if value is not None else time.time() - seconds + 60, value)   # try again soon after a failure
    return value


def _adsbdb(path):
    reply = httpx.get(f"https://api.adsbdb.com/v0/{path}", timeout=10)
    return None if reply.status_code == 404 else reply.raise_for_status().json()["response"]


def _place(a):
    return {"iata": a["iata_code"], "icao": a["icao_code"], "name": a["name"], "city": a["municipality"], "country": a["country_iso_name"], "lat": float(a["latitude"]), "lon": float(a["longitude"])}


def route(f):
    """From, to and airline, found by callsign. Planes do not broadcast this, so it can be missing or out of date."""
    if f["id"].startswith("sim"):
        a, b, _ = sample.route(f["id"])
        return {"from": a, "to": b, "airline": f.get("airline")}

    def load():
        found = (_adsbdb(f"callsign/{f['cs']}") or {}).get("flightroute")
        return found and {"from": _place(found["origin"]), "to": _place(found["destination"]), "airline": (found.get("airline") or {}).get("name")}
    return remember("route " + f["cs"], 3600, load)


def aircraft(f):
    """The aircraft type. The owner's name is left out on purpose, to protect people's privacy."""
    if f["id"].startswith("sim"):
        return {"type": sample.route(f["id"])[2], "registration": None}

    def load():
        found = (_adsbdb(f"aircraft/{f['id']}") or {}).get("aircraft")
        return found and {"type": f"{found['manufacturer']} {found['type']}", "registration": found["registration"]}
    return remember("aircraft " + f["id"], 86400, load)


def weather(airport):
    """The latest official weather report (METAR) from aviationweather.gov."""
    def load():
        reply = httpx.get("https://aviationweather.gov/api/data/metar", params={"ids": airport["icao"], "format": "json"}, headers={"User-Agent": "SkyLark student project"}, timeout=10)
        rows = reply.raise_for_status().json() if reply.status_code != 204 else []
        if not rows:
            return None
        w = rows[0]
        return {"report": w.get("rawOb"), "temperature_c": w.get("temp"), "dew_point_c": w.get("dewp"), "wind_from": w.get("wdir"), "wind_knots": w.get("wspd"), "gust_knots": w.get("wgst"),
                "visibility_miles": w.get("visib"), "conditions": w.get("wxString"), "clouds": [f"{c.get('cover')} {c.get('base') or ''}".strip() for c in w.get("clouds") or []]}
    return remember("weather " + airport["icao"], 600, load)
