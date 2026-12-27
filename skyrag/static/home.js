import { $, esc, loadAirports, loadFlights, traffic, MODES, airline, details, feet, kmh, plural } from "./data.js";
import { createGlobe } from "./globe.js";
import { createVoice } from "./voice.js";
let globe, turn = 0;
let sat = false;
let inSpace = false, space = null, orb = null, hand = null;
const status = () => { if (inSpace) { $("status").textContent = `${space.ofKinds(SHOWN).length} satellites. Positions are worked out from their orbits.${sat ? " Satellite pictures: NASA." : ""}`; return; } if (traffic.mode !== "none") $("status").textContent = `${plural(traffic.flights.length, "plane")}. ${MODES[traffic.mode][1]}${sat ? " Satellite pictures: NASA." : ""}`; };
async function satellite(on) {   // the choice is shared with the Globe page
  sat = on; $("sat").setAttribute("aria-pressed", on); document.body.classList.toggle("photo", on); status(); try { localStorage.setItem("satellite", on ? "1" : ""); } catch {}
  try { await globe?.satellite(on); } catch (e) { await satellite(false); $("pick").textContent = e.message; }
}
$("sat").onclick = () => satellite(!sat);

/* Planes or satellites */
const SHOWN = new Set(["stations", "starlink"]), HINT = { planes: "Turn the globe and select a plane.", satellites: "Turn the globe and select a satellite." };
function pickOrb(s) {
  orb = s; globe.selectSatellite(s?.id, s ? space.orbit(s) : []); if (!s) { $("pick").textContent = HINT.satellites; return; }
  const f = space.facts(s); if (f) $("pick").innerHTML = `<b>${esc(s.name)}</b>. ${Math.round(f.height).toLocaleString("en-IN")} km up, ${(Math.round(f.speed / 100) * 100).toLocaleString("en-IN")} km/h. <a class="link pointer-events-auto" href="globe.html#satellite-${s.id}">See more</a>`;
}
async function show(what) {
  const on = what === "satellites"; if (!globe || on === inSpace) return;
  if (on) { $("pick").textContent = "Loading the satellites…"; try { space ||= await import("./space.js"); await space.loadSpace(); } catch (e) { $("pick").textContent = e.message; return; } }
  inSpace = on; turn++; orb = null; document.querySelectorAll("#mode button").forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === what)); globe.select(null); globe.options({ planes: !on, airports: !on });
  globe.setSatellites(on ? space.ofKinds(SHOWN) : null, space?.at); globe.selectSatellite(null); $("pick").textContent = HINT[what]; status(); $("q").placeholder = on ? "Where is the ISS right now?" : "Which planes are landing in Mumbai?";
}
$("mode").onclick = e => { if (e.target.dataset.mode) show(e.target.dataset.mode); };

/* Hand control */
async function handControl(on) {
  if (!on) { hand?.stop(); return; } if (!globe) return;
  if (!hand) { const { createHand } = await import("./hand.js"); hand = createHand({ canvas: $("handView"), status: t => { if ($("handSay").textContent !== t) $("handSay").textContent = t; }, turn: (x, y) => globe.drag(x, y), zoom: k => globe.zoom(k), stopped: why => { $("hand").hidden = true; $("handOn").textContent = "Use your hand"; if (why) $("say").textContent = why; } }); }
  $("hand").hidden = false; $("handOn").textContent = "Stop hand"; hand.start();
}
$("handOn").onclick = () => handControl(!hand?.on); $("handOff").onclick = () => handControl(false);
async function pick(f) {
  const id = ++turn; if (!f) { globe.select(null); $("pick").textContent = HINT[inSpace ? "satellites" : "planes"]; if (orb) { orb = null; globe.selectSatellite(null); } return; }
  globe.select(f.id); const line = airline(f), first = `<b>${esc(f.cs)}</b>${line ? ", " + esc(line) : ""}. ${feet(f.alt)}, ${kmh(f.speed)}. `, link = `<a class="link pointer-events-auto" href="globe.html#${encodeURIComponent(f.cs)}">Follow it</a>`; $("pick").innerHTML = first + link;
  try { const d = await details(f.id); if (id !== turn) return; globe.select(f.id, d); if (d.route && d.route_fits) $("pick").innerHTML = first + `${esc(d.route.from.city)} to ${esc(d.route.to.city)}. ` + link; } catch {}
}
function go(q, aloud) { try { sessionStorage.setItem("ask", q); if (aloud) sessionStorage.setItem("aloud", "1"); } catch {} location.href = "globe.html#ask"; }
$("ask").addEventListener("submit", e => { e.preventDefault(); go($("q").value.trim() || $("q").placeholder); });
createVoice({ button: $("mic"), canvas: $("wave"), status: $("say"), once: true, heard: t => $("q").value = t, run: async t => go(t, true) });
try {
  const first = loadFlights(); first.catch(() => {}); await loadAirports();
  globe = await createGlobe($("globe"), { spin: true, onPick: pick, onSatellite: pickOrb, center: w => w >= 900 ? [.76, .5] : [.5, .5], lat: 18, lon: 70, km: innerWidth >= 1024 ? 12500 : 14500 });
  let saved = ""; try { saved = localStorage.getItem("satellite"); } catch {} if (saved || sat) satellite(true);
  await first; globe.setFlights(traffic.flights); status(); setInterval(async () => { try { await loadFlights(); globe.setFlights(traffic.flights); status(); } catch {} }, 125000);
} catch (e) { $("status").textContent = /WebGL/i.test(e.message) ? "This browser cannot draw the globe. Try Chrome or Edge." : e.message; }
