import { $, esc, demo, api, airports, loadAirports, loadFlights, traffic, MODES, airline, feet, plural, mins, now, findAirport, near, arriving, leaving, distance, bearing } from "./data.js";
const D = Math.PI / 180, cv = $("radar"), g = cv.getContext("2d"), RANGE = 150; const still = matchMedia("(prefers-reduced-motion: reduce)").matches; let here = null, lists = { in: [], out: [], near: [] }, hover = null, spots = [], around = [];
const QUICK = ["BOM", "DEL", "BLR", "PNQ", "HYD", "DXB", "LHR"], POINTS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

function words(w) {   // the temperature large, the rest in a short sentence
  if (!w) return `<p class="text-muted">No weather report is available for this airport.</p>`; const out = [];
  if (w.wind_knots != null) out.push(w.wind_knots < 2 ? "calm" : `wind ${typeof w.wind_from === "number" ? `from the ${POINTS[Math.round(w.wind_from / 45) % 8]}` : "changing direction"} at ${Math.round(w.wind_knots * 1.852)} km/h`);
  const v = parseFloat(w.visibility_miles); if (!isNaN(v)) out.push(v >= 6 ? "clear visibility" : `visibility ${(v * 1.609).toFixed(1)} km`);
  const fog = w.temperature_c != null && w.dew_point_c != null && w.temperature_c - w.dew_point_c <= 1.5, line = out.join(", ").replace(/^./, c => c.toUpperCase());
  return `${w.temperature_c != null ? `<p class="text-5xl leading-none font-medium">${Math.round(w.temperature_c)}°C</p>` : ""}<p class="mt-3">${line ? line + "." : ""}${fog ? " Fog is possible, because the air is almost saturated." : ""}</p>`;
}
async function weather(a) {
  const say = s => $("weather").innerHTML = `<p class="text-muted">${esc(s)}</p>`; say(demo ? "Weather appears in the live version." : "Reading the weather…"); if (demo) return;
  try { const { weather: w } = await api("weather/" + a.icao); if (here === a) { $("weather").innerHTML = words(w); $("weather").title = w?.report || ""; } } catch (e) { if (here === a) say(e.message); }
}
function row(f, right) { return `<li><a data-id="${esc(f.id)}" href="globe.html#${encodeURIComponent(f.cs)}" title="${esc(airline(f))}" class="flex min-h-9 items-center justify-between gap-3 text-base transition-colors duration-200 hover:text-chart ${hover === f.id ? "text-chart" : ""}"><span>${esc(f.cs)}</span><b>${right}</b></a></li>`; }
function update() {
  if (!here) return; lists = { in: arriving(here), out: leaving(here), near: near(here, RANGE) };
  $("in").innerHTML = lists.in.slice(0, 8).map(f => row(f, mins(f.eta))).join("") || `<li class="py-1.5 text-muted">None right now.</li>`;
  $("outs").innerHTML = lists.out.slice(0, 5).map(f => row(f, feet(f.alt))).join("") || `<li class="py-1.5 text-muted">None right now.</li>`;
  $("count").textContent = `${plural(lists.near.length, "plane")} within ${RANGE} km. Worked out from height and direction, so likely, not certain.`;
  $("status").textContent = MODES[traffic.mode][1];
}
function draw() {
  const d = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); } g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2, k = Math.min(w, h) / 2 / (RANGE + 12), at = p => { const r = distance(here, p) * k, b = bearing(here, p) * D; return [cx + Math.sin(b) * r, cy - Math.cos(b) * r]; };
  g.font = "13px Barlow, sans-serif"; g.textAlign = "center"; for (const r of [50, 100, 150]) { g.strokeStyle = "#2f4754"; g.beginPath(); g.arc(cx, cy, r * k, 0, 7); g.stroke(); g.fillStyle = "#0c161d"; g.fillRect(cx - 24, cy + r * k - 9, 48, 18); g.fillStyle = "#9db1ba"; g.fillText(r + " km", cx, cy + r * k + 4); }
  if (!still) { const t = performance.now() / 2600 % (2 * Math.PI), R = (RANGE + 4) * k, c = g.createConicGradient(t - Math.PI / 2 - .7, cx, cy); c.addColorStop(0, "rgba(127,211,236,0)"); c.addColorStop(.111, "rgba(127,211,236,.13)"); c.addColorStop(.1115, "rgba(127,211,236,0)"); g.fillStyle = c; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); }
  if (here) {
    around.forEach(a => { const [x, y] = at(a); g.strokeStyle = "#6f8894"; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.stroke(); g.fillStyle = "#9db1ba"; g.fillText(a.iata, x, y + 18); });
    g.fillStyle = "#e9f1f3"; g.beginPath(); g.arc(cx, cy, 5, 0, 7); g.fill(); g.font = "700 15px Barlow, sans-serif"; g.fillText(here.iata, cx, cy - 12);
    const inn = new Set(lists.in.map(f => f.id)), out = new Set(lists.out.map(f => f.id)); spots = [];
    lists.near.map(now).filter(f => distance(here, f) <= RANGE).forEach(f => {
      const [x, y] = at(f), on = hover === f.id, c = inn.has(f.id) ? "#ff7cc4" : out.has(f.id) ? "#7fd3ec" : "#6f8894"; spots.push([x, y, f.id, f.cs]);
      if (on && inn.has(f.id)) { g.strokeStyle = c; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(x, y); g.lineTo(cx, cy); g.stroke(); g.setLineDash([]); }
      g.save(); g.translate(x, y); g.rotate(f.track * D); g.scale(on ? 1.15 : .85, on ? 1.15 : .85); g.fillStyle = c; g.beginPath(); [[0, -11], [1.7, -6.5], [1.7, -2.6], [11, 4], [11, 6.2], [1.7, 3.2], [1.5, 8], [4.6, 10.4], [4.6, 11.8], [0, 10.6], [-4.6, 11.8], [-4.6, 10.4], [-1.5, 8], [-1.7, 3.2], [-11, 6.2], [-11, 4], [-1.7, -2.6], [-1.7, -6.5]].forEach(([a, b], i) => g[i ? "lineTo" : "moveTo"](a, b)); g.fill(); g.restore();
      if (on || (inn.has(f.id) && lists.in.length < 9)) { g.font = (on ? "700 " : "") + "14px Barlow, sans-serif"; g.textAlign = x > w - 90 ? "right" : "left"; g.lineWidth = 4; g.strokeStyle = "#0c161d"; const X = x + (x > w - 90 ? -14 : 14); g.strokeText(f.cs, X, y + 5); g.lineWidth = 1; g.fillStyle = "#e9f1f3"; g.fillText(f.cs, X, y + 5); g.textAlign = "center"; }
    });
  }
  setTimeout(() => requestAnimationFrame(draw), still ? 500 : 20);   // about 30 drawings a second is enough here
}
function open(a, push = true) { here = a; hover = null; around = airports.filter(b => b !== a && b.large && distance(a, b) < RANGE); $("name").textContent = a.city || a.name; $("full").textContent = `${a.name}, ${a.iata}`; document.title = `${a.city} airport | SkyLark`; $("q").value = ""; $("q").setCustomValidity(""); if (push) history.replaceState(null, "", "#" + a.iata); update(); weather(a); marked(); }
const marked = () => document.querySelectorAll("#quick button").forEach(b => b.setAttribute("aria-current", b.dataset.code === here?.iata));
const spot = e => { const r = cv.getBoundingClientRect(); return spots.map(s => [Math.hypot(s[0] - e.clientX + r.left, s[1] - e.clientY + r.top), s]).sort((a, b) => a[0] - b[0])[0]; };
const point = id => { if (id !== hover) { hover = id; update(); } };
cv.addEventListener("pointermove", e => { const s = spot(e), hit = s && s[0] < 18; cv.style.cursor = hit ? "pointer" : ""; point(hit ? s[1][2] : null); });
cv.addEventListener("pointerleave", () => point(null)); cv.addEventListener("click", e => { const s = spot(e); if (s && s[0] < 20) location.href = "globe.html#" + encodeURIComponent(s[1][3]); });
for (const l of [$("in"), $("outs")]) { l.addEventListener("pointerover", e => { const a = e.target.closest("a"); if (a) hover = a.dataset.id; }); l.addEventListener("pointerleave", () => hover = null); }
$("find").addEventListener("submit", e => { e.preventDefault(); const a = findAirport($("q").value.replace(/.*\(([A-Z]{3})\)$/, "$1")); if (a) open(a); else { $("q").setCustomValidity("No airport found. Try a city or a three-letter code."); $("q").reportValidity(); } });
$("q").addEventListener("input", () => $("q").setCustomValidity(""));
$("quick").addEventListener("click", e => { if (e.target.dataset.code) open(findAirport(e.target.dataset.code)); });
try {
  const first = loadFlights(); first.catch(() => {}); await loadAirports(); $("names").innerHTML = airports.filter(a => a.large).map(a => `<option value="${esc(a.city || a.name)} (${a.iata})">`).join(""); $("quick").innerHTML = QUICK.map(c => `<button data-code="${c}" class="min-h-9 text-left text-base transition-colors duration-200 hover:text-chart aria-[current=true]:font-semibold aria-[current=true]:text-chart">${esc(findAirport(c).city)}</button>`).join("");
  await first; const pick = () => findAirport(location.hash.slice(1) || "BOM") || findAirport("BOM"); open(pick(), !!location.hash); addEventListener("hashchange", () => open(pick(), false)); requestAnimationFrame(draw);
  setInterval(update, 5000); setInterval(() => loadFlights().then(update).catch(() => {}), 125000);
} catch (e) { $("status").textContent = e.message; }
