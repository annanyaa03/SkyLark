// The globe. Planes are moved by the graphics card, so thousands of them stay smooth.
import * as THREE from "./three.module.min.js";
import { airports, clock as time, now as nowAt, CODES } from "./data.js";
const R = 100, KM = R / 6371, D = Math.PI / 180, start = Date.now() / 1000;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const vec = (lat, lon, r = R) => new THREE.Vector3(Math.cos(lat * D) * Math.sin(lon * D) * r, Math.sin(lat * D) * r, Math.cos(lat * D) * Math.cos(lon * D) * r);
const INK = "#e9f1f3", BLUE = "#7fd3ec", COURSE = "#ff7cc4", PAPER = "#0c161d", SOFT = "#9db1ba";

function sun(date = new Date()) { // where the sun is overhead, good to about a degree
  const day = (date - Date.UTC(date.getUTCFullYear(), 0, 0)) / 864e5, b = 2 * Math.PI * (day - 81) / 365, eq = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  return vec(23.44 * Math.sin(b), -((date.getUTCHours() + date.getUTCMinutes() / 60 + eq / 60 - 12) * 15), 1);
}
function paint(world, size) { // land and water as one flat picture
  const c = document.createElement("canvas"); c.width = size; c.height = size / 2; const g = c.getContext("2d"), k = size / 360;
  g.fillStyle = "#12242f"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#223945"; g.beginPath();
  world.land.forEach(rings => rings.forEach(r => {
    let south = false, wide = false, shift = 0; for (let i = 0; i < r.length; i += 2) { if (r[i + 1] < -80) south = true; if (i && Math.abs(r[i] - r[i - 2]) > 180) wide = true; }
    if (south || !wide) { for (let i = 0; i < r.length; i += 2) g[i ? "lineTo" : "moveTo"]((r[i] + 180) * k, (90 - r[i + 1]) * k); g.closePath(); return; }
    // Land that crosses the edge of the map, such as eastern Russia, is drawn past the edge and again on the other side.
    const x = []; for (let i = 0; i < r.length; i += 2) { if (i && r[i] - r[i - 2] > 180) shift -= 360; else if (i && r[i] - r[i - 2] < -180) shift += 360; x.push(r[i] + shift); }
    for (const move of [-360, 0, 360]) { x.forEach((v, j) => g[j ? "lineTo" : "moveTo"]((v + move + 180) * k, (90 - r[j * 2 + 1]) * k)); g.closePath(); }
  }));
  g.fill("evenodd"); return c;
}
function lines(sets, color, r, step = 1) {
  if (step > 1) sets = sets.filter(s => s.length > 24 * step).map(s => { const o = []; for (let i = 0; i < s.length; i += 2 * step) o.push(s[i], s[i + 1]); o.push(s[s.length - 2], s[s.length - 1]); return o; });
  const p = new Float32Array(sets.reduce((n, s) => n + s.length * 3, 0)); let n = 0;
  const put = (lon, lat) => { const c = Math.cos(lat * D) * r; p[n++] = c * Math.sin(lon * D); p[n++] = Math.sin(lat * D) * r; p[n++] = c * Math.cos(lon * D); };
  sets.forEach(s => { for (let i = 0; i + 3 < s.length; i += 2) { if (Math.abs(s[i]) > 179.9 && Math.abs(s[i + 2]) > 179.9) continue; put(s[i], s[i + 1]); put(s[i + 2], s[i + 3]); } });
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p.subarray(0, n), 3)); return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true }));
}

