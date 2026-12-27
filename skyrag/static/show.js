// The show: a short spoken tour that uses what is really happening right now.
// globe.html#show starts it at once. The button on the Globe page waits for a wave at the camera first; the space bar works in place of the wave. Esc ends it.
import { $, traffic, airline, arriving, findAirport, now, mins } from "./data.js";
import { say, hush, voices, chosenVoice, voicesReady } from "./voice.js";
import { createHand } from "./hand.js";
const still = matchMedia("(prefers-reduced-motion: reduce)").matches, sleep = ms => new Promise(r => setTimeout(r, ms)), count = n => n.toLocaleString("en-IN");

// A wave: the hand changes direction at least three times in a short while.
export function waveFinder(found) {
  let edge = null, way = 0, turns = [];
  return (x, t = performance.now()) => {
    if (edge === null) { edge = x; return; }
    if (way !== 1 && x - edge > .045) { way = 1; edge = x; turns.push(t); } else if (way !== -1 && edge - x > .045) { way = -1; edge = x; turns.push(t); } else edge = way === 1 ? Math.max(edge, x) : way === -1 ? Math.min(edge, x) : edge;
    turns = turns.filter(k => t - k < 2800); if (turns.length >= 4) { turns = []; way = 0; edge = null; found(); }
  };
}

// A little sound, made here and not a recording: a rising chord at the start and a soft rush of air for each flight.
function createSound() {
  const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; const c = new A(), out = c.createGain(); out.gain.value = .5; out.connect(c.destination);
  const noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  addEventListener("pointerdown", () => { if (c.state === "suspended") c.resume(); });
  return {
    rise() { const t = c.currentTime, f = c.createBiquadFilter(), g = c.createGain(); f.type = "lowpass"; f.frequency.setValueAtTime(160, t); f.frequency.exponentialRampToValueAtTime(2400, t + 2.4); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.16, t + 1.6); g.gain.exponentialRampToValueAtTime(.0001, t + 6); f.connect(g).connect(out); for (const h of [110, 164.8, 220, 277.2, 329.6, 440]) for (const k of [-3, 3]) { const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = h; o.detune.value = k; const q = c.createGain(); q.gain.value = .16; o.connect(q).connect(f); o.start(t); o.stop(t + 6.1); } },
    whoosh() { const t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise; f.type = "bandpass"; f.Q.value = .8; f.frequency.setValueAtTime(220, t); f.frequency.exponentialRampToValueAtTime(1500, t + .7); f.frequency.exponentialRampToValueAtTime(260, t + 1.7); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.22, t + .6); g.gain.exponentialRampToValueAtTime(.0001, t + 1.8); s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + 1.9); },
    end() { out.gain.linearRampToValueAtTime(0, c.currentTime + .4); setTimeout(() => c.close(), 600); }
  };
}

