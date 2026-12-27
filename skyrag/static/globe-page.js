import { $, esc, clock, AIRLINES, loadAirports, loadFlights, keepFresh, traffic, MODES, CODES, airline, details, feet, kmh, plural, mins, arriving, findAirport, findFlight, now } from "./data.js";
import { ask, answerHTML } from "./assistant.js";
import { createGlobe } from "./globe.js";
import { createVoice, say, hush } from "./voice.js";
const TOOL = { find_flights: "Searched the planes", flight_details: "Looked up the flight", airport_weather: "Read the airport weather", unusual_flights: "Checked for unusual signals", search_library: "Searched the library", find_satellites: "Worked out where the satellites are" };
let following = false, shownId = null, globe, selected = null, info = null, here = null, busy = false, turn = 0, voice = null; const answers = [];

function status() {
  if (inSpace) { $("status").innerHTML = `<b class="text-chart">Satellites</b><span class="ml-3">${space.ofKinds(kinds).length} shown</span><span class="ml-3 text-muted">worked out from their orbits</span>`; $("status").title = "Orbits from CelesTrak"; return; }
  const [name, text] = MODES[traffic.mode], old = Math.round((Date.now() / 1000 - traffic.takenAt) / 60);
  const when = traffic.mode === "live" ? `updated ${old < 1 ? "just now" : old + " min ago"}` : traffic.mode === "saved" ? `from ${new Date(traffic.takenAt * 1000).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : "";
  $("status").innerHTML = `<b class="${traffic.mode === "live" ? "text-chart" : "text-minimum"}">${esc(name)}</b><span class="ml-3">${plural(traffic.flights.length, "plane")}</span><span class="ml-3 text-muted">${when}</span>`;
  $("status").title = text;
}
/* What is happening now: always real numbers from the planes on the globe */
function overview() {
  if (inSpace) return;
  const count = {}; for (const f of traffic.flights) { const k = f.cs.slice(0, 3); if (AIRLINES[k]) count[k] = (count[k] || 0) + 1; }
  const top = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 4), home = findAirport("BOM"), next = home ? arriving(home).slice(0, 4) : [], line = "flex w-full items-baseline justify-between gap-3 py-1.5 text-left text-base transition-colors duration-200 hover:text-chart";
  $("now").innerHTML = `<h2 class="label pt-3 pb-1.5 text-muted">Airlines in the air</h2>` + top.map(([k, n]) => `<button data-line="${k}" title="Show every ${esc(AIRLINES[k])} plane" class="${line}"><span class="truncate">${esc(AIRLINES[k])}</span><b>${n.toLocaleString("en-IN")}</b></button>`).join("")
    + `<h2 class="label pt-7 pb-1.5 text-muted">Likely next into Mumbai</h2>` + (next.map(f => `<button data-flight="${esc(f.id)}" title="${esc(airline(f))}" class="${line}"><span>${esc(f.cs)}</span><b>${mins(f.eta)}</b></button>`).join("") || `<p class="py-1.5 text-[15px] text-muted">None right now.</p>`);
}

/* The selected plane */
function panel() {
  if (orb) return orbPanel();
  const f = selected && traffic.byId.get(selected), box = $("plane"); box.hidden = !f; $("globe").style.bottom = f && innerWidth < 1024 ? "62%" : ""; globe.layout(); if (!f) { shownId = null; return; } if (shownId !== f.id) { shownId = f.id; box.classList.remove("slide-in"); void box.offsetWidth; box.classList.add("slide-in"); }
  const n = now(f), line = airline(f), r = info?.route, fits = r && info.route_fits, row = (a, b) => `<div class="flex justify-between gap-4 py-1.5"><dt class="label text-muted">${a}</dt><dd class="text-right font-bold">${b}</dd></div>`;
  const total = fits ? info.km_done + info.km_left : 0;
  box.innerHTML = `<div class="flex items-start justify-between gap-3"><div><h2 class="text-3xl">${esc(f.cs)}</h2><p class="mt-1">${line ? `<button data-line="${f.cs.slice(0, 3)}" class="link min-h-8 font-normal!" title="Show every ${esc(line)} plane">${esc(r?.airline || line)}</button>` : esc(r?.airline || "Airline unknown")}</p></div><button id="shut" class="-mt-1 -mr-2 size-11" aria-label="Close"><svg viewBox="0 0 20 20" class="mx-auto size-4" aria-hidden="true"><path d="M3 3l14 14M17 3L3 17" stroke="currentColor" stroke-width="2"/></svg></button></div>
    ${CODES[f.squawk] ? `<p class="mt-3 font-bold text-emergency">${CODES[f.squawk]}</p><p class="text-[15px] leading-snug">This does not say what happened, and it can be a mistake.</p>` : ""}
    ${!info ? `<p class="mt-5 text-muted">Looking up the route…</p>` : fits ? `<div class="mt-5 flex items-end justify-between"><div><b class="text-2xl">${esc(r.from.iata)}</b><br>${esc(r.from.city)}</div><div class="text-right"><b class="text-2xl">${esc(r.to.iata)}</b><br>${esc(r.to.city)}</div></div><div class="relative mt-3 h-1.5 bg-line"><div class="h-full bg-course transition-[width] duration-700" style="width:${Math.round(info.km_done / total * 100)}%"></div></div><p class="mt-2 text-[15px]">${info.km_left.toLocaleString("en-IN")} km left, about ${mins(info.minutes_left)}</p>` : `<p class="mt-5 leading-relaxed">${r ? "The route on file does not match where this plane is, so it is not shown." : "Destination unknown. Planes do not broadcast where they are going."}</p>`}
    <dl class="mt-6 text-[15px]">${row("Height", feet(n.alt))}${row("Speed", kmh(f.speed))}${row("Going", f.climb > 1 ? "Up" : f.climb < -1 ? "Down" : "Level")}${row("Aircraft", esc(info?.aircraft?.type || (info ? "Unknown" : "…")))}${info?.path_shape?.startsWith("circling") ? row("Path", "Circling") : ""}</dl>
    <button data-follow class="${following ? "btn" : "btn-line"} mt-5 w-full" aria-pressed="${following}">${following ? "Following" : "Follow this plane"}</button><div class="mt-4 grid gap-1">${info?.path_shape?.startsWith("circling") ? `<button data-ask="Why is this plane flying in circles?" class="link min-h-9 text-left">Why is it circling?</button>` : `<button data-ask="What is this plane doing right now?" class="link min-h-9 text-left">What is it doing now?</button>`}${fits ? `<a class="link flex min-h-9 items-center" href="airport.html#${esc(r.to.iata)}">See ${esc(r.to.city)} airport</a>` : ""}</div>`;
}
async function select(id, fly = true) {
  if (orb) { orb = null; globe.selectSatellite(null); }
  const f = id && traffic.byId.get(id); if ((f ? f.id : null) !== selected) { following = false; globe.follow(false); } selected = f ? f.id : null; info = null; globe.select(selected); panel(); if (!f) return;
  if (inSpace) satellites(false, false);
  const n = now(f); if (fly) globe.fly({ lat: n.lat, lon: n.lon, km: Math.min(globe.view.km, 2600) });
  try { const d = await details(f.id); if (selected !== f.id) return; info = d; globe.select(f.id, d); if (fly && d.path_shape?.startsWith("circling")) globe.fly({ km: 500 }); } catch { info = { path: [] }; } panel();
}

/* Satellites */
let space = null, orb = null, hand = null; const kinds = new Set(["stations", "starlink"]);
function orbPanel() {
  const box = $("plane"), f = orb && space.facts(orb); box.hidden = !f; $("globe").style.bottom = f && innerWidth < 1024 ? "62%" : ""; globe.layout(); if (!f) return; const row = (a, b) => `<div class="flex justify-between gap-4 py-1.5"><dt class="label text-muted">${a}</dt><dd class="text-right font-bold">${b}</dd></div>`; shownId = null;
  box.innerHTML = `<div class="flex items-start justify-between gap-3"><div><h2 class="text-3xl [overflow-wrap:anywhere]">${esc(orb.name)}</h2><p class="mt-1 text-muted">${/Space Station$/.test(orb.name) ? "Space station with people on board" : esc(f.kind)}</p></div><button id="shut" class="-mt-1 -mr-2 size-11 shrink-0" aria-label="Close"><svg viewBox="0 0 20 20" class="mx-auto size-4" aria-hidden="true"><path d="M3 3l14 14M17 3L3 17" stroke="currentColor" stroke-width="2"/></svg></button></div>
    <dl class="mt-6 text-[15px]">${row("Height", Math.round(f.height).toLocaleString("en-IN") + " km")}${row("Speed", (Math.round(f.speed / 100) * 100).toLocaleString("en-IN") + " km/h")}${row("One orbit", mins(Math.round(orb.minutes)))}${row("Nearest city", `${esc(f.near.city)}, ${Math.round(f.far).toLocaleString("en-IN")} km`)}</dl>
    <p class="mt-5 text-[15px] leading-relaxed text-muted">The position is worked out from its published orbit. The line shows one full orbit.</p>`;
}
function pickOrb(s, fly = true) {
  if (selected) { selected = null; info = null; following = false; globe.follow(false); globe.select(null); } orb = s; globe.selectSatellite(s?.id, s ? space.orbit(s) : []); orbPanel(); if (!s || !fly) return; const f = space.facts(s); if (f) globe.fly({ lat: f.lat, lon: f.lon, km: Math.min(45000, Math.max(6000, f.height * 2.2)) });
}
let inSpace = false; const planeTips = $("tips").innerHTML, tip = q => `<button data-ask="${q}" class="block w-full py-1.5 text-left text-base text-chart transition-colors duration-200 hover:text-deep">${q}</button>`;
function drawKinds() {
  const of = k => [...space.all.values()].filter(s => s.kind === k), stations = [...space.all.values()].filter(s => /Space Station$/.test(s.name)), row = "flex w-full items-center justify-between gap-3 py-1.5 text-left text-base transition-colors duration-200 hover:text-chart";
  $("now").innerHTML = `<h2 class="label pt-3 pb-1.5 text-muted">Satellites shown</h2>${Object.entries(space.KINDS).map(([k, name]) => of(k).length ? `<label class="${row} cursor-pointer"><span class="flex items-center gap-2.5"><input type="checkbox" data-kind="${k}" ${kinds.has(k) ? "checked" : ""} class="size-4 accent-chart">${name}</span><b>${of(k).length}</b></label>` : "").join("")}
    ${stations.length ? `<h2 class="label pt-7 pb-1.5 text-muted">People on board</h2>${stations.map(s => `<button data-orb="${s.id}" class="${row}">${esc(s.name)}</button>`).join("")}` : ""}`;
  const list = space.ofKinds(kinds); if (orb && !list.includes(orb)) pickOrb(null); globe.setSatellites(list, space.at); if (orb) globe.selectSatellite(orb.id, space.orbit(orb)); status();
}
// Either planes or satellites, never both.
async function satellites(on, fly = true) {
  if (on && inSpace) return true;
  if (on) { try { space ||= await import("./space.js"); await space.loadSpace(); } catch (e) { $("say").textContent = e.message; return false; } }
  inSpace = on; document.querySelectorAll("#mode button").forEach(b => b.setAttribute("aria-pressed", (b.dataset.mode === "satellites") === on)); $("aheadBox").hidden = $("portsBox").hidden = on; globe.options({ planes: !on, airports: !on && $("ports").checked });
  if (on) { clearAll(); if (selected) select(null); globe.mark(null); $("tips").innerHTML = ["Where is the ISS right now?", "Which satellites are above Mumbai?", "How high do GPS satellites fly?"].map(tip).join(""); drawKinds(); if (fly && globe.view.km < 11000) globe.fly({ km: 14000 }); }
  else { if (orb) pickOrb(null); globe.setSatellites(null); $("tips").innerHTML = planeTips; overview(); status(); if (fly && globe.view.km > 9000) globe.fly({ km: 5200 }); }
  return true;
}
$("mode").onclick = e => { const m = e.target.dataset.mode; if (m) satellites(m === "satellites"); };
$("now").addEventListener("change", e => { const k = e.target.dataset.kind; if (!k) return; if (e.target.checked) kinds.add(k); else kinds.delete(k); drawKinds(); if (e.target.checked && k !== "stations" && k !== "starlink" && globe.view.km < 40000) globe.fly({ km: k === "weather" ? 55000 : 42000 }); });
setInterval(() => { if (orb) orbPanel(); }, 2000);
async function showOrb(name) { if (!await satellites(true, false)) return; const s = space.findSpace(name); if (s) { kinds.add(s.kind); drawKinds(); pickOrb(s); } else $("say").textContent = `${name} was not found among the satellites shown here.`; }

/* Hand control */
async function handControl(on) {
  if (!on) { hand?.stop(); return; }
  if (!hand) { const { createHand } = await import("./hand.js"); hand = createHand({ canvas: $("handView"), status: t => { if ($("handSay").textContent !== t) $("handSay").textContent = t; }, turn: (x, y) => globe.drag(x, y), zoom: factor => globe.zoom(factor), stopped: why => { globe.setZoomDir(0); $("hand").hidden = true; $("handOn").textContent = "Control with your hand"; if (why) $("say").textContent = why; } }); }
  $("hand").hidden = false; if (innerWidth < 1024) $("globe").scrollIntoView({ block: "start", behavior: "smooth" }); $("handOn").textContent = "Stop hand control"; hand.start();
}
$("handOn").onclick = () => handControl(!hand?.on); $("handOff").onclick = () => handControl(false);

/* Questions */
function show(scene) {
  if (!scene) return; if (inSpace && !scene.satellites && (scene.flights?.length || scene.select)) satellites(false, false); const ids = (scene.flights || []).filter(i => traffic.byId.has(i)); globe.highlight(ids); $("reset").hidden = !ids.length;
  if (scene.select && traffic.byId.has(scene.select)) select(scene.select, false); else if (ids.length) select(null); if (scene.view && !scene.satellites) globe.fly(scene.view);
  if (scene.satellites) satellites(true, false).then(ok => { if (!ok) return; for (const i of scene.satellites) { const s = space.all.get(i); if (s) kinds.add(s.kind); } drawKinds(); const s = space.all.get(scene.satellite); if (s) pickOrb(s, false); if (scene.view) globe.fly(scene.view); });
}
function draw() {
  $("log").innerHTML = answers.length ? answers.map((a, i) => `<article data-i="${i}" class="${a.fresh ? "settle " : ""}pt-3 pb-5"><h2 class="text-[15px] font-normal tracking-normal text-muted normal-case">${esc(a.q)}</h2>${a.wait ? `<p class="waiting mt-2 text-lg">Looking…</p>` : `<p class="mt-2 text-lg leading-relaxed">${answerHTML(a.answer, esc)}</p>
    ${a.warning ? `<p class="mt-2 text-[15px] text-minimum">${esc(a.warning)} This is a simple answer without AI.</p>` : ""}
    ${a.sources.filter(s => a.open === s.number).map(s => `<blockquote class="mt-3 bg-land p-4 settle text-[15px] leading-relaxed">${esc(s.text)}<footer class="mt-2"><a class="link" href="library.html#${esc(s.document.replace(/\.pdf$/, ""))}-${s.page}">${esc(s.document)}, page ${s.page}</a></footer></blockquote>`).join("")}
    ${a.steps.length ? `<details class="mt-3 text-[15px]"><summary class="text-muted">How it found this</summary><ol class="mt-2">${a.steps.map(s => `<li class="py-1">${TOOL[s.tool] || esc(s.tool)}${Object.values(s.input || {}).filter(Boolean).length ? `: ${esc(Object.values(s.input).filter(Boolean).join(", "))}` : ""}${s.count != null ? ` (${s.count} found)` : ""}${s.problem ? ` <span class="text-minimum">${esc(s.problem)}</span>` : ""}</li>`).join("")}</ol></details>` : ""}
    ${a.scene?.view ? `<button data-show="${i}" class="link mt-2 min-h-9 text-[15px] font-normal!">Show on the globe</button>` : ""}`}</article>`).join("") : "";
}
// Simple orders work at once, spoken or typed, without using the AI. Each returns what to say back.
function order(q) {
  const s = q.toLowerCase().replace(/[.,!?]/g, "").replace(/^(please|can you|could you|now) /, "").trim(); let m;
  if (/^((show|turn on|switch on) )?(me )?(the )?satellites( on)?$/.test(s)) { satellites(true); return "Showing satellites."; }
  if (/^((show|switch to|back to) )?(me )?(the )?(planes|flights)$/.test(s)) { satellites(false); return "Showing planes."; }
  if (/^(hide|turn off|switch off|remove) (the )?satellites$|^satellites off$/.test(s)) { satellites(false); return "Showing planes."; }
  if (m = s.match(/^(?:show|show me|find|go to) (?:the )?(iss|(?:international |tiangong )?space station|tiangong)$/)) { showOrb(m[1]); return m[1].startsWith("t") ? "Here is Tiangong." : "Here is the International Space Station."; }
  if (/^(start |turn on |use )?hand control( on)?$/.test(s)) { handControl(true); return "Starting hand control."; }
  if (/^(stop|turn off|end) hand control$|^hand control off$/.test(s)) { handControl(false); return "Hand control is off."; }
  if (/^((show|turn on|switch to) )?(me )?(the )?(satellite( view| map)?|terrain)( on)?$/.test(s)) { satellite(true); return "Terrain."; }
  if (/^((show|switch to|back to) )?(me )?(the )?(normal|dark|plain) (view|map)$|^(turn off|hide) (the )?(satellite( view)?|terrain)$|^satellite( view)? off$/.test(s)) { satellite(false); return "Terrain is off."; }
  if (/^zoom in/.test(s)) { globe.zoom(1 / 2); return "Zooming in."; }
  if (/^zoom out/.test(s)) { globe.zoom(2); return "Zooming out."; }
  if (/^(show|bring back) (me )?(all|every)( the)? (planes?|flights?)$|^(reset|clear)$/.test(s)) { if (inSpace) satellites(false); clearAll(); globe.fly({ km: 5200 }); return "Showing all planes."; }
  if (/^(stop following|unfollow)/.test(s)) { if (following) followToggle(); return "No longer following."; }
  if (/^follow (this|that|the|it)/.test(s)) { if (!selected) return "Select a plane first."; if (!following) followToggle(); return `Following ${traffic.byId.get(selected).cs}.`; }
  if (/^(close|close this|go back)$/.test(s)) { select(null); return "Closed."; }
  if (m = s.match(/^look ahead (\d+)/)) { lookAhead(Math.min(60, +m[1])); return `Showing ${clock.ahead} minutes from now, if every plane keeps going straight.`; }
  if (/^(back to now|show now|now|look ahead)$/.test(s)) { lookAhead(0); return "Back to now."; }
  if (m = s.match(/^(?:show|show me|go to|fly to|take me to|find) (.+)$/)) { const f = findFlight(m[1]), a = !f && !/plane|flight|land|leav|arriv/.test(m[1]) && findAirport(m[1], true); if (f) { clearAll(); select(f.id); return `Here is ${f.cs}.`; } if (a) { port(a); return `Here is ${a.city || a.name}.`; } }
  return null;
}
function clearAll() { globe.highlight(null); $("reset").hidden = true; }
function followToggle() { following = !following; if (following) globe.fly({ km: Math.min(globe.view.km, 900) }); setTimeout(() => globe.follow(following), following ? 950 : 0); panel(); }
function lookAhead(n) { clock.ahead = n; $("ahead").value = n; $("aheadN").textContent = n ? `+${n} min` : "Now"; if (!voice?.on) $("say").textContent = n ? "Showing where planes will be if they keep going straight at the same speed." : ""; }
async function run(q) {
  q = q.trim(); if (!q || busy) return ""; $("q").value = ""; hush(); const done = order(q); if (done) { if (!voice?.on) $("say").textContent = done; return done; }
  const f = findFlight(q); if (f) { clearAll(); select(f.id); return `Here is ${f.cs}.`; }
  const a = q.split(/\s+/).length < 4 && findAirport(q); if (a) { port(a); return `Here is ${a.city || a.name}.`; }
  busy = true; $("send").disabled = true; const item = { q, wait: true, fresh: true, sources: [], steps: [] }; answers.unshift(item); draw(); $("side").scrollTop = 0; const id = ++turn;
  try { Object.assign(item, await ask(q, { here, selected }), { wait: false, fresh: true }); } catch (e) { Object.assign(item, { wait: false, answer: e.message }); }
  busy = false; $("send").disabled = false; draw(); item.fresh = false; if (id === turn) show(item.scene); if ($("voice").checked && !voice?.on) say(item.answer); return item.answer;
}
function port(a) { globe.highlight(null); select(null); globe.mark({ lat: a.lat, lon: a.lon, label: a.iata }); globe.fly({ lat: a.lat, lon: a.lon, km: 700 }); if (!voice?.on) $("say").innerHTML = `${esc(a.name)}. <a class="link" href="airport.html#${a.iata}">See arrivals and weather</a>`; }

$("ask").addEventListener("submit", e => { e.preventDefault(); run($("q").value); });
document.addEventListener("click", e => {
  const t = e.target.closest("button"); if (!t) return;
  if (t.dataset.ask) run(t.dataset.ask); if (t.dataset.show) show(answers[+t.dataset.show].scene); if (t.id === "shut") select(null);
  if ("follow" in t.dataset) followToggle(); if (t.dataset.flight) { clearAll(); select(t.dataset.flight); } if (t.dataset.orb) pickOrb(space.all.get(+t.dataset.orb));
  if (t.dataset.line) { const l = traffic.flights.filter(f => f.cs.startsWith(t.dataset.line)); globe.highlight(l.map(f => f.id)); globe.fly({ km: Math.max(globe.view.km, 6500) }); $("reset").hidden = false; $("say").textContent = `${plural(l.length, AIRLINES[t.dataset.line] + " plane")} highlighted.`; }
  if (t.dataset.n) { const a = answers[+t.closest("article").dataset.i]; a.open = a.open === +t.dataset.n ? null : +t.dataset.n; draw(); }
});
$("in").onclick = () => globe.zoom(1 / 1.5); $("out").onclick = () => globe.zoom(1.5);
$("night").onchange = $("ports").onchange = () => globe.options({ night: $("night").checked, airports: !inSpace && $("ports").checked });
async function satellite(on) { $("sat").checked = on; $("credit").hidden = !on; try { localStorage.setItem("satellite", on ? "1" : ""); } catch {} try { await globe.satellite(on); } catch (e) { $("sat").checked = false; $("credit").hidden = true; $("say").textContent = e.message; } }
$("sat").onchange = () => satellite($("sat").checked);
$("ahead").oninput = () => lookAhead(+$("ahead").value);
$("reset").onclick = clearAll;
$("voice").onchange = () => { if (!$("voice").checked) hush(); };
$("here").onclick = () => { $("say").textContent = "Finding you…"; if (!navigator.geolocation) { $("say").textContent = "This browser does not share a position. Type a city instead."; return; } navigator.geolocation.getCurrentPosition(p => { here = [p.coords.latitude, p.coords.longitude]; globe.mark({ lat: here[0], lon: here[1], label: "You" }); globe.fly({ lat: here[0], lon: here[1], km: 600 }); $("say").textContent = "Found you. Now ask which planes are above you."; }, () => $("say").textContent = "Your position was not shared. Type a city instead.", { timeout: 12000 }); };
voice = createVoice({ button: $("mic"), canvas: $("wave"), status: $("say"), heard: t => $("q").value = t, run });
addEventListener("keydown", e => { if (e.key.toLowerCase() === "v" && !e.ctrlKey && !e.metaKey && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) $("mic").click(); if (e.key === "Escape" && (selected || orb)) select(null); });

if (location.hash === "#show") { document.body.classList.add("show"); $("show").hidden = false; $("ready").hidden = $("pickVoice").hidden = true; $("showBig").textContent = "SkyLark"; }   // the opening screen at once, while the globe loads
try {
  const first = loadFlights(); first.catch(() => {}); await loadAirports(); globe = await createGlobe($("globe"), { onSatellite: s => pickOrb(s), onPick: f => select(f?.id), onAirport: port, center: w => !document.body.classList.contains("show") && !$("plane").hidden && innerWidth >= 1024 ? [(w - 330) / 2 / w, .5] : [.5, .5], lat: 21, lon: 78, km: 5200 });
  try { if (localStorage.getItem("satellite")) satellite(true); } catch {}
  await first; globe.setFlights(traffic.flights); status(); overview();
  let show = null; satellites.prepare = async () => { space ||= await import("./space.js"); await space.loadSpace(); };
  const startShow = async atOnce => { voice.off(); handControl(false); if (!show) { const { createShow } = await import("./show.js"); show = createShow({ globe, satellites, space: () => space, pickOrb, done: () => { globe.options({ planes: true, airports: $("ports").checked }); if (location.hash === "#show") history.replaceState(null, "", "globe.html"); $("say").textContent = "Ask anything, or press Speak."; } }); } show.open(atOnce); };
  $("showOn").onclick = () => startShow(false);
  const go = () => { const h = decodeURIComponent(location.hash.slice(1)); if (h === "show") startShow(true); else if (h === "ask") { let q = "", aloud = ""; try { q = sessionStorage.getItem("ask") || ""; sessionStorage.removeItem("ask"); aloud = sessionStorage.getItem("aloud"); sessionStorage.removeItem("aloud"); } catch {} if (q) run(q).then(text => { if (aloud) { if (!voice.on) say(text); $("say").textContent = "Press Speak to keep talking."; } }); } else if (/^satellite-\d+$/.test(h)) { satellites(true, false).then(ok => { const s = ok && space.all.get(+h.slice(10)); if (s) { kinds.add(s.kind); drawKinds(); pickOrb(s); } }); } else if (h) { const f = findFlight(h); if (f) select(f.id); else { const a = findAirport(h); if (a) port(a); else $("say").textContent = `${h} is not on the map right now.`; } } };
  go(); addEventListener("hashchange", go);
  keepFresh(() => { globe.setFlights(traffic.flights); if (selected && !traffic.byId.has(selected)) select(null); else panel(); overview(); status(); }, e => { $("say").textContent = e.message; }); setInterval(status, 30000);
} catch (e) { $("show").hidden = true; document.body.classList.remove("show"); $("status").textContent = /WebGL/i.test(e.message) ? "This browser cannot draw the globe. Try Chrome or Edge." : e.message; }
