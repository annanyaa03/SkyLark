// Hand control. Open hand: turn the globe, and move it closer to or farther from the camera to zoom.
// Thumb and first finger with the others folded: apart zooms in, together zooms out. Closed hand: pause.
const d2 = (a, b, aspect = 1) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);

// Distance/depth zoom and One-Euro smoothing config.
export const ZOOM_CONFIG = {
  zoomMode: "velocity",     // "velocity": stops when hand stops | "throttle": holds zoom relative to neutral anchor
  deadzone: 0.008,          // symmetric log-scale delta deadzone per frame (smoothly subtracted on onset)
  baseGain: 2.2,            // gentle zoom multiplier for slow/subtle hand movements
  boostGain: 4.5,           // extra multiplier added as movement speed approaches refSpeed
  intensityExp: 1.6,        // non-linear speed curve (>1 keeps slow moves fine, brisk moves punchy)
  refSpeed: 0.85,           // log-scale units/sec where speed reaches full boost
  maxDeltaPerFrame: 0.14,   // hard cap on |delta| per frame so glitches never spike zoom
  throttleGain: 2.4,        // zoom rate multiplier when zoomMode === "throttle"
  throttleDeadzone: 0.06,   // neutral log-scale zone around captured anchor in "throttle" mode
  tiltRatioThreshold: 0.12, // frame-to-frame |Δlog(width/len)| where palm-tilt dampening begins
  tiltMaxRatio: 0.35,       // ratio shift above which depth delta is fully dampened
  minCutoff: 1.2,           // One-Euro filter min cutoff (Hz): lower = steadier still hand
  beta: 2.5,                // One-Euro filter speed coeff: higher = snappier fast pushes
  dCutoff: 1.0,             // One-Euro filter derivative cutoff (Hz)
  missReset: 3,             // dropped frames before resetting filter & depth anchor
};

class OneEuroFilter {
  constructor(minCutoff, beta, dCutoff) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xPrev = null;
    this.dxPrev = 0;
  }
  reset() { this.xPrev = null; this.dxPrev = 0; }
  alpha(cutoff, dt) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }
  filter(x, dt) {
    if (this.xPrev === null) { this.xPrev = x; this.dxPrev = 0; return x; }
    const aD = this.alpha(this.dCutoff, dt);
    const dx = (x - this.xPrev) / dt;
    const dxHat = this.dxPrev + aD * (dx - this.dxPrev);
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = this.alpha(cutoff, dt);
    const xHat = this.xPrev + a * (x - this.xPrev);
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    return xHat;
  }
}

export function pose(p, aspect = 4 / 3) {   // MediaPipe 21 landmarks (0=wrist, 5=index MCP, 9=middle MCP, 17=pinky MCP)
  const len = d2(p[0], p[9], aspect);
  const width = d2(p[5], p[17], aspect);
  const d05 = d2(p[0], p[5], aspect);
  const d017 = d2(p[0], p[17], aspect);
  // Rigid, tilt-resistant palm scale using palm body only (no fingers, no noisy monocular z).
  const palmScale = (len + width + d05 + d017) / 4;
  const logScale = Math.log(Math.max(palmScale, 1e-4));
  const aspectRatio = width / Math.max(len, 1e-4);
  const size = len || 1e-6;
  const shut = [[12, 10], [16, 14], [20, 18]].filter(([tip, joint]) => d2(p[tip], p[0], aspect) < d2(p[joint], p[0], aspect) * 1.03).length;
  const finger = d2(p[8], p[5], aspect) / size > .5;
  const closed = shut >= 2 && !finger, two = shut >= 2 && finger, apart = d2(p[4], p[8], aspect) / size;
  return { len, width, palmScale, logScale, aspectRatio, shut, finger, closed, two, apart };
}

