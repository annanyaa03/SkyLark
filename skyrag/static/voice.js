// Voice mode: listen, answer aloud, then listen again until the visitor says "stop" or presses the button.
import { Recognition } from "./data.js";
const synth = window.speechSynthesis, still = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Make an answer sound natural: flight codes one letter at a time, units as words
const spoken = t => t.replace(/\s*\[\d+\]/g, "").replace(/\b([A-Z]{3})(\d{1,4})([A-Z]?)\b/g, (m, a, b, c) => [...a, ...b, ...c].join(" ")).replace(/km\/h/g, "kilometres an hour").replace(/\bkm\b/g, "kilometres").replace(/\bft\b/g, "feet").replace(/\bmin\b/g, "minutes");
// The best voice this computer has. The visitor's own choice, made on the show's first screen, comes first.
const LIKED = [/natural.*(india|en-in)/i, /neerja|prabhat/i, /google uk english female/i, /google us english/i, /natural/i, /google uk english male/i, /heera|zira|aria|jenny/i];
export function voices() { const l = (synth?.getVoices() || []).filter(v => /^en/i.test(v.lang)), score = v => { const i = LIKED.findIndex(r => r.test(v.name + " " + v.lang)); return i < 0 ? 50 : i; }; return l.sort((a, b) => score(a) - score(b)); }
export function chosenVoice() { let name = ""; try { name = localStorage.getItem("voice"); } catch {} const l = voices(); return l.find(v => v.name === name) || l[0] || null; }
synth?.getVoices();   // Chrome loads its list only after the first request
// The list of voices can arrive a moment after the page. Waits for it, but not for long.
export const voicesReady = () => new Promise(r => { if (!synth || voices().length) { r(); return; } synth.addEventListener?.("voiceschanged", r, { once: true }); setTimeout(r, 700); });
export function say(text, done = () => {}, { rate = 1.12, pitch = 1.04 } = {}) {
  if (!synth || !text) { done(); return; }
  synth.cancel(); let over = false; const end = () => { if (!over) { over = true; clearTimeout(limit); done(); } };
  const u = new SpeechSynthesisUtterance(spoken(text)), v = chosenVoice(); u.voice = v; if (v) u.lang = v.lang; u.rate = rate; u.pitch = pitch; u.onend = u.onerror = end;
  const limit = setTimeout(end, 5000 + text.length * 95); synth.speak(u);   // in case the browser never reports the end
}
export const hush = () => synth?.cancel();

export function createVoice({ button, canvas, status, heard = () => {}, run, once = false }) {
  let mode = "off", ear = null, quiet = 0, level = 0, live = 0; const g = canvas.getContext("2d");
  const set = (m, text) => { mode = m; status.textContent = text; button.setAttribute("aria-pressed", m !== "off"); button.querySelector("span").textContent = m === "off" ? "Speak" : "Stop"; canvas.hidden = m === "off"; if (m !== "off" && !live) live = requestAnimationFrame(wave); };
  const off = (text = "") => { const e = ear; ear = null; hush(); try { e?.abort(); } catch {} set("off", text); };
  function listen() {
    let words = "", problem = ""; const mine = ear = new Recognition(); mine.lang = "en-IN"; mine.interimResults = true;
    mine.onresult = e => { words = [...e.results].map(r => r[0].transcript).join("").trim(); heard(words); };
    mine.onerror = e => problem = e.error;
    mine.onend = async () => {
      if (ear !== mine) return; ear = null;
      if (problem && problem !== "no-speech") return off({ "not-allowed": "The microphone is blocked. Allow it in the address bar, or type your question.", "service-not-allowed": "Speech is not available here. Open the site in Chrome, or type.", network: "Speech needs the internet. Type your question instead.", "audio-capture": "No microphone was found. Type your question instead." }[problem] || "Speech did not work. Type your question instead.");
      if (!words) return ++quiet > 1 ? off("Nothing was heard, so listening has stopped.") : listen();
      quiet = 0; if (/^(please )?(stop|stop listening|goodbye|bye|that's all|thank you)\.?$/i.test(words)) return off("Stopped listening.");
      set("thinking", "Checking…"); let answer; try { answer = await run(words); } catch (e) { answer = e.message; }
      if (mode !== "thinking") return; if (once) return set("off", "");
      set("speaking", "Answering. Press Stop to interrupt."); say(answer, () => { if (mode === "speaking") listen(); });
    };
    try { mine.start(); set("listening", "Listening. Say “stop” when you have finished."); } catch { off("Speech did not start. Type your question instead."); }
  }
  function wave(now) {
    if (mode === "off") { live = 0; level = 0; return; } const d = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight; if (canvas.width !== Math.round(w * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); level += ({ listening: .5, thinking: .1, speaking: .95 }[mode] - level) * .08; const t = still ? 0 : now / 1000; g.lineWidth = 2;
    [["#7fd3ec", 1, 0], ["#ff7cc4", .6, 1.7]].forEach(([c, k, p]) => { g.strokeStyle = c; g.globalAlpha = mode === "speaking" ? k : k === 1 ? 1 : .25; g.beginPath(); for (let x = 0; x <= w; x += 2) { const y = h / 2 + Math.sin(x / 17 + t * 5 + p) * Math.sin(x / 41 - t * 2.3 + p) * level * h * .44 * Math.sin(Math.PI * x / w); x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }); g.globalAlpha = 1; live = requestAnimationFrame(wave);
  }
  canvas.hidden = true;
  if (!Recognition) { button.onclick = () => status.textContent = "This browser cannot listen. Open the site in Chrome, or type your question."; return { off() {}, get on() { return false; } }; }
  button.onclick = () => { if (mode !== "off") return off("Stopped listening."); quiet = 0; hush(); listen(); };
  return { off, get on() { return mode !== "off"; } };
}