export function createShow({ globe, satellites, space, pickOrb, done }) {
  let stage = "off", turn = 0, hand = null, sound = null, drift = 0, wasFull = false;
  const light = on => { $("dark").style.opacity = on ? 0 : .84; }, prompt = (big, small = "") => { $("showBig").textContent = big; $("showSmall").textContent = small; };
  function open(atOnce = false) {
    if (stage !== "off") return; stage = "start"; turn++; $("skip").hidden = $("shade").hidden = true; document.body.classList.add("show"); $("show").hidden = false; $("caption").textContent = $("fact").textContent = ""; $("showText").hidden = false; $("pickVoice").hidden = !voices().length && !window.speechSynthesis; $("ready").hidden = false; light(false);
    prompt("SkyLark", "Press Get ready before your audience arrives. It turns on the camera and the sound."); satellites(false, false); globe.select(null); globe.highlight(null); globe.mark(null); globe.options({ planes: false, airports: false }); globe.fly({ lat: 18, lon: 78, km: 11000 }); globe.layout();
    satellites.prepare().catch(() => {});   // fetched now, so that the tour does not have to wait
    if (atOnce) { stage = "wait"; $("ready").hidden = $("pickVoice").hidden = true; prompt("SkyLark"); try { sound = createSound(); } catch {} voicesReady().then(begin); return; }
    $("ready").focus();
  }
  function ready() {
    if (stage !== "start") return; stage = "wait"; $("ready").hidden = $("pickVoice").hidden = true; hush(); try { sound = createSound(); } catch {} prompt("Wave to begin", "Getting the camera ready…"); try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } catch {}
    document.documentElement.requestFullscreen?.().then(() => wasFull = true).catch(() => {});
    const wave = waveFinder(begin); hand = createHand({ canvas: document.createElement("canvas"), turn() {}, zoom() {}, watch: x => { if (stage === "wait") wave(x); }, status: t => { if (stage === "wait") $("showSmall").textContent = /^(Allow|Getting)/.test(t) ? t : /^Show/.test(t) ? "" : "Hello. Wave at me."; }, stopped: why => { if (stage === "wait" && why) prompt("Ready", why + " Press the space bar to begin."); } }); hand.start();
    if (!still) { const go = () => { if (stage !== "wait") return; globe.drag(-.0005, 0); drift = requestAnimationFrame(go); }; setTimeout(go, 2800); }
  }
  // One line of the tour: spoken, with the main fact large on the screen, for a noisy room too
  const line = (big, text, least = 2200) => { $("fact").textContent = ""; if (typeof big === "number") climb(big); else $("fact").textContent = big; $("caption").textContent = text; for (const n of ["fact", "caption"]) { $(n).classList.remove("pop"); void $(n).offsetWidth; $(n).classList.add("pop"); } let quick = false; const t0 = performance.now(), said = r => () => { quick = performance.now() - t0 < 400; r(); }; return Promise.all([new Promise(r => say(typeof big === "number" ? `${count(big)} ${text}` : big === "SkyLark" ? text : `${big}! ${text}`, said(r), { rate: 1.18, pitch: 1.08 })), sleep(Math.max(least, window.speechSynthesis ? 0 : text.length * 60))]).then(() => sleep(quick ? text.length * 45 : 180)); };   // without a voice, the words stay long enough to be read
  function climb(n) { const t0 = performance.now(), mine = turn, go = t => { if (mine !== turn) return; const k = still ? 1 : Math.min(1, (t - t0) / 1300); $("fact").textContent = count(Math.round(n * (1 - (1 - k) ** 3))); if (k < 1) requestAnimationFrame(go); }; requestAnimationFrame(go); }
  const travel = async (view, wait = 900) => { sound?.whoosh(); globe.fly({ ...view, time: 2.7 }); await sleep(still ? 0 : wait); };
  async function begin() {
    if (stage !== "wait") return; stage = "tour"; const mine = ++turn, on = () => mine === turn; cancelAnimationFrame(drift); hand?.stop(); hand = null;
    $("showText").hidden = true; $("skip").hidden = $("shade").hidden = false; sound?.rise(); light(true); globe.fly({ lat: 22, lon: 78, km: 8000, time: 4 });
    try { for (const step of [welcome, landing, highest, night, station]) { await step(on); if (!on()) return; } } catch (e) { console.warn(e); }
    if (!on()) return; satellites(false, false); globe.options({ planes: true }); await travel({ lat: 21, lon: 78, km: 5200 }, 300); if (!on()) return; await line("SkyLark", "Your turn. Ask it anything.", 2000); if (on()) finish();
  }
  async function welcome(on) {
    setTimeout(() => { if (on()) globe.options({ planes: true }); }, still ? 0 : 900); await line("SkyLark", "Hello! Welcome to SkyLark.", 1700); if (!on()) return;
    await line(traffic.flights.length, traffic.mode === "live" ? "planes. All real, and all flying right now." : traffic.mode === "saved" ? "real planes, recorded earlier." : "simulated planes, because live data is not available.", 2600);
  }
  async function landing(on) {
    let best = null; for (const code of ["BOM", "DEL", "BLR", "DXB", "LHR", "SIN", "FRA", "JFK"]) { const a = findAirport(code), l = a ? arriving(a) : []; if (l.length && (!best || l.length > best.l.length)) best = { a, l }; if (code === "BOM" && l.length) break; } if (!best) return;
    const { a, l } = best, f = l[0]; globe.highlight(l.map(x => x.id)); globe.mark({ lat: a.lat, lon: a.lon, label: a.iata }); await travel({ lat: a.lat, lon: a.lon, km: 520 }); if (!on()) return;
    await line(a.city || a.name, `${l.length === 1 ? "One plane" : count(l.length) + " planes"} likely coming in. Next up: ${name(f)}, in about ${mins(f.eta)}.`, 3200); globe.highlight(null); globe.mark(null);
  }
  const name = f => airline(f) && /^\d{1,4}$/.test(f.cs.slice(3)) ? `${airline(f)} ${f.cs.slice(3)}` : f.cs;
  async function highest(on) {
    const f = traffic.flights.filter(x => x.alt > 9000 && x.alt < 15600).reduce((b, x) => !b || x.alt > b.alt ? x : b, null); if (!f) return; const n = now(f);
    globe.select(f.id); await travel({ lat: n.lat, lon: n.lon, km: 900 }); if (!on()) return;
    await line(`${(f.alt / 1000).toFixed(1)} km up`, `The highest plane on the map: ${name(f)}. That is way above Mount Everest!`, 3000); globe.select(null);
  }
  async function night(on) {
    const d = new Date(), noon = 180 - (d.getUTCHours() + d.getUTCMinutes() / 60) * 15, away = lon => Math.abs((lon - noon + 540) % 360 - 180);
    const [lat, lon] = [[47, 9], [38, -84], [24, 79], [33, 115], [-21, -47]].reduce((b, p) => away(p[1]) > away(b[1]) ? p : b);
    globe.options({ planes: false }); await travel({ lat, lon, km: 4600 }); if (!on()) return; await line("Night", "It is dark down here. Every light is an airport.", 2600);
  }
  async function station(on) {
    if (!await satellites(true, false) || !on()) return; const s = [...space().all.values()].find(x => x.name === "International Space Station"), f = s && space().facts(s); if (!f) return;
    pickOrb(s, false); await travel({ lat: f.lat, lon: f.lon, km: 7500 }); if (!on()) return;
    await line(`${count(Math.round(f.speed / 100) * 100)} km/h`, `And there goes the Space Station! Once around the Earth every ${Math.round(s.minutes)} minutes.`, 3400);
  }
  function finish() {
    if (stage === "off") return; const tour = stage === "tour"; stage = "off"; turn++; cancelAnimationFrame(drift); hand?.stop(); hand = null; if (!tour || $("caption").textContent.indexOf("Your turn") < 0) hush();
    sound?.end(); sound = null; $("show").hidden = true; document.body.classList.remove("show"); satellites(false, false); globe.select(null); globe.highlight(null); globe.mark(null); done(); globe.fly({ lat: 21, lon: 78, km: 5200 }); globe.layout(); $("q").focus();
  }
  addEventListener("keydown", e => {
    if (stage === "off") return; if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); finish(); return; }
    if (e.key === " " || e.key === "Enter") { if (e.target.id === "skip" || e.target.id === "pickVoice") return; e.preventDefault(); e.stopImmediatePropagation(); if (stage === "start") ready(); else if (stage === "wait") begin(); return; } if (e.key.toLowerCase() === "v") e.stopImmediatePropagation();
  }, true);
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && wasFull) { wasFull = false; finish(); } });
  $("ready").onclick = ready;
  $("pickVoice").onclick = () => { const l = voices(); if (!l.length) { $("showSmall").textContent = "This browser has only one voice."; return; } const i = l.indexOf(l.find(v => v.name === chosenVoice()?.name)), v = l[(i + 1) % l.length]; try { localStorage.setItem("voice", v.name); } catch {} $("showSmall").textContent = `${v.name.replace(/^(Microsoft|Google) /, "")} (${(i + 1) % l.length + 1} of ${l.length})`; say("Hello! Welcome to SkyLark.", () => {}, { rate: 1.18, pitch: 1.08 }); }; $("skip").onclick = finish;
  return { open, finish };
}