const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];
export function createHand({ canvas, status, turn, zoom, stopped, watch = null }) {
  const g = canvas.getContext("2d"), video = document.createElement("video"); video.muted = true; video.playsInline = true;
  const scaleFilter = new OneEuroFilter(ZOOM_CONFIG.minCutoff, ZOOM_CONFIG.beta, ZOOM_CONFIG.dCutoff);
  let worker = null, stream = null, on = false, busy = false, gap = 66, due = 0, last = null, mood = "", zoomState = "", held = 0, smooth = null, prevLogScale = null, anchorLogScale = null, prevRatio = null, lastTime = null, missed = 0, frames = 0, since = 0, slow = 0, frameAspect = 4 / 3;
  function reset() { last = smooth = prevLogScale = anchorLogScale = prevRatio = lastTime = null; scaleFilter.reset(); mood = zoomState = ""; held = 0; missed = 0; }
  function stop(why = "") { const was = on || stream; on = false; worker?.terminate(); worker = null; stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; busy = false; reset(); if (was || why) stopped(why); }
  function read(p, nowMs) {
    missed = 0;
    const dt = lastTime == null ? 1 / 20 : Math.max(0.008, Math.min(0.15, (nowMs - lastTime) / 1000));
    lastTime = nowMs;
    const { logScale, aspectRatio, closed, two, apart } = pose(p, frameAspect);
    const filteredLogScale = scaleFilter.filter(logScale, dt);

    // Dampen depth deltas when palm is sharply rotating sideways (width/len ratio shift) instead of moving in depth.
    let tiltFactor = 1;
    if (prevRatio != null) {
      const ratioShift = Math.abs(Math.log(Math.max(aspectRatio, 1e-4) / Math.max(prevRatio, 1e-4)));
      if (ratioShift > ZOOM_CONFIG.tiltRatioThreshold) {
        const span = Math.max(ZOOM_CONFIG.tiltMaxRatio - ZOOM_CONFIG.tiltRatioThreshold, 1e-4);
        tiltFactor = Math.max(0, 1 - (ratioShift - ZOOM_CONFIG.tiltRatioThreshold) / span);
      }
    }
    prevRatio = aspectRatio;

    const now = closed ? "closed" : two ? "two" : "open";
    held = now === mood ? held + 1 : 0; if (now !== mood) { mood = now; last = null; anchorLogScale = null; }

    if (closed) {
      zoomState = "";
      prevLogScale = filteredLogScale;
    } else if (two) {   // the wider or narrower the gap, the faster; in between, nothing moves
      const rate = apart > .72 ? Math.min(1, (apart - .72) * 2.5 + .35) : apart < .42 ? -Math.min(1, (.42 - apart) * 3 + .35) : 0;
      if (rate && held > 1) zoom(Math.exp(-rate * .85 * dt));
      zoomState = rate > 0 ? "zoom-in" : rate < 0 ? "zoom-out" : "";
      prevLogScale = filteredLogScale;
    } else if (ZOOM_CONFIG.zoomMode === "throttle") {
      if (anchorLogScale == null) anchorLogScale = filteredLogScale;
      const offset = (filteredLogScale - anchorLogScale) * tiltFactor;
      const absOff = Math.abs(offset);
      if (absOff > ZOOM_CONFIG.throttleDeadzone) {
        const mag = Math.min(absOff - ZOOM_CONFIG.throttleDeadzone, 0.8);
        zoom(Math.exp(-Math.sign(offset) * mag * ZOOM_CONFIG.throttleGain * dt));
        zoomState = offset > 0 ? "zoom-in" : "zoom-out";
      } else {
        zoomState = "";
      }
      prevLogScale = filteredLogScale;
    } else {
      if (prevLogScale != null) {
        const rawDelta = (filteredLogScale - prevLogScale) * tiltFactor;
        const absRaw = Math.abs(rawDelta);
        if (absRaw > ZOOM_CONFIG.deadzone) {
          const clamped = Math.min(absRaw - ZOOM_CONFIG.deadzone, ZOOM_CONFIG.maxDeltaPerFrame);
          const delta = Math.sign(rawDelta) * clamped;
          const speed = Math.abs(delta) / dt;
          const normSpeed = Math.min(speed / ZOOM_CONFIG.refSpeed, 1);
          const gain = ZOOM_CONFIG.baseGain + ZOOM_CONFIG.boostGain * Math.pow(normSpeed, ZOOM_CONFIG.intensityExp);
          zoom(Math.exp(-Math.sign(delta) * Math.abs(delta) * gain));
          zoomState = delta > 0 ? "zoom-in" : "zoom-out";
        } else {
          zoomState = "";
        }
      }
      prevLogScale = filteredLogScale;
    }

    const c = { x: 1 - (p[0].x + p[5].x + p[17].x) / 3, y: (p[0].y + p[5].y + p[17].y) / 3 };
    smooth = smooth ? { x: smooth.x + (c.x - smooth.x) * .5, y: smooth.y + (c.y - smooth.y) * .5 } : c;
    watch?.(c.x);
    status(
      now === "closed" ? "Closed hand: paused" :
      now === "two" ? (zoomState === "zoom-in" ? "Fingers apart: zooming in" : zoomState === "zoom-out" ? "Fingers together: zooming out" : "Move two fingers apart or together to zoom") :
      zoomState === "zoom-in" ? "Hand closer: zooming in" :
      zoomState === "zoom-out" ? "Hand farther: zooming out" :
      "Open: turn · Closer/farther: zoom"
    );
    if (last && held > 1) { const x = smooth.x - last.x, y = smooth.y - last.y; if (Math.hypot(x, y) > .003 && Math.hypot(x, y) < .25) { if (now === "open") turn(x, y); } }
    last = { ...smooth };
  }
  function show(p) {
    const w = canvas.width, h = canvas.height; g.save(); g.translate(w, 0); g.scale(-1, 1); g.globalAlpha = .55; g.drawImage(video, 0, 0, w, h); g.globalAlpha = 1;
    if (p) {
      g.strokeStyle = mood === "closed" ? "#9db1ba" : zoomState ? "#ff7cc4" : "#7fd3ec";
      g.lineWidth = 3; g.lineJoin = "round";
      for (const b of BONES) { g.beginPath(); b.forEach((i, n) => g[n ? "lineTo" : "moveTo"](p[i].x * w, p[i].y * h)); g.stroke(); }
    }
    g.restore();
  }
  function loop(t) {
    if (!on) return; requestAnimationFrame(loop);
    frames++; if (!since) since = t; if (t - since > 2500) {   // if the page is slow, look for the hand less often, and give up if that does not help
      const each = (t - since) / frames; frames = 0; since = t; if (document.hidden) slow = 0; else if (each > 55) { slow++; gap = Math.min(160, gap * 1.6); if (slow > 3) return stop("Hand control was switched off because this computer was getting slow."); } else slow = 0;
    }
    if (busy || t < due || video.readyState < 2) return; busy = true; due = t + gap;
    frameAspect = 320 / 240;
    createImageBitmap(video, { resizeWidth: 320, resizeHeight: 240 }).then(picture => worker ? worker.postMessage({ picture, time: performance.now() }, [picture]) : picture.close()).catch(() => busy = false);
  }
  async function start() {
    if (stream) return; if (!navigator.mediaDevices?.getUserMedia) return stopped("This browser cannot use the camera here. Try Chrome.");
    status("Allow the camera…");
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: "user" }, audio: false }); } catch (e) { stream = null; return stopped(e.name === "NotFoundError" ? "No camera was found." : e.name === "NotReadableError" ? "The camera is being used by another app." : "The camera was not allowed. Allow it from the icon beside the address."); }
    video.srcObject = stream; await video.play().catch(() => {}); show(null); status("Getting ready. The first time takes a little longer…");
    worker = new Worker("hand-worker.js"); worker.onerror = () => stop("Hand control could not start. Check your internet connection.");
    worker.onmessage = ({ data }) => {
      if (data.error) { console.warn(data.error); return stop("Hand control could not start. Check your internet connection."); }
      if (data.ready) { on = true; status("Show your open hand to the camera"); requestAnimationFrame(loop); return; }
      busy = false; if (!on) return; if (data.took > gap * .8) gap = Math.min(160, data.took * 1.4); else if (data.took < gap * .5 && gap > 50) gap = Math.max(50, gap * .9);
      if (data.points) read(data.points, performance.now());
      else if (++missed >= ZOOM_CONFIG.missReset) { reset(); status("Show your open hand to the camera"); }
      show(data.points);
    };
    worker.postMessage("start");
  }
  return { start, stop, get on() { return Boolean(stream); } };
}
