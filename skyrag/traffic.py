"""Live planes from the OpenSky Network, with two back-ups: the last saved real traffic, then simulated traffic."""
import json
import os
import threading
import time
from pathlib import Path

import httpx

import sample
from places import airline_of, bearing, distance_km, move, total_turn, turn

URL = "https://opensky-network.org/api"
TOKEN_URL = "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token"
HOSTED = bool(os.getenv("VERCEL"))
SAVED = "/tmp/last_traffic.json" if HOSTED else "data/last_traffic.json"
RECORDING = "data/last_traffic.json"   # real traffic from your own computer, used online when OpenSky blocks the host
REFRESH_S = 120        # one refresh of the whole world costs 4 of the 400 free credits a day
SAVED_LOOP_S = 600

CODES = {"7500": "code for unlawful interference", "7600": "code for radio failure", "7700": "code for an emergency"}


class Traffic:
    def __init__(self):
        self.lock = threading.Lock()
        self.flights, self.mode, self.taken_at, self.loaded_at, self.wait_until = {}, "none", 0, 0, 0
        self.token, self.token_ends = None, 0

    # ---- getting the data ----
    def _headers(self):
        """An OpenSky account is optional. It raises the daily limit from 400 to 4,000 credits."""
        user, secret = os.getenv("OPENSKY_CLIENT_ID"), os.getenv("OPENSKY_CLIENT_SECRET")
        if not (user and secret):
            return {}
        if time.time() > self.token_ends:
            reply = httpx.post(TOKEN_URL, data={"grant_type": "client_credentials", "client_id": user, "client_secret": secret}, timeout=15).raise_for_status().json()
            self.token, self.token_ends = reply["access_token"], time.time() + reply.get("expires_in", 1800) - 60
        return {"Authorization": f"Bearer {self.token}"}

    def _download(self):
        reply = httpx.get(f"{URL}/states/all", headers=self._headers(), timeout=httpx.Timeout(12 if HOSTED else 25, connect=3 if HOSTED else 10))
        if reply.status_code == 429:
            self.wait_until = time.time() + min(3600, int(reply.headers.get("X-Rate-Limit-Retry-After-Seconds", 600)))
        reply.raise_for_status()
        flights = []
        for s in reply.json().get("states") or []:
            if s[5] is None or s[6] is None or s[8] or not (s[1] or "").strip():
                continue   # no position, on the ground, or no callsign
            flights.append({"id": s[0], "cs": s[1].strip(), "country": s[2], "lat": s[6], "lon": s[5], "alt": round(s[7] if s[7] is not None else s[13] or 0), "speed": round(s[9] or 0),
                            "track": round(s[10] or 0), "climb": round(s[11] or 0, 1), "squawk": s[14] or "", "t": s[3] or s[4]})
        if not flights:
            raise ValueError("OpenSky sent no planes.")
        return flights

    def _load(self, flights, mode, taken_at):
        self.flights, self.mode, self.taken_at, self.loaded_at = {f["id"]: f for f in flights}, mode, taken_at, time.time()

    def _save(self, flights, now):
        try:
            Path(SAVED).write_text(json.dumps({"time": now, "flights": flights}), encoding="utf-8")
        except OSError as e:
            print("The traffic could not be saved:", e)

    def start(self):
        """The first request after starting on your own computer: show the last real recording at once, and get live planes in the background."""
        if self.flights or HOSTED:
            return False
        try:
            old = json.loads(Path(SAVED).read_text(encoding="utf-8"))
        except Exception:
            return False
        now = time.time()
        self._load([{**f, "t": now - max(0, min(60, old["time"] - f["t"]))} for f in old["flights"]], "saved", old["time"])
        threading.Thread(target=self.refresh, args=(True,), daemon=True).start()
        return True

    def refresh(self, wait=False):
        """Called when a page asks for planes, so nothing is spent while nobody is looking. Only the map itself waits for new planes."""
        if not self.lock.acquire(blocking=wait or not self.flights):
            return
        try:
            self._refresh()
        finally:
            self.lock.release()

    def _refresh(self):
        now = time.time()
        if now - self.loaded_at < REFRESH_S and self.mode in ("live", "simulated") and (self.mode == "live" or now < self.wait_until):
            return
        if now >= self.wait_until:
            try:
                flights = self._download()
                self._load(flights, "live", now)
                self._save(flights, now)
                return
            except Exception as e:
                print("Live traffic is not available:", e)
                self.wait_until = max(self.wait_until, now + (900 if HOSTED else 120))
        if self.mode == "live" and now - self.loaded_at < 600:
            return
        if self.mode == "saved" and now - self.loaded_at < SAVED_LOOP_S:
            return
        try:   # real traffic saved the last time it worked, played back from the same moment
            file = Path(SAVED) if Path(SAVED).exists() else Path(RECORDING)
            old = json.loads(file.read_text(encoding="utf-8"))
            self._load([{**f, "t": now - max(0, min(60, old["time"] - f["t"]))} for f in old["flights"]], "saved", old["time"])
        except Exception:
            self._load(sample.snapshot(now), "simulated", now)

    # ---- questions about the planes ----
    def now(self, f):
        """The plane moved forward from its last report."""
        lat, lon = move(f["lat"], f["lon"], f["track"], f["speed"] * min(900, max(0, time.time() - f["t"])) / 1000)
        return {**f, "lat": round(lat, 4), "lon": round(lon, 4), "airline": airline_of(f["cs"])}

    def all(self):
        if not self.flights:
            self.refresh()
        return [self.now(f) for f in list(self.flights.values())]

    def get(self, key):
        if not self.flights:
            self.refresh()
        f = self.flights.get(key) or next((f for f in self.flights.values() if f["cs"].upper() == key.upper()), None)
        return self.now(f) if f else None

    def near(self, lat, lon, km):
        found = [{**f, "km": round(distance_km(lat, lon, f["lat"], f["lon"]))} for f in self.all()]
        return sorted((f for f in found if f["km"] <= km), key=lambda f: f["km"])

    def arriving(self, a):
        """Planes that look as if they are landing here: low enough, coming down and pointing at the airport. A good guess, not a fact."""
        found = []
        for f in self.near(a["lat"], a["lon"], 300):
            towards = abs(turn(f["track"], bearing(f["lat"], f["lon"], a["lat"], a["lon"]))) < 50 or f["km"] < 25
            if towards and f["climb"] < -1 and f["alt"] < 1500 + f["km"] * 60 and f["speed"] > 40:
                found.append({**f, "eta_min": round(f["km"] * 1000 / (f["speed"] * .75) / 60 + 3)})
        return sorted(found, key=lambda f: f["eta_min"])

    def leaving(self, a):
        return [f for f in self.near(a["lat"], a["lon"], 150) if f["climb"] > 1 and f["alt"] < 1500 + f["km"] * 110 and (f["km"] < 15 or abs(turn(bearing(a["lat"], a["lon"], f["lat"], f["lon"]), f["track"])) < 70)]

    def unusual(self):
        """Emergency codes, and planes coming down much faster than normal."""
        found = []
        for f in self.all():
            if f["squawk"] in CODES:
                found.append({**f, "why": f"Sending {f['squawk']}, the {CODES[f['squawk']]}"})
            elif f["climb"] < -25 and f["alt"] > 3000:
                found.append({**f, "why": f"Coming down at {round(-f['climb'] * 196.85, -2):.0f} feet a minute, which is fast"})
        return found

    def path(self, f):
        """Where the plane has been. Live paths cost 4 credits, so this runs only for a plane someone selects."""
        if f["id"].startswith("sim"):
            return sample.path(f, time.time())
        if self.mode != "live":
            return []
        try:
            reply = httpx.get(f"{URL}/tracks/all", params={"icao24": f["id"], "time": 0}, headers=self._headers(), timeout=15).raise_for_status().json()
            return [{"t": p[0], "lat": p[1], "lon": p[2], "alt": p[3], "track": p[4]} for p in reply.get("path") or [] if p[1] is not None]
        except Exception as e:
            print("No path for this plane:", e)
            return []


def shape(path):
    """Describe the path in words that the AI can use."""
    turned = total_turn(path)
    if abs(turned) >= 540:
        return f"circling: about {abs(turned) / 360:.0f} full turns in the last 30 minutes"
    return "no circling seen" if len(path) > 3 else "path not known"
