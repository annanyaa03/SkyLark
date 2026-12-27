"""Real satellites from CelesTrak. Their orbits are published, so the position at any moment is worked out with the SGP4 formula."""
import csv
import io
import json
import math
import os
import threading
import time
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path

import httpx

from places import airports, distance_km

URL = "https://celestrak.org/NORAD/elements/gp.php"
HOSTED = bool(os.getenv("VERCEL"))
KEPT = Path("data/satellites.json")                                  # goes to GitHub, so the online copy always has orbits
SAVED = Path("/tmp/satellites.json") if HOSTED else Path("data/my_satellites.json")
# CelesTrak asks people to download only what they use, and not more than once per update. Orbits change slowly, so this is far less often.
GROUPS = {"stations": 12, "gps-ops": 24, "weather": 24, "starlink": 48}   # hours to keep each group
STARLINKS = 300                                                      # there are thousands, so only an even sample is shown
FIELDS = ("OBJECT_NAME", "OBJECT_ID", "EPOCH", "MEAN_MOTION", "ECCENTRICITY", "INCLINATION", "RA_OF_ASC_NODE", "ARG_OF_PERICENTER", "MEAN_ANOMALY", "EPHEMERIS_TYPE",
          "CLASSIFICATION_TYPE", "NORAD_CAT_ID", "ELEMENT_SET_NO", "REV_AT_EPOCH", "BSTAR", "MEAN_MOTION_DOT", "MEAN_MOTION_DDOT")
TEXT = ("OBJECT_NAME", "OBJECT_ID", "EPOCH", "CLASSIFICATION_TYPE")
FRIENDLY = {"ISS (ZARYA)": "International Space Station", "CSS (TIANHE)": "Tiangong Space Station"}
lock, memory, retry_at = threading.Lock(), {}, {}


