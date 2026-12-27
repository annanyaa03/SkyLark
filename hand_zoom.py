"""Phone-style zoom for the hand control of SkyLark. Put this file beside the skyrag folder and run:  py hand_zoom.py
It replaces only skyrag/static/hand.js and keeps the old one as hand.js in skyrag/old_version/before_hand_zoom.
"""
import shutil
import sys
from pathlib import Path

NEW = r'''// Hand control. Open hand: turn the globe. Thumb and first finger: apart zooms in, together zooms out, like on a phone. Closed hand: stop.
const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) || 0);
export function pose(p) {   // what the 21 points of a hand mean, and how far apart thumb and first finger are (about 1 = the length of the palm)
  const size = d(p[0], p[9]) || 1e-6, gap = d(p[4], p[8]) / size, shut = [[12, 10], [16, 14], [20, 18]].filter(([tip, joint]) => d(p[tip], p[0]) < d(p[joint], p[0]) * 1.03).length, finger = d(p[8], p[5]) / size > .5;
  if (shut >= 2) return finger ? { name: "zoom", gap } : { name: "closed", gap }; return gap < .28 ? { name: "zoom", gap } : { name: "open", gap };
}
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];
export function createHand({ canvas, status, turn, zoom, stopped }) {
  const g = canvas.getContext("2d"), video = document.createElement("video"); video.muted = true; video.playsInline = true;
  let worker = null, stream = null, on = false, busy = false, gap = 66, due = 0, last = null, mood = "", held = 0, smooth = null, seen = 0, frames = 0, since = 0, slow = 0;
  function stop(why = "") { const was = on || stream; on = false; worker?.terminate(); worker = null; stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; busy = false; last = smooth = null; if (was || why) stopped(why); }
  function read(p) {
    const { name: now, gap: apart } = pose(p), time = performance.now(); held = now === mood ? held + 1 : 0; if (now !== mood) { mood = now; last = null; }
    const c = { x: 1 - (p[0].x + p[5].x + p[17].x) / 3, y: (p[0].y + p[5].y + p[17].y) / 3 }; smooth = smooth ? { x: smooth.x + (c.x - smooth.x) * .5, y: smooth.y + (c.y - smooth.y) * .5 } : c;
    const speed = now !== "zoom" ? 0 : apart > .72 ? Math.min(1, (apart - .72) * 2.5 + .35) : apart < .42 ? -Math.min(1, (.42 - apart) * 3 + .35) : 0;   // in between, nothing moves
    status(now === "open" ? "Open hand: turning" : now === "closed" ? "Closed hand: stopped" : speed > 0 ? "Fingers apart: zooming in" : speed < 0 ? "Fingers together: zooming out" : "Move two fingers apart or together to zoom");
    if (speed && held > 1) zoom(Math.exp(-speed * .85 * Math.min(.3, (time - seen) / 1000))); seen = time;
    if (last && held > 1) { const x = smooth.x - last.x, y = smooth.y - last.y; if (Math.hypot(x, y) > .003 && Math.hypot(x, y) < .25) { if (now === "open") turn(x, y); } }
    last = { ...smooth };
  }
  function show(p) {
    const w = canvas.width, h = canvas.height; g.save(); g.translate(w, 0); g.scale(-1, 1); g.globalAlpha = .55; g.drawImage(video, 0, 0, w, h); g.globalAlpha = 1;
    if (p) { g.strokeStyle = mood === "closed" ? "#9db1ba" : mood === "zoom" ? "#ff7cc4" : "#7fd3ec"; g.lineWidth = 3; g.lineJoin = "round"; for (const b of BONES) { g.beginPath(); b.forEach((i, n) => g[n ? "lineTo" : "moveTo"](p[i].x * w, p[i].y * h)); g.stroke(); } if (mood === "zoom") { g.setLineDash([8, 6]); g.beginPath(); g.moveTo(p[4].x * w, p[4].y * h); g.lineTo(p[8].x * w, p[8].y * h); g.stroke(); g.setLineDash([]); } } g.restore();
  }
  function loop(t) {
    if (!on) return; requestAnimationFrame(loop);
    frames++; if (!since) since = t; if (t - since > 2500) {   // if the page is slow, look for the hand less often, and give up if that does not help
      const each = (t - since) / frames; frames = 0; since = t; if (document.hidden) slow = 0; else if (each > 55) { slow++; gap = Math.min(160, gap * 1.6); if (slow > 3) return stop("Hand control was switched off because this computer was getting slow."); } else slow = 0;
    }
    if (busy || t < due || video.readyState < 2) return; busy = true; due = t + gap;
    createImageBitmap(video, { resizeWidth: 320, resizeHeight: 240 }).then(picture => worker ? worker.postMessage({ picture, time: performance.now() }, [picture]) : picture.close()).catch(() => busy = false);
  }
  async function start() {
    if (stream) return; if (!navigator.mediaDevices?.getUserMedia) return stopped("This browser cannot use the camera here. Try Chrome.");
    status("Allow the camera…");
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: false }); } catch (e) { stream = null; return stopped(e.name === "NotFoundError" ? "No camera was found." : e.name === "NotReadableError" ? "The camera is being used by another app." : "The camera was not allowed. Allow it from the icon beside the address."); }
    video.srcObject = stream; await video.play().catch(() => {}); show(null); status("Getting ready. The first time takes a little longer…");
    worker = new Worker("hand-worker.js"); worker.onerror = () => stop("Hand control could not start. Check your internet connection.");
    worker.onmessage = ({ data }) => {
      if (data.error) { console.warn(data.error); return stop("Hand control could not start. Check your internet connection."); }
      if (data.ready) { on = true; status("Show your open hand to the camera"); requestAnimationFrame(loop); return; }
      busy = false; if (!on) return; if (data.took > gap * .8) gap = Math.min(160, data.took * 1.4); if (data.points) read(data.points); else { last = smooth = null; mood = ""; status("Show your open hand to the camera"); } show(data.points);
    };
    worker.postMessage("start");
  }
  return { start, stop, get on() { return Boolean(stream); } };
}
'''

here = Path(__file__).resolve().parent
file = next((p for p in (here / "skyrag/static/hand.js", here / "static/hand.js") if p.exists()), None)
if not file:
    sys.exit("Hand control is not installed yet. Run landing_update.py first.")
backup = file.parent.parent / "old_version" / "before_hand_zoom"
backup.mkdir(parents=True, exist_ok=True)
if not (backup / "hand.js").exists():
    shutil.copy2(file, backup / "hand.js")
file.write_bytes(NEW.encode("utf-8"))
print("Done. Press Ctrl+F5 in Chrome and try the hand control.")
