import { $, esc, loadAirports, loadFlights, traffic, MODES, airline, details, feet, kmh, plural } from "./data.js";
import { createGlobe } from "./globe.js";
import { createVoice } from "./voice.js";
let globe, turn = 0;
const status = () => $("status").textContent = `${plural(traffic.flights.length, "plane")}. ${MODES[traffic.mode][1]}`;
async function pick(f) {
  const id = ++turn; if (!f) { globe.select(null); $("pick").textContent = "Turn the globe and select a plane."; return; }
  globe.select(f.id); const line = airline(f), first = `<b>${esc(f.cs)}</b>${line ? ", " + esc(line) : ""}. ${feet(f.alt)}, ${kmh(f.speed)}. `, link = `<a class="link pointer-events-auto" href="globe.html#${encodeURIComponent(f.cs)}">Follow it</a>`; $("pick").innerHTML = first + link;
  try { const d = await details(f.id); if (id !== turn) return; globe.select(f.id, d); if (d.route && d.route_fits) $("pick").innerHTML = first + `${esc(d.route.from.city)} to ${esc(d.route.to.city)}. ` + link; } catch {}
}
function go(q, aloud) { try { sessionStorage.setItem("ask", q); if (aloud) sessionStorage.setItem("aloud", "1"); } catch {} location.href = "globe.html#ask"; }
$("ask").addEventListener("submit", e => { e.preventDefault(); go($("q").value.trim() || $("q").placeholder); });
createVoice({ button: $("mic"), canvas: $("wave"), status: $("say"), once: true, heard: t => $("q").value = t, run: async t => go(t, true) });
let satOn = false;
try { satOn = !!localStorage.getItem("satellite"); } catch {}
async function satellite(on) {
  satOn = on;
  $("sat").textContent = on ? "Normal map" : "Satellite view";
  $("sat").setAttribute("aria-pressed", on);
  try { localStorage.setItem("satellite", on ? "1" : ""); } catch {}
  try { await globe?.satellite(on); } catch (e) { $("pick").textContent = e.message; }
}
$("sat").onclick = () => satellite(!satOn);
try {
  const first = loadFlights(); first.catch(() => {}); await loadAirports();
  globe = await createGlobe($("globe"), { spin: true, onPick: pick, center: w => w >= 900 ? [.76, .5] : [.5, .5], lat: 18, lon: 70, km: innerWidth >= 1024 ? 12500 : 14500 });
  if (satOn) satellite(true);
  await first; globe.setFlights(traffic.flights); status(); setInterval(async () => { try { await loadFlights(); globe.setFlights(traffic.flights); status(); } catch {} }, 125000);
} catch (e) { $("status").textContent = /WebGL/i.test(e.message) ? "This browser cannot draw the globe. Try Chrome or Edge." : e.message; }
