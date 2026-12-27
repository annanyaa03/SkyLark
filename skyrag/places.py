"""Airports, airlines and the maths of a round Earth. No AI in this file."""
import json
import math
from functools import lru_cache
from pathlib import Path

EARTH_KM = 6371

# Busy airports. When a city has several, the busiest one is meant.
HUBS = "DEL BOM BLR HYD MAA CCU PNQ AMD COK GOI DXB DOH AUH RUH IST LHR CDG FRA AMS MAD FCO ZRH MUC DUB CPH JFK EWR ORD ATL DFW DEN LAX SFO SEA MIA BOS YYZ MEX GRU EZE BOG LIM SCL JNB NBO ADD CAI LOS SIN KUL BKK HKG CGK MNL HAN ICN NRT HND PEK PVG CAN TPE SYD MEL BNE AKL PER CMB KTM DAC KHI TLV ATH VIE WAW HEL OSL ARN".split()

# Radio code: (airline, two-letter code on tickets)
AIRLINES = {
    "IGO": ("IndiGo", "6E"), "AIC": ("Air India", "AI"), "AXB": ("Air India Express", "IX"), "SEJ": ("SpiceJet", "SG"), "AKJ": ("Akasa Air", "QP"),
    "UAE": ("Emirates", "EK"), "QTR": ("Qatar Airways", "QR"), "ETD": ("Etihad", "EY"), "SVA": ("Saudia", "SV"), "FDB": ("flydubai", "FZ"),
    "SIA": ("Singapore Airlines", "SQ"), "THA": ("Thai Airways", "TG"), "MAS": ("Malaysia Airlines", "MH"), "AXM": ("AirAsia", "AK"), "CPA": ("Cathay Pacific", "CX"),
    "ANA": ("ANA", "NH"), "JAL": ("Japan Airlines", "JL"), "KAL": ("Korean Air", "KE"), "CCA": ("Air China", "CA"), "CES": ("China Eastern", "MU"), "CSN": ("China Southern", "CZ"),
    "QFA": ("Qantas", "QF"), "ANZ": ("Air New Zealand", "NZ"), "BAW": ("British Airways", "BA"), "VIR": ("Virgin Atlantic", "VS"), "DLH": ("Lufthansa", "LH"), "AFR": ("Air France", "AF"),
    "KLM": ("KLM", "KL"), "THY": ("Turkish Airlines", "TK"), "SWR": ("Swiss", "LX"), "IBE": ("Iberia", "IB"), "RYR": ("Ryanair", "FR"), "EZY": ("easyJet", "U2"),
    "AAL": ("American Airlines", "AA"), "DAL": ("Delta", "DL"), "UAL": ("United", "UA"), "SWA": ("Southwest", "WN"), "JBU": ("JetBlue", "B6"), "ACA": ("Air Canada", "AC"),
    "TAM": ("LATAM", "JJ"), "ETH": ("Ethiopian Airlines", "ET"), "ALK": ("SriLankan", "UL"), "FDX": ("FedEx", "FX"), "UPS": ("UPS", "5X"),
}


@lru_cache
def airports():
    keys = ("iata", "icao", "name", "city", "country", "lat", "lon", "large")
    return [dict(zip(keys, a)) for a in json.loads(Path("static/airports.json").read_text(encoding="utf-8"))]


OTHER_NAMES = {"bombay": "mumbai", "bangalore": "bengaluru", "calcutta": "kolkata", "madras": "chennai", "new delhi": "delhi"}


def find_airport(text):
    """Find an airport by code, city or name. Large airports come first."""
    q = " ".join(text.lower().replace("airport", "").split())
    if not q:
        return None
    q = {"goa": "goi", "nyc": "jfk"}.get(q, q)
    names = {q, OTHER_NAMES.get(q, q), *(k for k, v in OTHER_NAMES.items() if v == q)}
    tests = (lambda a: a["iata"].lower() == q or a["icao"].lower() == q, lambda a: a["city"].lower() in names, lambda a: any(n in a["name"].lower() for n in names if len(n) > 3))
    rank = {code: i for i, code in enumerate(HUBS)}
    for test in tests:
        found = [a for a in airports() if test(a)]
        if found:
            return min(found, key=lambda a: (rank.get(a["iata"], 999), -a["large"]))
    return None


def airline_of(callsign):
    return AIRLINES.get(callsign[:3], (None, None))[0]


def to_callsign(text):
    """Turn a ticket number such as 6E 2341 into the radio form, IGO2341. Not every airline keeps the two the same."""
    s = "".join(text.upper().split()).replace("-", "")
    code = next((k for k, (_, iata) in AIRLINES.items() if s.startswith(iata) and s[2:3].isdigit()), None)
    return code + s[2:] if code else s


def distance_km(lat1, lon1, lat2, lon2):
    a, b = math.radians(lat1), math.radians(lat2)
    h = math.sin((b - a) / 2) ** 2 + math.cos(a) * math.cos(b) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 2 * EARTH_KM * math.asin(min(1, math.sqrt(h)))


def bearing(lat1, lon1, lat2, lon2):
    a, b, d = math.radians(lat1), math.radians(lat2), math.radians(lon2 - lon1)
    return math.degrees(math.atan2(math.sin(d) * math.cos(b), math.cos(a) * math.sin(b) - math.sin(a) * math.cos(b) * math.cos(d))) % 360


def move(lat, lon, heading, km):
    """Where you are after travelling some distance in a straight line."""
    a, t, d = math.radians(lat), math.radians(heading), km / EARTH_KM
    b = math.asin(max(-1, min(1, math.sin(a) * math.cos(d) + math.cos(a) * math.sin(d) * math.cos(t))))
    lon2 = math.radians(lon) + math.atan2(math.sin(t) * math.sin(d) * math.cos(a), math.cos(d) - math.sin(a) * math.sin(b))
    return math.degrees(b), (math.degrees(lon2) + 540) % 360 - 180


def turn(a, b):
    """Signed difference between two headings, from -180 to 180."""
    return (b - a + 180) % 360 - 180


def total_turn(path):
    """How far a plane has turned in the last 30 minutes. Two or more full circles usually means it is holding."""
    recent = [p for p in path if p["t"] >= path[-1]["t"] - 1800] if path else []
    return sum(turn(a["track"], b["track"]) for a, b in zip(recent, recent[1:]) if a["track"] is not None and b["track"] is not None)
