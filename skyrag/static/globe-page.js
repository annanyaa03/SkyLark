import { $, esc, clock, AIRLINES, loadAirports, loadFlights, traffic, MODES, CODES, airline, details, feet, kmh, plural, mins, arriving, findAirport, findFlight, now } from "./data.js";
import { ask, answerHTML } from "./assistant.js";
import { createGlobe } from "./globe.js";
import { createVoice, say, hush } from "./voice.js";
const TOOL = { find_flights: "Searched the planes", flight_details: "Looked up the flight", airport_weather: "Read the airport weather", unusual_flights: "Checked for unusual signals", search_library: "Searched the library" };
let following = false, shownId = null, globe, selected = null, info = null, here = null, busy = false, turn = 0, voice = null; const answers = [];

function status() {
  const [name, text] = MODES[traffic.mode], old = Math.round((Date.now() / 1000 - traffic.takenAt) / 60);
  const when = traffic.mode === "live" ? `updated ${old < 1 ? "just now" : old + " min ago"}` : traffic.mode === "saved" ? `from ${new Date(traffic.takenAt * 1000).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : "";
  $("status").innerHTML = `<b class="${traffic.mode === "live" ? "text-chart" : "text-minimum"}">${esc(name)}</b><span class="ml-3">${plural(traffic.flights.length, "plane")}</span><span class="ml-3 text-muted">${when}</span>`;
  $("status").title = text;
}
/* What is happening now: always real numbers from the planes on the globe */
function overview() {
  const count = {}; for (const f of traffic.flights) { const k = f.cs.slice(0, 3); if (AIRLINES[k]) count[k] = (count[k] || 0) + 1; }
  const top = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 5), most = top[0]?.[1] || 1, home = findAirport("BOM"), next = home ? arriving(home).slice(0, 4) : [], head = (a, b) => `<h2 class="label flex justify-between border-b border-line pt-5 pb-2 text-muted"><span>${a}</span><span class="font-normal normal-case tracking-normal">${b}</span></h2>`;
  $("now").innerHTML = head("Airlines in the air", "planes") + top.map(([k, n]) => `<button data-line="${k}" title="Show every ${esc(AIRLINES[k])} plane" class="group block w-full border-b border-line py-2 text-left text-base"><span class="flex justify-between gap-3"><span class="truncate transition-colors duration-200 group-hover:text-chart">${esc(AIRLINES[k])}</span><b>${n.toLocaleString("en-IN")}</b></span><span class="mt-1.5 block h-[3px] bg-line"><span class="block h-full bg-chart" style="width:${Math.max(2, n / most * 100)}%"></span></span></button>`).join("")
    + head("Next into Mumbai", "likely") + (next.map(f => `<button data-flight="${esc(f.id)}" class="grid w-full grid-cols-[5.200rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-line py-2 text-left text-base transition-colors duration-200 hover:text-chart"><b>${esc(f.cs)}</b><span class="truncate text-[15px] text-muted">${esc(airline(f))}</span><span class="text-[15px]">${mins(f.eta)}</span></button>`).join("") || `<p class="py-2.5 text-[15px] text-muted">No planes seem to be coming in right now.</p>`);
}

/* The selected plane */
function panel() {
  const f = selected && traffic.byId.get(selected), box = $("plane"); box.hidden = !f; $("globe").style.bottom = f && innerWidth < 1024 ? "62%" : ""; globe.layout(); if (!f) { shownId = null; return; } if (shownId !== f.id) { shownId = f.id; box.classList.remove("slide-in"); void box.offsetWidth; box.classList.add("slide-in"); }
  const n = now(f), line = airline(f), r = info?.route, fits = r && info.route_fits, row = (a, b) => `<div class="flex justify-between gap-4 border-b border-line py-2.5"><dt class="label text-muted">${a}</dt><dd class="text-right font-bold">${b}</dd></div>`;
  const total = fits ? info.km_done + info.km_left : 0;
  box.innerHTML = `<div class="flex items-start justify-between gap-3"><div><h2 class="text-3xl">${esc(f.cs)}</h2><p class="mt-1">${line ? `<button data-line="${f.cs.slice(0, 3)}" class="link min-h-8 font-normal!" title="Show every ${esc(line)} plane">${esc(r?.airline || line)}</button>` : esc(r?.airline || "Airline unknown")}</p></div><button id="shut" class="-mt-1 -mr-2 size-11" aria-label="Close"><svg viewBox="0 0 20 20" class="mx-auto size-4" aria-hidden="true"><path d="M3 3l14 14M17 3L3 17" stroke="currentColor" stroke-width="2"/></svg></button></div>
    ${CODES[f.squawk] ? `<p class="mt-3 font-bold text-emergency">${CODES[f.squawk]}</p><p class="text-[15px] leading-snug">This does not say what happened, and it can be a mistake.</p>` : ""}
    ${!info ? `<p class="mt-5 text-muted">Looking up the route…</p>` : fits ? `<div class="mt-5 flex items-end justify-between"><div><b class="text-2xl">${esc(r.from.iata)}</b><br>${esc(r.from.city)}</div><div class="text-right"><b class="text-2xl">${esc(r.to.iata)}</b><br>${esc(r.to.city)}</div></div><div class="relative mt-3 h-1.5 bg-line"><div class="h-full bg-course transition-[width] duration-700" style="width:${Math.round(info.km_done / total * 100)}%"></div></div><p class="mt-2 text-[15px]">${info.km_left.toLocaleString("en-IN")} km left, about ${mins(info.minutes_left)}</p>` : `<p class="mt-5 leading-relaxed">${r ? "The route on file does not match where this plane is, so it is not shown." : "Destination unknown. Planes do not broadcast where they are going."}</p>`}
    <dl class="mt-5 border-t border-line text-[15px]">${row("Height", feet(n.alt))}${row("Speed", kmh(f.speed))}${row("Going", f.climb > 1 ? "Up" : f.climb < -1 ? "Down" : "Level")}${row("Aircraft", esc(info?.aircraft?.type || (info ? "Unknown" : "…")))}${info?.path_shape?.startsWith("circling") ? row("Path", "Circling") : ""}</dl>
    <button data-follow class="${following ? "btn" : "btn-line"} mt-5 w-full" aria-pressed="${following}">${following ? "Following" : "Follow this plane"}</button><div class="mt-4 grid gap-1">${info?.path_shape?.startsWith("circling") ? `<button data-ask="Why is this plane flying in circles?" class="link min-h-9 text-left">Why is it circling?</button>` : `<button data-ask="What is this plane doing right now?" class="link min-h-9 text-left">What is it doing now?</button>`}${fits ? `<a class="link flex min-h-9 items-center" href="airport.html#${esc(r.to.iata)}">See ${esc(r.to.city)} airport</a>` : ""}</div>`;
}
async function select(id, fly = true) {
  const f = id && traffic.byId.get(id); if ((f ? f.id : null) !== selected) { following = false; globe.follow(false); } selected = f ? f.id : null; info = null; globe.select(selected); panel(); if (!f) return;
  const n = now(f); if (fly) globe.fly({ lat: n.lat, lon: n.lon, km: Math.min(globe.view.km, 2600) });
  try { const d = await details(f.id); if (selected !== f.id) return; info = d; globe.select(f.id, d); if (fly && d.path_shape?.startsWith("circling")) globe.fly({ km: 500 }); } catch { info = { path: [] }; } panel();
}

/* Questions */
function show(scene) {
  if (!scene) return; const ids = (scene.flights || []).filter(i => traffic.byId.has(i)); globe.highlight(ids); $("reset").hidden = !ids.length;
  if (scene.select && traffic.byId.has(scene.select)) select(scene.select, false); else if (ids.length) select(null); if (scene.view) globe.fly(scene.view);
}
function draw() {
  $("log").innerHTML = answers.length ? answers.map((a, i) => `<article data-i="${i}" class="${a.fresh ? "settle " : ""}border-b border-line py-5"><h2 class="text-[15px] font-normal tracking-normal text-muted normal-case">${esc(a.q)}</h2>${a.wait ? `<p class="waiting mt-2 text-lg">Looking…</p>` : `<p class="mt-2 text-lg leading-relaxed">${answerHTML(a.answer, esc)}</p>
    ${a.warning ? `<p class="mt-2 text-[15px] text-minimum">${esc(a.warning)} This is a simple answer without AI.</p>` : ""}
    ${a.sources.filter(s => a.open === s.number).map(s => `<blockquote class="mt-3 bg-land p-4 settle text-[15px] leading-relaxed">${esc(s.text)}<footer class="mt-2"><a class="link" href="library.html#${esc(s.document.replace(/\.pdf$/, ""))}-${s.page}">${esc(s.document)}, page ${s.page}</a></footer></blockquote>`).join("")}
    ${a.steps.length ? `<details class="mt-3 text-[15px]"><summary class="text-muted">How it found this</summary><ol class="mt-2">${a.steps.map(s => `<li class="py-1">${TOOL[s.tool] || esc(s.tool)}${Object.values(s.input || {}).filter(Boolean).length ? `: ${esc(Object.values(s.input).filter(Boolean).join(", "))}` : ""}${s.count != null ? ` (${s.count} found)` : ""}${s.problem ? ` <span class="text-minimum">${esc(s.problem)}</span>` : ""}</li>`).join("")}</ol></details>` : ""}
    ${a.scene?.view ? `<button data-show="${i}" class="link mt-2 min-h-9 text-[15px] font-normal!">Show on the globe</button>` : ""}`}</article>`).join("") : "";
}
// Simple orders work at once, spoken or typed, without using the AI. Each returns what to say back.
function order(q) {
  const s = q.toLowerCase().replace(/[.,!?]/g, "").replace(/^(please|can you|could you|now) /, "").trim(); let m;
  if (/^((show|turn on|switch to) )?(me )?(the )?satellite( view| map)?( on)?$/.test(s)) { satellite(true); return "Satellite view."; }
  if (/^((show|switch to|back to) )?(me )?(the )?(normal|dark|plain) (view|map)$|^(turn off|hide) (the )?satellite( view)?$|^satellite( view)? off$/.test(s)) { satellite(false); return "Normal map."; }
  if (/^zoom in/.test(s)) { globe.zoom(1 / 2); return "Zooming in."; }
  if (/^zoom out/.test(s)) { globe.zoom(2); return "Zooming out."; }
  if (/^(show|bring back) (me )?(all|every)( the)? (planes?|flights?)$|^(reset|clear)$/.test(s)) { clearAll(); globe.fly({ km: 5200 }); return "Showing all planes."; }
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
  if ("follow" in t.dataset) followToggle(); if (t.dataset.flight) { clearAll(); select(t.dataset.flight); }
  if (t.dataset.line) { const l = traffic.flights.filter(f => f.cs.startsWith(t.dataset.line)); globe.highlight(l.map(f => f.id)); globe.fly({ km: Math.max(globe.view.km, 6500) }); $("reset").hidden = false; $("say").textContent = `${plural(l.length, AIRLINES[t.dataset.line] + " plane")} highlighted.`; }
  if (t.dataset.n) { const a = answers[+t.closest("article").dataset.i]; a.open = a.open === +t.dataset.n ? null : +t.dataset.n; draw(); }
});
$("in").onclick = () => globe.zoom(1 / 1.5); $("out").onclick = () => globe.zoom(1.5);
$("night").onchange = $("ports").onchange = () => globe.options({ night: $("night").checked, airports: $("ports").checked });
async function satellite(on) { $("sat").checked = on; $("credit").hidden = !on; try { localStorage.setItem("satellite", on ? "1" : ""); } catch {} try { await globe.satellite(on); } catch (e) { $("sat").checked = false; $("credit").hidden = true; $("say").textContent = e.message; } }
$("sat").onchange = () => satellite($("sat").checked);
$("ahead").oninput = () => lookAhead(+$("ahead").value);
$("reset").onclick = clearAll;
$("voice").onchange = () => { if (!$("voice").checked) hush(); };
$("here").onclick = () => { $("say").textContent = "Finding you…"; if (!navigator.geolocation) { $("say").textContent = "This browser does not share a position. Type a city instead."; return; } navigator.geolocation.getCurrentPosition(p => { here = [p.coords.latitude, p.coords.longitude]; globe.mark({ lat: here[0], lon: here[1], label: "You" }); globe.fly({ lat: here[0], lon: here[1], km: 600 }); $("say").textContent = "Found you. Now ask which planes are above you."; }, () => $("say").textContent = "Your position was not shared. Type a city instead.", { timeout: 12000 }); };
voice = createVoice({ button: $("mic"), canvas: $("wave"), status: $("say"), heard: t => $("q").value = t, run });
addEventListener("keydown", e => { if (e.key.toLowerCase() === "v" && !e.ctrlKey && !e.metaKey && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) $("mic").click(); if (e.key === "Escape" && selected) select(null); });

try {
  const first = loadFlights(); first.catch(() => {}); await loadAirports(); globe = await createGlobe($("globe"), { onPick: f => select(f?.id), onAirport: port, center: w => !$("plane").hidden && innerWidth >= 1024 ? [(w - 330) / 2 / w, .5] : [.5, .5], lat: 21, lon: 78, km: 5200 });
  try { if (localStorage.getItem("satellite")) satellite(true); } catch {}
  await first; globe.setFlights(traffic.flights); status(); overview();
  const go = () => { const h = decodeURIComponent(location.hash.slice(1)); if (h === "ask") { let q = "", aloud = ""; try { q = sessionStorage.getItem("ask") || ""; sessionStorage.removeItem("ask"); aloud = sessionStorage.getItem("aloud"); sessionStorage.removeItem("aloud"); } catch {} if (q) run(q).then(text => { if (aloud) { if (!voice.on) say(text); $("say").textContent = "Press Speak to keep talking."; } }); } else if (h) { const f = findFlight(h); if (f) select(f.id); else { const a = findAirport(h); if (a) port(a); else $("say").textContent = `${h} is not on the map right now.`; } } };
  go(); addEventListener("hashchange", go);
  setInterval(async () => { try { await loadFlights(); globe.setFlights(traffic.flights); if (selected && !traffic.byId.has(selected)) select(null); else panel(); overview(); } catch (e) { $("say").textContent = e.message; } status(); }, 125000); setInterval(status, 30000);
} catch (e) { $("status").textContent = /WebGL/i.test(e.message) ? "This browser cannot draw the globe. Try Chrome or Edge." : e.message; }
