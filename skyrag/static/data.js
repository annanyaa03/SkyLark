// Planes, airports and small helpers shared by every page.
import { MODE } from "./config.js";
export const demo = MODE === "demo";
export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const feet = m => (Math.round(m * 3.281 / 100) * 100).toLocaleString("en-IN") + " ft";
export const kmh = v => Math.round(v * 3.6).toLocaleString("en-IN") + " km/h";
export const plural = (n, word) => `${n.toLocaleString("en-IN")} ${word}${n === 1 ? "" : "s"}`;
export const mins = n => n < 60 ? `${n} min` : `${Math.floor(n / 60)} h ${n % 60} min`;

export async function api(path, body) {
  const form = body instanceof FormData;
  let r;
  try { r = await fetch("api/" + path, body === undefined ? {} : { method: "POST", headers: form ? {} : { "Content-Type": "application/json" }, body: form ? body : JSON.stringify(body) }); }
  catch { throw new Error("No connection to the server. Check that app.py is running."); }
  if (!r.ok) { const d = (await r.json().catch(() => ({}))).detail; throw new Error(typeof d === "string" ? d : "The server could not do that."); }
  return r.json();
}
const file = async name => { const r = await fetch(name); if (!r.ok) throw new Error("Could not load " + name); return r.json(); };

/* Airports */
export let airports = [];
export const loadAirports = async () => airports = (await file("airports.json")).map(([iata, icao, name, city, country, lat, lon, large]) => ({ iata, icao, name, city, country, lat, lon, large }));
const BUSY = "DEL BOM BLR HYD MAA CCU PNQ LHR CDG JFK IST DXB PEK PVG HND NRT ICN BKK SIN KUL FRA AMS ORD LAX ATL DFW MIA SYD MEL GRU MEX YYZ DME MXP FCO".split(" ");
const OTHER = { bombay: "mumbai", bangalore: "bengaluru", calcutta: "kolkata", madras: "chennai", delhi: "new delhi", goa: "goi", nyc: "jfk" };
export function findAirport(text, exact = false) {
  let q = text.toLowerCase().replace("airport", "").trim(); q = OTHER[q] || q; if (!q) return null;
  const rank = a => (BUSY.indexOf(a.iata) + 1 || 999) - a.large;
  for (const [i, test] of [a => a.iata.toLowerCase() === q || a.icao.toLowerCase() === q, a => a.city.toLowerCase() === q, a => q.length > 3 && a.name.toLowerCase().includes(q)].entries()) {
    if (exact && i === 2) break;
    const hit = airports.filter(test).sort((a, b) => rank(a) - rank(b))[0]; if (hit) return hit;
  }
  return null;
}

/* The round Earth */
const D = Math.PI / 180;
export const distance = (a, b) => { const h = Math.sin((b.lat - a.lat) * D / 2) ** 2 + Math.cos(a.lat * D) * Math.cos(b.lat * D) * Math.sin((b.lon - a.lon) * D / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); };
export const bearing = (a, b) => { const d = (b.lon - a.lon) * D, x = a.lat * D, y = b.lat * D; return (Math.atan2(Math.sin(d) * Math.cos(y), Math.cos(x) * Math.sin(y) - Math.sin(x) * Math.cos(y) * Math.cos(d)) / D + 360) % 360; };
export function move(a, heading, km) {
  const x = a.lat * D, t = heading * D, d = km / 6371, y = Math.asin(Math.sin(x) * Math.cos(d) + Math.cos(x) * Math.sin(d) * Math.cos(t));
  return { lat: y / D, lon: (a.lon + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(x), Math.cos(d) - Math.sin(x) * Math.sin(y)) / D + 540) % 360 - 180 };
}
const turn = (a, b) => (b - a + 540) % 360 - 180;
export const clock = { ahead: 0 };   // minutes shown in the future, from the slider on the globe page
export const now = f => ({ ...f, ...move(f, f.track, f.speed * (Math.min(900, Math.max(0, Date.now() / 1000 - f.t)) + clock.ahead * 60) / 1000) });