def _read(file):
    try:
        return json.loads(file.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _download(group):
    reply = httpx.get(URL, params={"GROUP": group, "FORMAT": "csv"}, timeout=httpx.Timeout(20, connect=5), follow_redirects=True, headers={"User-Agent": "SkyLark student project"}).raise_for_status()
    rows = [r for r in csv.DictReader(io.StringIO(reply.text)) if all(r.get(k) not in (None, "") for k in FIELDS)]
    if not rows:
        raise ValueError(reply.text[:80])
    if group == "stations":   # the modules of one station would be drawn on top of each other
        rows = [r for r in rows if not r["OBJECT_NAME"].startswith(("ISS (", "CSS (")) or r["OBJECT_NAME"] in FRIENDLY]
    if group == "starlink":
        rows = rows[::max(1, len(rows) // STARLINKS)][:STARLINKS]
    return [[r[k] if k in TEXT else float(r[k]) for k in FIELDS] for r in rows]


def load():
    """All groups: {group: {"time": when it was downloaded, "rows": [...]}}. A group that cannot be downloaded keeps its last orbits."""
    with lock:
        if not memory:
            memory.update(_read(SAVED) or _read(KEPT))
        changed, now = False, time.time()
        for group, hours in GROUPS.items():
            have = memory.get(group)
            if (have and now - have["time"] < hours * 3600) or now < retry_at.get(group, 0):
                continue
            try:
                memory[group], changed = {"time": now, "rows": _download(group)}, True
            except Exception as e:
                print("Satellites not updated:", group, e)
                retry_at[group] = now + 3 * 3600   # asking again too soon can get an address blocked
        if changed:
            items.cache_clear()
            try:
                SAVED.write_text(json.dumps(memory), encoding="utf-8")
            except OSError as e:
                print("The orbits could not be saved:", e)
        return memory


@lru_cache(maxsize=1)
def items():
    """One prepared SGP4 model for each satellite."""
    from sgp4 import omm
    from sgp4.api import Satrec
    found = {}
    for group, data in memory.items():
        for row in data["rows"]:
            fields, model = {k: str(v) for k, v in zip(FIELDS, row)}, Satrec()
            for k in ("EPHEMERIS_TYPE", "NORAD_CAT_ID", "ELEMENT_SET_NO", "REV_AT_EPOCH"):
                fields[k] = str(int(float(fields[k])))
            if "." not in fields["EPOCH"]:
                fields["EPOCH"] += ".0"
            omm.initialize(model, fields)
            found.setdefault(int(fields["NORAD_CAT_ID"]), {"id": int(fields["NORAD_CAT_ID"]), "name": FRIENDLY.get(row[0], row[0]), "group": group, "model": model, "minutes": round(1440 / float(fields["MEAN_MOTION"]))})
    return list(found.values())


def position(item, when=None):
    """Where a satellite is: latitude, longitude, height in km and speed in km/h."""
    from sgp4.api import jday
    t = datetime.fromtimestamp(when or time.time(), timezone.utc)
    jd, part = jday(t.year, t.month, t.day, t.hour, t.minute, t.second + t.microsecond / 1e6)
    error, (x, y, z), v = item["model"].sgp4(jd, part)
    if error:
        return None
    days = jd - 2451545.0 + part
    turned = math.radians((280.46061837 + 360.98564736629 * days) % 360)   # how far the Earth has turned
    lon = (math.degrees(math.atan2(y, x) - turned) + 540) % 360 - 180
    flat, a = 0.00669437999, 6378.137                                      # the Earth is slightly flat
    r, lat = math.hypot(x, y), math.atan2(z, math.hypot(x, y))
    for _ in range(4):
        n = a / math.sqrt(1 - flat * math.sin(lat) ** 2)
        lat = math.atan2(z + n * flat * math.sin(lat), r)
    height = r / math.cos(lat) - n if abs(lat) < 1.5 else abs(z) - 6356.75
    return {"lat": round(math.degrees(lat), 3), "lon": round(lon, 3), "height_km": round(height), "speed_kmh": round(math.hypot(*v) * 3600, -2)}


def elevation(place, p):
    """How high above the horizon a satellite is from a place, in degrees. Below 0 it cannot be seen."""
    angle, ratio = distance_km(place["lat"], place["lon"], p["lat"], p["lon"]) / 6371, 6371 / (6371 + p["height_km"])
    return math.degrees(math.atan2(math.cos(angle) - ratio, math.sin(angle))) if angle > 1e-6 else 90


def nearest_airport(p):
    a = min((a for a in airports() if a["large"]), key=lambda a: distance_km(a["lat"], a["lon"], p["lat"], p["lon"]))
    return {"city": a["city"], "km": round(distance_km(a["lat"], a["lon"], p["lat"], p["lon"]))}


def find(name="", place=None):
    """Satellites by name, or those above a place now. Highest in the sky first."""
    load()
    q = " ".join(name.lower().replace("satellites", "").replace("satellite", "").split())
    q = {"iss": "international space station", "css": "tiangong space station", "space station": "international space station", "tiangong": "tiangong space station"}.get(q, q)
    groups = {"gps": "gps-ops", "weather": "weather", "starlink": "starlink", "space stations": "stations"}
    found = []
    for s in items():
        if q and not (q in s["name"].lower() or groups.get(q) == s["group"]):
            continue
        p = position(s)
        if not p:
            continue
        up = elevation(place, p) if place else None
        if place and up < 10:
            continue
        found.append({"id": s["id"], "name": s["name"], "group": s["group"], "orbit_minutes": s["minutes"], **p, **({"degrees_above_horizon": round(up)} if place else {})})
    return sorted(found, key=lambda s: -s["degrees_above_horizon"]) if place else found


def age_days():
    """How old the oldest orbits are. After a week or two, positions become less exact."""
    epochs = [datetime.fromisoformat(r[2]).replace(tzinfo=timezone.utc) for g in memory.values() for r in g["rows"][:1]]
    return round((datetime.now(timezone.utc) - min(epochs)) / timedelta(days=1), 1) if epochs else None
