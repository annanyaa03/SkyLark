// Satellites. Their orbits come from CelesTrak, and the SGP4 formula gives the position at any moment. Loaded only when they are switched on.
import { json2satrec, propagate, gstime } from "./satellite.min.js";
import { api, airports, distance } from "./data.js";
export const KINDS = { stations: "Space stations", starlink: "Starlink sample", "gps-ops": "GPS", weather: "Weather" };
const ONE = { stations: "Space station, crew ship or small satellite near one", starlink: "Starlink, internet", "gps-ops": "GPS, navigation", weather: "Weather" };
const D = 180 / Math.PI, KM = 100 / 6371;
export const all = new Map(); let loading = null;

export function loadSpace() {
  return loading ||= (async () => {
    const d = await api("satellites");
    for (const [kind, rows] of Object.entries(d.groups)) for (const r of rows) {
      const o = Object.fromEntries(d.fields.map((k, i) => [k, r[i]])); if (all.has(o.NORAD_CAT_ID)) continue;
      try { all.set(o.NORAD_CAT_ID, { id: o.NORAD_CAT_ID, name: d.friendly[o.OBJECT_NAME] || o.OBJECT_NAME, kind, rec: json2satrec(o), minutes: 1440 / o.MEAN_MOTION }); } catch {}
    }
  })().catch(e => { loading = null; throw e; });
}
// In the globe's own directions: x to 90° east, y to the North Pole, z to 0° east. `turned` is how far the Earth has turned.
function spot(s, date, turned) { const p = propagate(s.rec, date)?.position; if (!p || !isFinite(p.x)) return null; const c = Math.cos(turned), n = Math.sin(turned), x = p.x * c + p.y * n, y = p.y * c - p.x * n; return [y * KM, p.z * KM, x * KM]; }
export const at = (s, ms) => spot(s, new Date(ms), gstime(new Date(ms)));
export function orbit(s) { const now = Date.now(), turned = gstime(new Date(now)), out = []; for (let i = 0; i <= 120; i++) { const p = spot(s, new Date(now + (i / 120 - .5) * s.minutes * 6e4), turned); if (p) out.push(p); } return out; }
export function facts(s) {
  const now = Date.now(), v = propagate(s.rec, new Date(now)), p = at(s, now); if (!p || !v?.velocity) return null; const r = Math.hypot(...p), lat = Math.asin(p[1] / r) * D, lon = Math.atan2(p[0], p[2]) * D;
  let best = null, d = 1e9; for (const a of airports) if (a.large) { const k = distance({ lat, lon }, a); if (k < d) { d = k; best = a; } }
  return { lat, lon, height: r / KM - 6371, speed: Math.hypot(v.velocity.x, v.velocity.y, v.velocity.z) * 3600, near: best, far: d, kind: ONE[s.kind] };
}
export const ofKinds = kinds => [...all.values()].filter(s => kinds.has(s.kind));
export function findSpace(text) { let q = text.toLowerCase().replace(/^the /, "").trim(); q = { iss: "international space station", "space station": "international space station", tiangong: "tiangong space station" }[q] || q; const l = [...all.values()]; return l.find(s => s.name.toLowerCase() === q) || (q.length > 4 && l.find(s => s.name.toLowerCase().startsWith(q))) || null; }