/* Planes */
export const traffic = { mode: "none", takenAt: 0, flights: [], byId: new Map() };
let sample = null;
export async function loadFlights() {
  let d;
  if (demo) { sample ||= await file("demo/traffic.json"); const base = Date.now() / 1000; d = { ...sample, taken_at: base, flights: sample.flights.map(f => [...f.slice(0, 10), base]) }; }
  else d = await api("flights");
  traffic.mode = d.mode; traffic.takenAt = d.taken_at;
  traffic.flights = d.flights.map(v => Object.fromEntries(d.fields.map((k, i) => [k, v[i]])));
  traffic.byId = new Map(traffic.flights.map(f => [f.id, f]));
  return traffic;
}
// New planes about every two minutes, and only while the page is being looked at, because each update costs OpenSky credits.
// The server may show its last recording first and fetch live planes in the background, so a recording is checked again soon.
export function keepFresh(update, failed = () => {}) {
  let last = Date.now(), soon = traffic.mode === "saved" ? [8, 25, 60] : [];
  setInterval(async () => {
    const wait = (soon[0] || 125) * 1000; if (document.hidden || Date.now() - last < wait) return; if (soon.length) soon = soon.slice(1); else last = Date.now(); if (!soon.length) last = Date.now();
    try { await loadFlights(); if (traffic.mode === "live") { soon = []; last = Date.now(); } update(); } catch (e) { failed(e); }
  }, 2000);
}
export const AIRLINES = { IGO: "IndiGo", AIC: "Air India", AXB: "Air India Express", SEJ: "SpiceJet", AKJ: "Akasa Air", UAE: "Emirates", QTR: "Qatar Airways", ETD: "Etihad", SVA: "Saudia", FDB: "flydubai", SIA: "Singapore Airlines", THA: "Thai Airways", MAS: "Malaysia Airlines", AXM: "AirAsia", CPA: "Cathay Pacific", ANA: "ANA", JAL: "Japan Airlines", KAL: "Korean Air", CCA: "Air China", CES: "China Eastern", CSN: "China Southern", QFA: "Qantas", ANZ: "Air New Zealand", BAW: "British Airways", VIR: "Virgin Atlantic", DLH: "Lufthansa", AFR: "Air France", KLM: "KLM", THY: "Turkish Airlines", SWR: "Swiss", IBE: "Iberia", RYR: "Ryanair", EZY: "easyJet", AAL: "American Airlines", DAL: "Delta", UAL: "United", SWA: "Southwest", JBU: "JetBlue", ACA: "Air Canada", TAM: "LATAM", ETH: "Ethiopian Airlines", ALK: "SriLankan", FDX: "FedEx", UPS: "UPS" };
const TICKET = { "6E": "IGO", AI: "AIC", IX: "AXB", SG: "SEJ", QP: "AKJ", EK: "UAE", QR: "QTR", EY: "ETD", SQ: "SIA", BA: "BAW", LH: "DLH", AF: "AFR", AA: "AAL", DL: "DAL", UA: "UAL" };
export const airline = f => AIRLINES[f.cs.slice(0, 3)] || "";
export function findFlight(text) {
  let s = text.toUpperCase(); for (const [k, n] of Object.entries(AIRLINES).sort((a, b) => b[1].length - a[1].length)) if (s.startsWith(n.toUpperCase() + " ")) { s = k + s.slice(n.length); break; }
  s = s.replace(/^FLIGHT /, "").replace(/[\s-]/g, ""); const m = s.match(/^([A-Z0-9]{2})(\d{1,4})$/); if (m && TICKET[m[1]]) s = TICKET[m[1]] + m[2];
  return traffic.flights.find(f => f.cs.toUpperCase() === s) || null;
}
// Planes that are clearly too far away are skipped first, so this stays quick with thousands of planes.
const maybe = (p, km) => { const reach = (km + 260 + clock.ahead * 16) / 111, wide = reach / Math.max(.05, Math.cos(p.lat * D)); return traffic.flights.filter(f => Math.abs(f.lat - p.lat) < reach && Math.abs((f.lon - p.lon + 540) % 360 - 180) < wide); };
export const near = (p, km) => maybe(p, km).map(now).map(f => ({ ...f, km: distance(p, f) })).filter(f => f.km <= km).sort((a, b) => a.km - b.km);
export const arriving = a => near(a, 300).filter(f => (Math.abs(turn(f.track, bearing(f, a))) < 50 || f.km < 25) && f.climb < -1 && f.alt < 1500 + f.km * 60 && f.speed > 40)
  .map(f => ({ ...f, eta: Math.round(f.km * 1000 / (f.speed * .75) / 60 + 3) })).sort((a, b) => a.eta - b.eta);
export const leaving = a => near(a, 150).filter(f => f.climb > 1 && f.alt < 1500 + f.km * 110 && (f.km < 15 || Math.abs(turn(bearing(a, f), f.track)) < 70));
export const CODES = { 7500: "Code 7500: unlawful interference", 7600: "Code 7600: radio failure", 7700: "Code 7700: emergency" };
export const unusual = () => traffic.flights.map(now).filter(f => CODES[f.squawk] || (f.climb < -25 && f.alt > 3000)).map(f => ({ ...f, why: CODES[f.squawk] || "Coming down fast" }));

export async function details(id) {
  if (!demo) return api("flight/" + encodeURIComponent(id));
  const f = { ...traffic.byId.get(id) }, r = sample.routes[id], A = c => airports.find(a => a.iata === c), from = A(r[0]), to = A(r[1]), left = distance(f, to);
  return { flight: f, aircraft: { type: r[2] }, route: { from, to, airline: airline(f) }, route_fits: true, path: id === "simhold" ? sample.hold : [], path_shape: id === "simhold" ? "circling: about 6 full turns in the last 30 minutes" : "no circling seen", km_left: Math.round(left), km_done: Math.round(distance(f, from)), minutes_left: Math.round(left * 1000 / Math.max(f.speed, 120) / 60 + 8) };
}
export const MODES = demo ? { simulated: ["Simulated", "Simulated planes for this preview. The live version shows real ones."], none: ["", "Loading planes…"] } : {
  live: ["Live", "Live planes from the OpenSky Network."],
  saved: ["Recording", "A recording of real traffic, shown until live planes arrive."],
  simulated: ["Simulated", "Simulated planes. Live data is not available right now."],
  none: ["", "Loading planes…"],
};

/* Word search over the built-in guide, for the preview */
let guide = null;
export async function searchGuide(q) {
  guide ||= await file("demo/guide.json");
  const stop = new Set("a an the is are be to of in on at it do does did can what when which who how why will would should and or for with has have there that this near my me plane planes".split(" ")), stem = w => w.replace(/(ing|ed|es|s)$/, "");
  const words = (q.toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => !stop.has(w)).map(stem), bag = p => new Set((p.title + " " + p.text).toLowerCase().match(/[a-z0-9]+/g).map(stem));
  const bags = guide.map(bag), weight = w => Math.log((guide.length + 1) / (bags.filter(b => b.has(w)).length + .5)), total = words.reduce((n, w) => n + weight(w), 0) || 1;
  return guide.map((p, i) => ({ ...p, score: words.reduce((n, w) => n + (bags[i].has(w) ? weight(w) * (p.title.toLowerCase().includes(w) ? 1.5 : 1) : 0), 0) / total })).sort((a, b) => b.score - a.score);
}

export const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