export async function createGlobe(box, { onPick = () => {}, onAirport = () => {}, onSatellite = () => {}, spin = false, center = () => [.5, .5], lat = 20, lon = 78, km = 12000 } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(1.25, devicePixelRatio || 1)); renderer.domElement.className = "absolute inset-0 size-full"; renderer.domElement.style.touchAction = "none";
  const over = document.createElement("canvas"); over.className = "pointer-events-none absolute inset-0 size-full"; box.append(renderer.domElement, over);
  const g = over.getContext("2d"), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, .5, 2000);
  const world = await (await fetch("world.json")).json(), rest = () => new Promise(r => setTimeout(r));   // rest: let the page react between the heavy steps
  await rest();

  const texture = new THREE.CanvasTexture(paint(world, Math.min(3072, renderer.capabilities.maxTextureSize))); texture.anisotropy = 4; texture.generateMipmaps = true; await rest();
  const surface = new THREE.ShaderMaterial({
    uniforms: { map: { value: texture }, sun: { value: sun() }, night: { value: 1 }, eye: { value: new THREE.Vector3() }, photo: { value: null }, sat: { value: 0 }, close: { value: null }, area: { value: new THREE.Vector4(0, 0, 1, 1) }, near: { value: 0 } },
    vertexShader: "varying vec2 u; varying vec3 n, w; void main(){ u = uv; w = (modelMatrix * vec4(position, 1.)).xyz; n = normalize(w); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: "uniform sampler2D map, photo, close; uniform vec3 sun; uniform float night, sat, near; uniform vec4 area; uniform vec3 eye; varying vec2 u; varying vec3 n, w; void main(){ float d = smoothstep(-.12, .1, dot(normalize(n), sun)); vec3 c = texture2D(map, u).rgb; if (sat > 0.) { vec3 s = texture2D(photo, u).rgb; vec2 q = (u - area.xy) / area.zw, m = smoothstep(vec2(0.), vec2(.06), q) * smoothstep(vec2(0.), vec2(.06), 1. - q); s = mix(s, texture2D(close, q).rgb, near * m.x * m.y); c = mix(c, s * .86, sat); } vec3 v = normalize(eye - w); float rim = pow(1. - max(0., dot(normalize(n), v)), 3.2); gl_FragColor = vec4(mix(c * mix(vec3(1.), vec3(.50, .54, .62), night), c, d) + vec3(.16, .36, .44) * rim * .55, 1.); }",
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), surface); ball.rotation.y = -Math.PI / 2; scene.add(ball);
  const coast = lines(world.land.flat(), "#54727f", R * 1.0006); await rest(); const border = lines(world.borders, "#344f5c", R * 1.0006), coastFar = lines(world.land.flat(), "#54727f", R * 1.0006, 4), borderFar = lines(world.borders, "#344f5c", R * 1.0006, 4); scene.add(border, coast, coastFar, borderFar); await rest();
  const big = airports.filter(a => a.large).map(a => ({ a, v: vec(a.lat, a.lon) }));

  // City lights: every airport glows on the night side
  const glow = new THREE.BufferGeometry(); glow.setAttribute("position", new THREE.Float32BufferAttribute(airports.flatMap(a => vec(a.lat, a.lon, R * 1.0008).toArray()), 3)); glow.setAttribute("big", new THREE.Float32BufferAttribute(airports.map(a => a.large), 1));
  const lights = new THREE.Points(glow, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { sun: surface.uniforms.sun, night: surface.uniforms.night, scale: { value: 1 } },
    vertexShader: "attribute float big; uniform vec3 sun; uniform float night, scale; varying float k; void main(){ k = night * (1. - smoothstep(-.12, .02, dot(normalize(position), sun))) * (big > .5 ? 1. : .6); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = scale * (big > .5 ? 22. : 12.); if (k < .02) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; } }",
    fragmentShader: "varying float k; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(1., .80, .50, k * pow(max(0., 1. - d), 2.)); }" })); scene.add(lights);

  // One small plane drawing, repeated for every flight
  const outline = [[0, 11], [1.7, 6.5], [1.7, 2.6], [11, -4], [11, -6.2], [1.7, -3.2], [1.5, -8], [4.6, -10.4], [4.6, -11.8], [0, -10.6], [-4.6, -11.8], [-4.6, -10.4], [-1.5, -8], [-1.7, -3.2], [-11, -6.2], [-11, -4], [-1.7, 2.6], [-1.7, 6.5]];
  const shape = new THREE.ShapeGeometry(new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x / 11, y / 11))));
  const small = new THREE.ShapeGeometry(new THREE.Shape([[0, 11], [1.9, 2.4], [11, -5.2], [1.7, -3], [4.4, -11.4], [-4.4, -11.4], [-1.7, -3], [-11, -5.2], [-1.9, 2.4]].map(([x, y]) => new THREE.Vector2(x / 11, y / 11))));
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ahead: { value: 0 }, blend: { value: 1 }, now: { value: 0 }, px: { value: 1 }, size: { value: 8 }, h: { value: 1 } },
    vertexShader: `attribute vec4 a; attribute vec2 b; attribute vec3 from; uniform float now, px, size, ahead, blend; varying vec3 c;
      void main(){
        vec3 p = vec3(cos(a.x) * sin(a.y), sin(a.x), cos(a.x) * cos(a.y)), n = vec3(-sin(a.x) * sin(a.y), cos(a.x), -sin(a.x) * cos(a.y)), e = vec3(cos(a.y), 0., -sin(a.y));
        vec3 t = n * cos(a.z) + e * sin(a.z); float d = a.w * (clamp(now - b.x, 0., 900.) + ahead);
        vec3 q = p * cos(d) + t * sin(d); t = t * cos(d) - p * sin(d); q = normalize(mix(from, q, blend)); vec3 r = normalize(cross(t, q));
        vec3 w = q * ${(R * 1.0025).toFixed(3)}; float s = size * px * distance(cameraPosition, w) * (b.y == 1. ? 1.35 : b.y >= 2. ? 1.7 : b.y < 0. ? .75 : 1.);
        c = b.y == 1. || b.y == 2. ? vec3(1., .486, .769) : b.y == 3. ? vec3(1., .47, .40) : b.y < 0. ? vec3(.33, .45, .51) : vec3(.86, .94, .96);
        gl_Position = projectionMatrix * viewMatrix * vec4(w + (t * position.y + r * position.x) * s, 1.);
      }`,
    fragmentShader: "varying vec3 c; void main(){ gl_FragColor = vec4(c, 1.); }",
  });
  let planes = null, far = null, blend = 1, follow = false, flights = [], lit = null, chosen = null, unit = new Float32Array(0), route = null, path = [], hover = null, mark = null, opts = { night: true, airports: true, satellite: false, planes: true };

  let stirred = 0, grown = 1; const stir = () => stirred = performance.now();   // something changed, so draw at full speed for a moment
  function setFlights(list) {
    const old = new Map(flights.map(f => [f.id, f])), from = new Float32Array(list.length * 3);
    list.forEach((f, i) => { const n = nowAt(old.get(f.id) || f); from.set(vec(n.lat, n.lon, 1).toArray(), i * 3); }); blend = old.size && !still ? 0 : 1;
    unit = new Float32Array(list.length * 3); list.forEach((f, i) => { const c = Math.cos(f.lat * D); unit[i * 3] = c * Math.sin(f.lon * D); unit[i * 3 + 1] = Math.sin(f.lat * D); unit[i * 3 + 2] = c * Math.cos(f.lon * D); });
    flights = list; stir(); if (planes) { scene.remove(planes, far); planes.geometry.dispose(); far.geometry.dispose(); }
    const geo = new THREE.InstancedBufferGeometry(); geo.index = shape.index; geo.setAttribute("position", shape.attributes.position); geo.instanceCount = list.length;
    const a = new Float32Array(list.length * 4); list.forEach((f, i) => a.set([f.lat * D, f.lon * D, f.track * D, f.speed / 6371000], i * 4));
    geo.setAttribute("a", new THREE.InstancedBufferAttribute(a, 4)); geo.setAttribute("b", new THREE.InstancedBufferAttribute(new Float32Array(list.length * 2), 2));
    geo.setAttribute("from", new THREE.InstancedBufferAttribute(from, 3)); planes = new THREE.Mesh(geo, material); planes.frustumCulled = false; const tiny = new THREE.InstancedBufferGeometry(); tiny.index = small.index; tiny.setAttribute("position", small.attributes.position); tiny.instanceCount = list.length; for (const k of ["a", "b", "from"]) tiny.setAttribute(k, geo.attributes[k]); far = new THREE.Mesh(tiny, material); far.frustumCulled = false; scene.add(planes, far); colour();
  }
  function colour() {
    stir(); if (!planes) return; const b = planes.geometry.attributes.b;
    flights.forEach((f, i) => b.array.set([f.t - start, f.id === chosen ? 2 : lit?.has(f.id) ? (CODES[f.squawk] ? 3 : 1) : lit || chosen ? -1 : CODES[f.squawk] ? 3 : 0], i * 2)); b.needsUpdate = true;
  }

  /* Satellite view: a NASA picture of the whole Earth, and a sharper NASA picture of the part on screen when you are close */
  const U = surface.uniforms, blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true; U.photo.value = U.close.value = blank;
  const loader = new THREE.TextureLoader(); let photo = null, shown = null, asked = "", clear = 0;
  const smooth = t => { t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; };
  async function satellite(on) {
    opts.satellite = on; stir(); if (!on) return; photo ||= loader.loadAsync("earth.jpg");
    try { const t = await photo; t.anisotropy = 4; U.photo.value = t; stir(); } catch { photo = null; opts.satellite = false; throw new Error("The satellite picture could not be loaded."); }
  }
  const zoomed = setInterval(() => {
    if (!opts.satellite || hop || fingers.size || !seen || Math.abs(goal.km / view.km - 1) > .02) return; if (view.km > 4200) { clear = 0; return; }
    const tall = Math.min(38, view.km * Math.tan(16 * D) / 111 * 1.5 + .15), wide = tall * W / H / Math.max(.2, Math.cos(view.lat * D)), lon = ((view.lon + 180) % 360 + 360) % 360 - 180, lat = view.lat;
    if (shown && Math.abs(shown.lat - lat) < shown.tall * .22 && Math.abs(shown.lon - lon) < shown.wide * .22 && shown.tall / tall < 1.6 && tall / shown.tall < 1.15) { clear = 1; return; }
    const box = [Math.max(-180, lon - wide), Math.max(-90, lat - tall), Math.min(180, lon + wide), Math.min(90, lat + tall)], ratio = (box[2] - box[0]) / (box[3] - box[1]), h = Math.round(ratio > 1.6 ? 1600 / ratio : 1000), key = box.map(n => n.toFixed(2)).join(); if (key === asked) return; asked = key;
    loader.load(`https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=BlueMarble_ShadedRelief_Bathymetry&STYLES=&SRS=EPSG:4326&FORMAT=image/jpeg&WIDTH=${Math.round(h * ratio)}&HEIGHT=${h}&BBOX=${box.map(n => n.toFixed(4)).join()}`, t => {
      if (key !== asked) { t.dispose(); return; } if (U.close.value !== blank) U.close.value.dispose(); U.close.value = smooth(t); U.area.value.set((box[0] + 180) / 360, (box[1] + 90) / 180, (box[2] - box[0]) / 360, (box[3] - box[1]) / 180); shown = { lat, lon, tall, wide }; U.near.value = 0; clear = 1; stir();
    }, undefined, () => {});   // without the sharper picture, the picture of the whole Earth stays
  }, 600);

  /* Satellites: small drawings at their real height. Positions are worked out every two seconds and moved by the graphics card in between. */
  const SATELLITE_SCALE = 1.0; // tweak to resize satellites relative to planes
  const orbs = { list: [], at: null, t0: 0, p: null, v: null, mesh: null, chosen: null, orbit: [], up: false };
  const orbMult = s => s.id === orbs.chosen ? 1.55 : /Space Station$/.test(s.name) ? 1.35 : s.kind === "starlink" ? 1.0 : 1.1;
  const orbLook = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { dt: { value: 0 }, scale: { value: 1 }, base: { value: 16 } },
    vertexShader: "attribute vec3 v; attribute vec2 look; uniform float dt, scale, base; varying vec3 c; varying float b; void main(){ b = look.y; c = look.y == 2. ? vec3(1., .486, .769) : look.y == 1. ? vec3(1., .83, .47) : vec3(.60, .92, .66); gl_Position = projectionMatrix * modelViewMatrix * vec4(position + v * dt, 1.); gl_PointSize = look.x * base * scale; }",
    fragmentShader: "varying vec3 c; varying float b; void main(){ vec2 p = (gl_PointCoord - .5) * 2.; p = mat2(.82, .57, -.57, .82) * p; vec2 q = abs(p); bool body = q.x < .2 && q.y < .34, wing = q.x > .3 && q.x < .95 && q.y < .22; if (!body && !wing) discard; gl_FragColor = vec4(c, 1.); }" });
  function placeOrbs() { const t = Date.now(); orbs.t0 = t; orbs.list.forEach((s, i) => { const a = orbs.at(s, t), b = a && orbs.at(s, t + 1000); for (let k = 0; k < 3; k++) { orbs.p[i * 3 + k] = b ? a[k] : 0; orbs.v[i * 3 + k] = b ? b[k] - a[k] : 0; } }); const g = orbs.mesh.geometry.attributes; g.position.needsUpdate = g.v.needsUpdate = true; }
  function paintOrbs() { if (!orbs.mesh) return; const a = orbs.mesh.geometry.attributes.look; orbs.list.forEach((s, i) => { const big = /Space Station$/.test(s.name), on = s.id === orbs.chosen; a.array.set([orbMult(s), on ? 2 : big ? 1 : 0], i * 2); }); a.needsUpdate = true; }
  function setSatellites(list, where) {
    if (orbs.mesh) { scene.remove(orbs.mesh); orbs.mesh.geometry.dispose(); orbs.mesh = null; } orbs.list = list || []; orbs.at = where; if (!orbs.list.length) { orbs.chosen = null; orbs.orbit = []; stir(); aim({}); return; }
    const n = orbs.list.length, geo = new THREE.BufferGeometry(); orbs.p = new Float32Array(n * 3); orbs.v = new Float32Array(n * 3);
    geo.setAttribute("position", new THREE.BufferAttribute(orbs.p, 3)); geo.setAttribute("v", new THREE.BufferAttribute(orbs.v, 3)); geo.setAttribute("look", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    orbs.mesh = new THREE.Points(geo, orbLook); orbs.mesh.frustumCulled = false; scene.add(orbs.mesh); placeOrbs(); paintOrbs(); stir();
  }
  const ov = new THREE.Vector3(), od = new THREE.Vector3();
  function above(x, y, z) {   // where a point high above the ground is on the screen, or null if the Earth is in front of it
    ov.set(x, y, z); od.copy(ov).sub(camera.position); const far = od.length(); od.divideScalar(far); const b = camera.position.dot(od), c = camera.position.lengthSq() - R * R, k = b * b - c; if (k > 0 && -b > 0 && -b - Math.sqrt(k) < far) return null;
    ov.project(camera); return ov.z > 1 || ov.z < -1 ? null : [(ov.x + 1) / 2 * W, (1 - ov.y) / 2 * H];
  }
  const orbSpot = i => { const t = (Date.now() - orbs.t0) / 1000; return above(orbs.p[i * 3] + orbs.v[i * 3] * t, orbs.p[i * 3 + 1] + orbs.v[i * 3 + 1] * t, orbs.p[i * 3 + 2] + orbs.v[i * 3 + 2] * t); };

  /* Camera */
  const ZOOM_SPEED = 1.15, ZOOM_DAMP = 9.0;
  const view = { lat, lon, km: still ? km : km * 1.35 }, goal = { lat, lon, km }; let hop = null, push = [0, 0], touched = false, zoomDir = 0, W = 1, H = 1;
  const aim = o => { goal.lat = Math.max(-85, Math.min(85, o.lat ?? goal.lat)); goal.km = Math.max(120, Math.min(orbs.list.length ? 60000 : 16000, o.km ?? goal.km)); if (o.lon !== undefined) goal.lon = view.lon + ((o.lon - view.lon) % 360 + 540) % 360 - 180; };
  const size = () => {
    W = box.clientWidth || 1; H = box.clientHeight || 1; renderer.setSize(W, H, false); const d = Math.min(1.5, devicePixelRatio || 1); over.width = W * d; over.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
    camera.aspect = W / H; const [x, y] = center(W, H); camera.setViewOffset(W, H, (.5 - x) * W, (.5 - y) * H, W, H); camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(size); ro.observe(box); size();

  const p3 = new THREE.Vector3();
  function screen(v) { if (v.dot(camera.position) < R * R * .999) return null; p3.copy(v).project(camera); return [(p3.x + 1) / 2 * W, (1 - p3.y) / 2 * H]; }
  const spot = f => { const n = nowAt(f); return screen(vec(n.lat, n.lon, R * 1.0025)); };
  function nearest(x, y, reach = 16) {
    const orbBase = orbLook.uniforms.base.value;
    for (let i = 0, d = Infinity, hit = null; i <= orbs.list.length; i++) { if (i === orbs.list.length) { if (hit) return { satellite: hit }; break; } const s = orbSpot(i); if (!s) continue; const hitReach = Math.max(reach + 2, orbMult(orbs.list[i]) * orbBase * .5 + 4), k = Math.hypot(s[0] - x, s[1] - y); if (k < hitReach && k < d) { d = k; hit = orbs.list[i]; } }
    // The point of the globe under the pointer. Planes far from it are skipped without working out their position.
    const o = camera.position, dir = p3.set(x / W * 2 - 1, 1 - y / H * 2, .5).unproject(camera).sub(o).normalize().clone(), b = o.dot(dir), root = b * b - o.lengthSq() + R * R, at = dir.multiplyScalar(-b - Math.sqrt(Math.max(0, root))).add(o).normalize();
    const far = Math.cos(Math.min(3, (300 + time.ahead * 16 + view.km * .14) / 6371));
    let best = null, d = reach; for (let i = 0; opts.planes && i < flights.length; i++) { if (at.x * unit[i * 3] + at.y * unit[i * 3 + 1] + at.z * unit[i * 3 + 2] < far) continue; const f = flights[i], s = spot(f); if (!s) continue; const k = Math.hypot(s[0] - x, s[1] - y) - (lit?.has(f.id) ? 4 : 0); if (k < d) { d = k; best = f; } } if (best) return { flight: best };
    if (opts.airports && view.km < 7000) for (const { a, v } of big) { const s = screen(v); if (s && Math.hypot(s[0] - x, s[1] - y) < 12) return { airport: a }; } return null;
  }

  /* Mouse, touch and keyboard */
  const fingers = new Map(); let moved = 0, gap = 0, pointer = null, pushed = 0;
  const el = renderer.domElement; el.tabIndex = 0; el.setAttribute("role", "application"); el.setAttribute("aria-label", "Globe with planes. Arrow keys turn it, plus and minus zoom.");
  el.addEventListener("pointerdown", e => { el.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; gap = 0; touched = true; hop = null; push = [0, 0]; follow = false; });
  el.addEventListener("pointermove", e => {
    stir(); const r = el.getBoundingClientRect(); pointer = [e.clientX - r.left, e.clientY - r.top]; const last = fingers.get(e.pointerId); if (!last) return;
    const dx = e.clientX - last[0], dy = e.clientY - last[1]; fingers.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
    if (fingers.size === 2) { const [a, b] = [...fingers.values()], n = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) aim({ km: goal.km * gap / n }); gap = n; return; }
    const k = Math.min(.35, view.km / 6371 / H * 34); const x = dx * k / Math.max(.25, Math.cos(view.lat * D)); aim({ lat: goal.lat + dy * k }); goal.lon -= x; push = [dy * k * .6 + push[0] * .4, -x * .6 + push[1] * .4]; pushed = performance.now();
  });
  const up = e => { fingers.delete(e.pointerId); gap = 0; if (performance.now() - pushed > 60 || still) push = [0, 0]; };
  el.addEventListener("pointerup", e => { up(e); if (moved < 6) { const r = el.getBoundingClientRect(), hit = nearest(e.clientX - r.left, e.clientY - r.top, e.pointerType === "touch" ? 26 : 16); if (hit?.satellite) onSatellite(hit.satellite); else if (hit?.airport) onAirport(hit.airport); else onPick(hit?.flight || null); } });
  el.addEventListener("pointercancel", up); el.addEventListener("pointerleave", () => { pointer = null; hover = null; });
  el.addEventListener("wheel", e => { e.preventDefault(); touched = true; hop = null; aim({ km: goal.km * Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * .004) }); }, { passive: false });
  el.addEventListener("keydown", e => {
    const s = Math.min(12, view.km / 700), m = { ArrowUp: { lat: goal.lat + s }, ArrowDown: { lat: goal.lat - s }, "+": { km: goal.km / 1.3 }, "=": { km: goal.km / 1.3 }, "-": { km: goal.km * 1.3 } }[e.key];
    hop = null; if (m) aim(m); else if (e.key === "ArrowLeft") goal.lon -= s; else if (e.key === "ArrowRight") goal.lon += s; else return; touched = true; e.preventDefault();
  });

  /* Labels, routes and rings, drawn on top */
  function arc(a, b, color, dash, width = 2) {
    const A = vec(a.lat, a.lon, 1), B = vec(b.lat, b.lon, 1), w = Math.acos(Math.max(-1, Math.min(1, A.dot(B)))); if (w < 1e-5) return;
    g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash); g.beginPath(); let pen = false;
    for (let i = 0; i <= 90; i++) { const t = i / 90, v = A.clone().multiplyScalar(Math.sin((1 - t) * w) / Math.sin(w)).add(B.clone().multiplyScalar(Math.sin(t * w) / Math.sin(w))), s = screen(v.multiplyScalar(R * 1.001)); if (s) { g[pen ? "lineTo" : "moveTo"](...s); pen = true; } else pen = false; }
    g.stroke(); g.setLineDash([]);
  }
  function label(s, text, sub, color = INK, dy = 0) {
    g.font = "700 14px Barlow, sans-serif"; g.lineJoin = "round"; g.lineWidth = 5; g.strokeStyle = PAPER; const right = s[0] > W - 150; g.textAlign = right ? "right" : "left"; const x = s[0] + (right ? -16 : 16), y = s[1] + 4 + dy;
    g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y); if (sub) { g.font = "13px Barlow, sans-serif"; g.strokeText(sub, x, y + 17); g.fillStyle = "#9db1ba"; g.fillText(sub, x, y + 17); }
  }
  function town(a, big) {
    const s = screen(vec(a.lat, a.lon)); if (!s) return null; g.fillStyle = PAPER; g.strokeStyle = big ? COURSE : "#9db1ba"; g.lineWidth = big ? 2.2 : 1.4; g.beginPath(); g.arc(s[0], s[1], big ? 5 : 3.2, 0, 7); g.fill(); g.stroke(); return s;
  }
  let used = [];
  function draw(zooming = false) {
    g.clearRect(0, 0, W, H); used = [];
    if (opts.airports && view.km < 7000) {
      let n = 0; for (const { a, v } of big) {
        if (n > 90 || (chosen && route && (a.iata === route.from.iata || a.iata === route.to.iata))) continue; const s = screen(v); if (!s || s[0] < 0 || s[1] < 0 || s[0] > W || s[1] > H) continue;
        const room = view.km < 900 ? 34 : 56; if (used.some(u => Math.hypot(u[0] - s[0], u[1] - s[1]) < room)) continue; used.push(s); n++; town(a, false);
        if (!zooming && view.km < 4500) { g.font = "13px Barlow, sans-serif"; g.textAlign = "center"; g.lineWidth = 3.5; g.strokeStyle = PAPER; g.strokeText(a.iata, s[0], s[1] + 17); g.fillStyle = "#9db1ba"; g.fillText(a.iata, s[0], s[1] + 17); }
      }
    }
    const f = opts.planes && chosen && flights.find(x => x.id === chosen);
    if (f) {
      const n = nowAt(f); if (route) { arc(route.from, n, COURSE, [], 2.4); arc(n, route.to, COURSE, [6, 5], 1.8); [route.from, route.to].forEach(a => { const s = town(a, true); if (s) label(s, a.iata, view.km < 9000 ? a.city : ""); }); }
      if (path.length > 1 && (!route || view.km < 3400)) { g.strokeStyle = BLUE; g.lineWidth = 1.6; g.beginPath(); let pen = false; path.forEach(p => { const s = screen(vec(p.lat, p.lon, R * 1.001)); if (s) { g[pen ? "lineTo" : "moveTo"](...s); pen = true; } else pen = false; }); g.stroke(); }
      const s = spot(f); if (s) { g.strokeStyle = COURSE; g.lineWidth = 1.6; g.beginPath(); g.arc(s[0], s[1], 20, 0, 7); g.stroke(); label([s[0] + 6, s[1]], f.cs, "", COURSE); }
    }
    if (mark) { const s = screen(vec(mark.lat, mark.lon)); if (s) { g.strokeStyle = COURSE; g.lineWidth = 2; g.beginPath(); g.arc(s[0], s[1], 11, 0, 7); g.moveTo(s[0] - 17, s[1]); g.lineTo(s[0] - 6, s[1]); g.moveTo(s[0] + 6, s[1]); g.lineTo(s[0] + 17, s[1]); g.stroke(); if (mark.label) label([s[0] + 4, s[1]], mark.label, ""); } }
    if (opts.planes && lit && lit.size <= 25 && view.km < 5000) { const seen = []; for (const x of flights) { if (!lit.has(x.id) || x.id === chosen) continue; const s = spot(x); if (s && !seen.some(u => Math.abs(u[0] - s[0]) < 74 && Math.abs(u[1] - s[1]) < 17)) { seen.push(s); label(s, x.cs, ""); } } }
    if (orbs.orbit.length) { g.lineWidth = 1.6; g.strokeStyle = COURSE; let pen = false; g.beginPath(); for (const o of orbs.orbit) { const s = above(...o); if (s) { g[pen ? "lineTo" : "moveTo"](...s); pen = true; } else pen = false; } g.stroke(); }
    orbs.list.forEach((s, i) => { const on = s.id === orbs.chosen; if (!on && !/Space Station$/.test(s.name) && hover?.satellite !== s) return; const p = orbSpot(i); if (p) label(p, s.name, on || hover?.satellite !== s ? "" : "Select for details", on ? COURSE : INK); });
    if (hover?.flight && hover.flight.id !== chosen) { const s = spot(hover.flight); if (s) label(s, hover.flight.cs, "Select for details"); }
    if (hover?.airport) { const s = screen(vec(hover.airport.lat, hover.airport.lon)); if (s) { town(hover.airport, true); label(s, hover.airport.city || hover.airport.iata, hover.airport.name); } }
  }

  let last = 0, looked = 0, alive = true, ahead = 0, seen = true, slow = 0, count = 0;
  const eyes = new IntersectionObserver(e => seen = e[0].isIntersecting); eyes.observe(box);
  function frame(t) {
    if (!alive) return; if (!seen && !box.classList.contains("loading")) { last = t; requestAnimationFrame(frame); return; }   // scrolled out of view
    if (t - last < 14) { requestAnimationFrame(frame); return; }   // 60 drawings a second are enough, also on faster screens
    const moving = zoomDir !== 0 || (spin && !touched && !still) || Math.abs((opts.satellite ? 1 : 0) - U.sat.value) > .01 || Math.abs(clear - U.near.value) > .01 || fingers.size || push[0] || push[1] || hop || grown < 1 || blend < 1 || Math.abs(goal.lat - view.lat) + Math.abs(goal.lon - view.lon) > view.km * 2e-6 || Math.abs(goal.km / view.km - 1) > .001 || Math.abs(time.ahead * 60 - ahead) > 1 || t - stirred < 400;
    if (!moving && t - last < 80) { requestAnimationFrame(frame); return; }   // nothing is moving much: save the graphics card and the battery
    if (moving && t - last < 200) { slow += t - last; if (++count === 24) { const pr = renderer.getPixelRatio(); if (slow / count > 22 && pr > .8) { renderer.setPixelRatio(Math.max(.8, pr * .8)); size(); } slow = count = 0; } }   // a slow computer gets a slightly softer picture instead of a jerky one
    const dt = Math.min(.05, (t - last) / 1000); last = t; if (spin && !touched && !still) goal.lon += dt * 2.2;
    if (zoomDir) { touched = true; hop = null; aim({ km: goal.km * Math.exp(zoomDir * ZOOM_SPEED * dt) }); }
    if (!fingers.size && (push[0] || push[1])) { aim({ lat: goal.lat + push[0] }); goal.lon += push[1]; const slow = Math.exp(-dt * 3.4); push = push.map(v => Math.abs(v * slow) < 1e-4 ? 0 : v * slow); }
    if (follow && chosen) { const f = flights.find(x => x.id === chosen); if (f) { const n = nowAt(f); aim({ lat: n.lat, lon: n.lon }); } }
    if (grown < 1) grown = still ? 1 : Math.min(1, grown + dt / 1.4);
    if (blend < 1) blend = Math.min(1, blend + dt / 2.5); material.uniforms.blend.value = blend * blend * (3 - 2 * blend); ahead += (time.ahead * 60 - ahead) * (still ? 1 : 1 - Math.exp(-dt * 9)); material.uniforms.ahead.value = ahead;
    const k = still ? 1 : 1 - Math.exp(-dt * (fingers.size ? 22 : ZOOM_DAMP)); view.lat += (goal.lat - view.lat) * k; view.lon += (goal.lon - view.lon) * k; view.km *= Math.exp(Math.log(goal.km / view.km) * k);
    if (hop) { // travel between far places in an arc: rise, cross, come down
      hop.t = Math.min(1, hop.t + dt / hop.time); const e = hop.t * hop.t * (3 - 2 * hop.t); view.lat = hop.lat + (goal.lat - hop.lat) * e; view.lon = hop.lon + (goal.lon - hop.lon) * e;
      view.km = Math.exp(Math.log(hop.km) + (Math.log(goal.km) - Math.log(hop.km)) * e) + hop.rise * Math.sin(Math.PI * e); if (hop.t >= 1) hop = null;
    }
    const zooming = zoomDir !== 0 || Math.abs(goal.km / view.km - 1) > .005;
    camera.position.copy(vec(view.lat, view.lon, R + view.km * KM)); camera.near = Math.max(.05, view.km * KM * .3); camera.far = R * 2 + view.km * KM + (orbs.list.length ? 650 : 50); camera.updateProjectionMatrix(); camera.lookAt(0, 0, 0);
    const planeSize = Math.max(4.6, Math.min(13, 15 - Math.log(view.km / 300) * 2.7));
    material.uniforms.now.value = Date.now() / 1000 - start; material.uniforms.px.value = 2 * Math.tan(16 * D) / H; material.uniforms.size.value = planeSize * grown * (2 - grown);
    const has = opts.satellite && U.photo.value !== blank ? 1 : 0, ease = still ? 1 : 1 - Math.exp(-dt * 5); U.sat.value += (has - U.sat.value) * ease; if (Math.abs(has - U.sat.value) < .01) U.sat.value = has; U.near.value += (clear - U.near.value) * ease; coast.material.opacity = 1 - U.sat.value * .75; border.material.opacity = 1 - U.sat.value * .35;
    const wide = view.km > 3600; coast.visible = !wide; coastFar.visible = wide; border.visible = !wide; borderFar.visible = wide && view.km < 14000; coastFar.material.opacity = coast.material.opacity; borderFar.material.opacity = border.material.opacity; if (planes) { planes.visible = opts.planes && view.km <= 3000; far.visible = opts.planes && view.km > 3000; } if (pointer && !fingers.size && !zooming && t - looked > 90) { looked = t; hover = nearest(...pointer); el.style.cursor = hover ? "pointer" : "grab"; }
    surface.uniforms.eye.value.copy(camera.position); lights.material.uniforms.scale.value = renderer.getPixelRatio() * Math.max(.22, Math.min(1.3, view.km > 16000 ? 7500 / view.km : Math.max(.5, 3600 / view.km))); if (orbs.mesh) { if (Date.now() - orbs.t0 > 2000) placeOrbs(); orbLook.uniforms.dt.value = (Date.now() - orbs.t0) / 1000; orbLook.uniforms.scale.value = renderer.getPixelRatio(); orbLook.uniforms.base.value = Math.max(16, planeSize * 2) * SATELLITE_SCALE; } renderer.render(scene, camera); if (box.classList.contains("loading")) box.classList.remove("loading"); draw(zooming); requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  const clock = setInterval(() => surface.uniforms.sun.value = sun(), 60000);

  return {
    setFlights, view, layout: size, satellite, setSatellites,
    selectSatellite(id, path = []) { orbs.chosen = id ?? null; orbs.orbit = path; paintOrbs(); stir(); },
    drag(x, y) { touched = true; hop = null; follow = false; push = [0, 0]; const k = Math.min(75, view.km / 6371 * 62); aim({ lat: goal.lat + y * k }); goal.lon -= x * k * 1.4 / Math.max(.25, Math.cos(view.lat * D)); },
    highlight(ids) { lit = ids?.length ? new Set(ids) : null; colour(); },
    select(id, info) { chosen = id || null; route = info?.route && info.route_fits ? info.route : null; path = info?.path || []; colour(); },
    fly(o) {
      touched = true; push = [0, 0]; follow = false; aim(o); const a = Math.hypot(goal.lat - view.lat, (goal.lon - view.lon) * Math.cos(view.lat * D)); if (still) return;
      hop = { t: 0, lat: view.lat, lon: view.lon, km: view.km, time: o.time ?? Math.min(2.6, .9 + a / 45), rise: Math.max(0, Math.min(9000, a * 95) - Math.max(view.km, goal.km)) };
    }, follow(on) { follow = on; hop = null; }, zoom(k) { stir(); touched = true; hop = null; aim({ km: goal.km * k }); }, setZoomDir(dir) { zoomDir = dir > 0 ? 1 : dir < 0 ? -1 : 0; if (zoomDir) { stir(); touched = true; hop = null; } }, mark(m) { mark = m; stir(); },
    options(o) { if (o.planes && !opts.planes) grown = 0; stir(); Object.assign(opts, o); surface.uniforms.night.value = opts.night ? 1 : 0; },
    destroy() { alive = false; clearInterval(clock); clearInterval(zoomed); ro.disconnect(); eyes.disconnect(); renderer.dispose(); },
  };
}
