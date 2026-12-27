"""Simulated traffic, used when live data cannot be reached. It is always labelled as simulated."""
import math
import random

from places import HUBS, bearing, distance_km, find_airport, move

HOME = {"IN": ["IGO", "IGO", "AIC", "AIC", "AKJ", "SEJ", "AXB"], "AE": ["UAE", "ETD", "FDB"], "QA": ["QTR"], "SA": ["SVA"], "TR": ["THY"], "GB": ["BAW", "EZY", "VIR"], "FR": ["AFR"], "DE": ["DLH"], "NL": ["KLM"], "ES": ["IBE"],
        "CH": ["SWR"], "IE": ["RYR"], "US": ["AAL", "DAL", "UAL", "SWA", "JBU"], "CA": ["ACA"], "BR": ["TAM"], "ET": ["ETH"], "SG": ["SIA"], "MY": ["MAS", "AXM"], "TH": ["THA"], "HK": ["CPA"], "KR": ["KAL"], "JP": ["ANA", "JAL"],
        "CN": ["CCA", "CES", "CSN"], "AU": ["QFA"], "NZ": ["ANZ"], "LK": ["ALK"]}
SHORT, LONG = ["Airbus A320neo", "Boeing 737-800", "Airbus A321neo"], ["Boeing 787-9", "Airbus A350-900", "Boeing 777-300ER"]
GROUND_S = 2400


def plans(count=1600):
    """The same made-up timetable every time."""
    rng, hubs, flights, used = random.Random(7), [find_airport(c) for c in HUBS], [], set()
    indian = [h for h in hubs if h["country"] == "IN"]
    while len(flights) < count:
        a = rng.choice(indian if rng.random() < .22 else hubs)
        b = rng.choice(indian if a["country"] == "IN" and rng.random() < .7 else hubs)
        km = distance_km(a["lat"], a["lon"], b["lat"], b["lon"])
        if a is b or km < 250 or km > 14000 or (km > 5000 and rng.random() < .6):
            continue
        callsign = rng.choice(HOME.get(a["country"]) or HOME.get(b["country"]) or ["UAE"]) + str(rng.randint(100, 2999))
        if callsign in used:
            continue
        used.add(callsign)
        flights.append({"id": f"sim{len(flights):04d}", "cs": callsign, "from": a, "to": b, "km": km, "start": rng.random(), "type": rng.choice(SHORT if km < 4500 else LONG)})
    return flights


PLANS = plans()
HOLDING = "AIC2471"                                # and one that circles near Mumbai


def profile(done, total):
    """Height in metres, speed in m/s and climb in m/s after `done` of `total` km."""
    cruise, climb_km, descend_km = 11300 if total > 900 else 9200, 200, 230
    if total < 500:
        climb_km, descend_km, cruise = total * .35, total * .45, 6500
    left = total - done
    if done < climb_km:
        k = done / climb_km
        return cruise * math.sin(k * math.pi / 2), 90 + 145 * k, 10 * (1 - k) + 2
    if left < descend_km:
        k = left / descend_km
        return cruise * k, 75 + 160 * k, -8
    return cruise, 235, 0


def snapshot(now):
    flights = []
    for p in PLANS:
        duration = p["km"] * 1000 / 215
        cycle = duration + GROUND_S
        elapsed = (now + p["start"] * cycle) % cycle
        if elapsed >= duration:
            continue
        a, b = p["from"], p["to"]
        done = p["km"] * elapsed / duration
        lat, lon = move(a["lat"], a["lon"], bearing(a["lat"], a["lon"], b["lat"], b["lon"]), done)
        alt, speed, climb = profile(done, p["km"])
        flights.append({"id": p["id"], "cs": p["cs"], "country": "", "lat": round(lat, 4), "lon": round(lon, 4), "alt": round(alt), "speed": round(speed),
                        "track": round(bearing(lat, lon, b["lat"], b["lon"])), "climb": round(climb, 1), "squawk": "", "t": now})
    for code, f in zip(("7700", "7600"), (f for f in flights if f["climb"] == 0 and int(f["id"][3:]) % 40 == 7)):
        f["squawk"] = code   # two planes that show how unusual signals look
    spot = holding_path(now)[-1]
    flights.append({"id": "simhold", "cs": HOLDING, "country": "", "lat": spot["lat"], "lon": spot["lon"], "alt": 3050, "speed": 120, "track": spot["track"], "climb": 0, "squawk": "", "t": now})
    return flights


def holding_path(now):
    path = []
    for t in range(int(now) - 1500, int(now) + 1, 20):
        angle = t * 360 / 260
        lat, lon = move(19.45, 73.35, angle, 5)
        path.append({"t": t, "lat": round(lat, 4), "lon": round(lon, 4), "alt": 3050, "track": round((angle + 90) % 360)})
    return path


def route(flight_id):
    if flight_id == "simhold":
        return find_airport("DEL"), find_airport("BOM"), "Airbus A320neo"
    p = next((p for p in PLANS if p["id"] == flight_id), None)
    return (p["from"], p["to"], p["type"]) if p else None


def path(flight, now):
    if flight["id"] == "simhold":
        return holding_path(now)
    a = route(flight["id"])[0]
    total, heading = distance_km(a["lat"], a["lon"], flight["lat"], flight["lon"]), bearing(a["lat"], a["lon"], flight["lat"], flight["lon"])
    points = []
    for k in range(25):
        lat, lon = move(a["lat"], a["lon"], heading, total * k / 24)
        points.append({"t": now - (24 - k) * 120, "lat": round(lat, 4), "lon": round(lon, 4), "alt": None, "track": None})
    return points
