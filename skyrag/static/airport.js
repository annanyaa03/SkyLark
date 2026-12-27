import { $, esc, demo, api, airports, loadAirports, loadFlights, traffic, MODES, airline, feet, plural, mins, now, findAirport, near, arriving, leaving, distance, bearing } from "./data.js";
const D = Math.PI / 180, cv = $("radar"), g = cv.getContext("2d"), RANGE = 150; const still = matchMedia("(prefers-reduced-motion: reduce)").matches; let here = null, lists = { in: [], out: [], near: [] }, hover = null, spots = [], around = [];
const QUICK = ["BOM", "DEL", "BLR", "PNQ", "HYD", "DXB", "LHR"], POINTS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

function words(w) {
  if (!w) return "No weather report is available for this airport."; const out = [];
  if (w.temperature_c != null) out.push(`${Math.round(w.temperature_c)}°C`);
  if (w.wind_knots != null) out.push(w.wind_knots < 2 ? "calm" : `wind ${typeof w.wind_from === "number" ? `from the ${POINTS[Math.round(w.wind_from / 45) % 8]}` : "changing direction"} at ${Math.round(w.wind_knots * 1.852)} km/h`);
  const v = parseFloat(w.visibility_miles); if (!isNaN(v)) out.push(v >= 6 ? "clear visibility" : `visibility ${(v * 1.609).toFixed(1)} km`);
  const fog = w.temperature_c != null && w.dew_point_c != null && w.temperature_c - w.dew_point_c <= 1.5; return out.join(", ").replace(/^./, c => c.toUpperCase()) + "." + (fog ? " Fog is possible, because the air is almost saturated." : "");
}
async function weather(a) {
  $("weather").textContent = demo ? "Weather appears in the live version." : "Reading the weather…"; if (demo) return;
  try { const { weather: w } = await api("weather/" + a.icao); if (here === a) { $("weather").textContent = words(w); $("weather").title = w?.report || ""; } } catch (e) { if (here === a) $("weather").textContent = e.message; }
}
function row(f, right) { return `<li class="border-b border-line"><a data-id="${esc(f.id)}" href="globe.html#${encodeURIComponent(f.cs)}" class="grid min-h-12 grid-cols-[5.500rem_minmax(0,1fr)_auto] items-center gap-3 transition-colors duration-200 hover:bg-water/60 ${hover === f.id ? "bg-water/60" : ""}"><b>${esc(f.cs)}</b><span class="truncate text-[15px] text-muted">${esc(airline(f))}</span><span class="text-[15px]">${right}</span></a></li>`; }
function update() {
  if (!here) return; lists = { in: arriving(here), out: leaving(here), near: near(here, RANGE) };
  $("in").innerHTML = lists.in.slice(0, 9).map(f => row(f, `<b>${mins(f.eta)}</b>`)).join("") || `<li class="py-3 text-muted">No planes seem to be coming in right now.</li>`;
  $("outs").innerHTML = lists.out.slice(0, 6).map(f => row(f, feet(f.alt))).join("") || `<li class="py-3 text-muted">No planes seem to have just left.</li>`;
  $("count").textContent = `${plural(lists.near.length, "plane")} within ${RANGE} km. Arrivals and departures are worked out from height and direction, so they are likely, not certain.`;
  $("status").textContent = MODES[traffic.mode][1];
}
function draw() {
  const d = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); } g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2, k = Math.min(w, h) / 2 / (RANGE + 12), at = p => { const r = distance(here, p) * k, b = bearing(here, p) * D; return [cx + Math.sin(b) * r, cy - Math.cos(b) * r]; };
  g.font = "13px Barlow, sans-serif"; g.textAlign = "center"; for (const r of [50, 100, 150]) { g.strokeStyle = "#2f4754"; g.beginPath(); g.arc(cx, cy, r * k, 0, 7); g.stroke(); g.fillStyle = "#111f28"; g.fillRect(cx - 24, cy + r * k - 9, 48, 18); g.fillStyle = "#9db1ba"; g.fillText(r + " km", cx, cy + r * k + 4); }
  if (!still) { const t = performance.now() / 2600 % (2 * Math.PI), R = (RANGE + 4) * k, c = g.createConicGradient(t - Math.PI / 2 - .7, cx, cy); c.addColorStop(0, "rgba(127,211,236,0)"); c.addColorStop(.111, "rgba(127,211,236,.13)"); c.addColorStop(.1115, "rgba(127,211,236,0)"); g.fillStyle = c; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); }
  if (here) {
    around.forEach(a => { const [x, y] = at(a); g.strokeStyle = "#6f8894"; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.stroke(); g.fillStyle = "#9db1ba"; g.fillText(a.iata, x, y + 18); });
    g.fillStyle = "#e9f1f3"; g.beginPath(); g.arc(cx, cy, 5, 0, 7); g.fill(); g.font = "700 15px Barlow, sans-serif"; g.fillText(here.iata, cx, cy - 12);
    const inn = new Set(lists.in.map(f => f.id)), out = new Set(lists.out.map(f => f.id)); spots = [];
    lists.near.map(now).filter(f => distance(here, f) <= RANGE).forEach(f => {
      const [x, y] = at(f), on = hover === f.id, c = inn.has(f.id) ? "#ff7cc4" : out.has(f.id) ? "#7fd3ec" : "#6f8894"; spots.push([x, y, f.id, f.cs]);
      if (on && inn.has(f.id)) { g.strokeStyle = c; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(x, y); g.lineTo(cx, cy); g.stroke(); g.setLineDash([]); }
      g.save(); g.translate(x, y); g.rotate(f.track * D); g.scale(on ? 1.15 : .85, on ? 1.15 : .85); g.fillStyle = c; g.beginPath(); [[0, -11], [1.7, -6.5], [1.7, -2.6], [11, 4], [11, 6.2], [1.7, 3.2], [1.5, 8], [4.6, 10.4], [4.6, 11.8], [0, 10.6], [-4.6, 11.8], [-4.6, 10.4], [-1.5, 8], [-1.7, 3.2], [-11, 6.2], [-11, 4], [-1.7, -2.6], [-1.7, -6.5]].forEach(([a, b], i) => g[i ? "lineTo" : "moveTo"](a, b)); g.fill(); g.restore();
      if (on || (inn.has(f.id) && lists.in.length < 9)) { g.font = (on ? "700 " : "") + "14px Barlow, sans-serif"; g.textAlign = x > w - 90 ? "right" : "left"; g.lineWidth = 4; g.strokeStyle = "#111f28"; const X = x + (x > w - 90 ? -14 : 14); g.strokeText(f.cs, X, y + 5); g.lineWidth = 1; g.fillStyle = "#e9f1f3"; g.fillText(f.cs, X, y + 5); g.textAlign = "center"; }
    });
  }
  setTimeout(() => requestAnimationFrame(draw), still ? 500 : 20);   // about 30 drawings a second is enough here
}
function open(a, push = true) { here = a; hover = null; around = airports.filter(b => b !== a && b.large && distance(a, b) < RANGE); $("name").textContent = `${a.city || a.name} (${a.iata})`; document.title = `${a.city} airport | SkyLark`; $("q").value = ""; $("q").setCustomValidity(""); if (push) history.replaceState(null, "", "#" + a.iata); update(); weather(a); }
const spot = e => { const r = cv.getBoundingClientRect(); return spots.map(s => [Math.hypot(s[0] - e.clientX + r.left, s[1] - e.clientY + r.top), s]).sort((a, b) => a[0] - b[0])[0]; };
const point = id => { if (id !== hover) { hover = id; update(); } };
cv.addEventListener("pointermove", e => { const s = spot(e), hit = s && s[0] < 18; cv.style.cursor = hit ? "pointer" : ""; point(hit ? s[1][2] : null); });
cv.addEventListener("pointerleave", () => point(null)); cv.addEventListener("click", e => { const s = spot(e); if (s && s[0] < 20) location.href = "globe.html#" + encodeURIComponent(s[1][3]); });
for (const l of [$("in"), $("outs")]) { l.addEventListener("pointerover", e => { const a = e.target.closest("a"); if (a) hover = a.dataset.id; }); l.addEventListener("pointerleave", () => hover = null); }
$("find").addEventListener("submit", e => { e.preventDefault(); const a = findAirport($("q").value.replace(/.*\(([A-Z]{3})\)$/, "$1")); if (a) open(a); else { $("q").setCustomValidity("No airport found. Try a city or a three-letter code."); $("q").reportValidity(); } });
$("q").addEventListener("input", () => $("q").setCustomValidity(""));
$("quick").addEventListener("click", e => { if (e.target.dataset.code) open(findAirport(e.target.dataset.code)); });
try {
  const first = loadFlights(); first.catch(() => {}); await loadAirports(); $("names").innerHTML = airports.filter(a => a.large).map(a => `<option value="${esc(a.city || a.name)} (${a.iata})">`).join(""); $("quick").innerHTML = QUICK.map(c => `<button data-code="${c}" class="link min-h-9 font-normal!">${esc(findAirport(c).city)}</button>`).join("");
  await first; const pick = () => findAirport(location.hash.slice(1) || "BOM") || findAirport("BOM"); open(pick(), !!location.hash); addEventListener("hashchange", () => open(pick(), false)); requestAnimationFrame(draw);
  setInterval(update, 5000); setInterval(() => loadFlights().then(update).catch(() => {}), 125000);
} catch (e) { $("status").textContent = e.message; }
