// \0virtual:deep-sky-worker
var _virtual_deep_sky_worker_default = "\"use strict\";(()=>{var W=`\nattribute vec2 aPos;\nvoid main() { gl_Position = vec4(aPos, 0.0, 1.0); }\n`,j=`#extension GL_EXT_shader_texture_lod : enable\n#define NOISE_READ(t, uv) texture2DLodEXT(t, uv, 0.0)\n`,K=`#define NOISE_READ(t, uv) texture2D(t, uv)\n`,H=`\n#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n\nuniform vec4 uFrame;      // xy: resolution, z: animation time, w: clock (s)\nuniform vec4 uPointer;    // xy: light position (0..1, y up), z: dark mix, w: last sweep (clock)\nuniform vec4 uRipples[4]; // xy: center (0..1), z: start (clock), w: strength\nuniform vec4 uMix;        // nebula, aurora, rays, glow intensities\nuniform vec4 uFx;         // lens, grain, vignette, shimmer\nuniform vec4 uShape;      // nebula scale, aurora offset, rays spread, intro duration\nuniform vec4 uDay;        // light theme: contrast, sheen, bokeh, split\nuniform vec4 uMeshA;      // gradient mesh: intensity, sharpness, drift, flow\nuniform vec2 uMeshB;      // gradient mesh: silk, depth (dark theme)\nuniform vec4 uMeshP[6];   // gradient mesh points: xy (0..1, y up), z: reach, w: 1 when used\nuniform vec3 uMeshC[6];   // their colors, in OKLab\nuniform vec3 uMeshBg;     // the background, in OKLab\nuniform vec4 uSun;        // sun: xy (0..1, y up), radius, intensity\nuniform vec4 uSunC;       // its color, w: cumulus towers on the horizon\nuniform vec4 uClouds;     // clouds: intensity, cover, scale, speed\nuniform vec3 uCloudLit;   // their side that faces the sun\nuniform vec3 uCloudDim;   // their side away from it\nuniform vec2 uCloudsB;    // clouds: share of fine ripples (mackerel sky), of floating puffs\nuniform vec4 uSea;        // sea: horizon height (0 = none), waves, glints; w: the sun's halo\nuniform vec4 uAuroraA;    // aurora: height, speed, waves, streaks\nuniform vec4 uAuroraB;    // aurora: curtains, tilt, edge\nuniform sampler2D uNoise; // 256\\xD7256, four independent random values per texel, repeating\nuniform vec3 uBg;\nuniform vec3 uNeb0;\nuniform vec3 uNeb1;\nuniform vec3 uNeb2;\nuniform vec3 uNeb3;\nuniform vec3 uAur0;\nuniform vec3 uAur1;\nuniform vec3 uRays;\nuniform vec3 uGlow;\n\nfloat hash(vec2 p) {\n  p = fract(p * vec2(123.34, 456.21));\n  p += dot(p, p + 45.32);\n  return fract(p.x * p.y);\n}\n\n// four independent smooth value noises in one texture read, instead of four hashes each: the\n// fraction goes through a smoothstep first, so the GPU's bilinear filter interpolates like a cubic\nvec4 noise4(vec2 p) {\n  vec2 i = mod(floor(p), 256.0);\n  vec2 f = fract(p);\n  f = f * f * (3.0 - 2.0 * f);\n  return NOISE_READ(uNoise, (i + f + 0.5) / 256.0);\n}\n\nvec4 fbm4(vec2 p) {\n  vec4 v = vec4(0.0);\n  float a = 0.5;\n  mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);\n  for (int i = 0; i < 4; i++) {\n    v += a * noise4(p);\n    p = rot * p * 2.03 + vec2(3.1, 1.7);\n    a *= 0.5;\n  }\n  return v;\n}\n\nvec3 fromOklab(vec3 c) {\n  vec3 lms = vec3(\n    c.x + 0.3963377774 * c.y + 0.2158037573 * c.z,\n    c.x - 0.1055613458 * c.y - 0.0638541728 * c.z,\n    c.x - 0.0894841775 * c.y - 1.291485548 * c.z);\n  lms = lms * lms * lms;\n  vec3 rgb = clamp(vec3(\n    4.0767416621 * lms.x - 3.3077115913 * lms.y + 0.2309699292 * lms.z,\n    -1.2684380046 * lms.x + 2.6097574011 * lms.y - 0.3413193965 * lms.z,\n    -0.0041960863 * lms.x - 0.7034186147 * lms.y + 1.707614701 * lms.z), 0.0, 1.0);\n  return mix(rgb * 12.92, 1.055 * pow(max(rgb, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, rgb));\n}\n\n// the gradient mesh: every point pulls the pixel towards its color by how near it is. The points\n// wander and breathe, and the plane they sit on flows, so that the colors never look like discs.\n// Mixed in OKLab: hot and cold meet through a clean color, not through gray\nvec3 meshSky(vec2 q, float aspect, float t) {\n  // as wide as tall, whatever the screen\n  vec2 k = vec2(sqrt(aspect), 1.0 / sqrt(aspect));\n  vec2 g = q * k;\n  float flow = uMeshA.w;\n  vec2 n = noise4(g * 1.15 + vec2(t * 0.021, -t * 0.027)).xy - 0.5;\n  g += flow * (0.2 * n\n    + 0.075 * vec2(sin(g.y * 3.1 + t * 0.13), sin(g.x * 2.7 - t * 0.11 + 1.3))\n    + 0.03 * vec2(sin(g.y * 6.3 - t * 0.17 + 2.0), sin(g.x * 5.7 + t * 0.15 + 4.1)));\n  // a little of the night in every pixel: it takes over where no color reaches\n  float base = uMeshB.y * 0.32 * uPointer.z + 1e-4;\n  vec3 lab = uMeshBg * base;\n  float chroma = length(uMeshBg.yz) * base;\n  float total = base;\n  for (int i = 0; i < 6; i++) {\n    vec4 m = uMeshP[i];\n    if (m.w < 0.5) break;\n    float fi = float(i);\n    vec2 c = m.xy + uMeshA.z * vec2(\n      0.085 * sin(t * (0.1 + 0.017 * fi) + fi * 2.4) + 0.03 * sin(t * 0.23 + fi * 4.1),\n      0.1 * cos(t * (0.085 + 0.021 * fi) + fi * 1.7));\n    float s = m.z * (1.0 + 0.12 * uMeshA.z * sin(t * 0.14 + fi * 3.1));\n    vec2 d = g - c * k;\n    float w = exp(-dot(d, d) * uMeshA.y / (s * s));\n    lab += uMeshC[i] * w;\n    chroma += length(uMeshC[i].yz) * w;\n    total += w;\n  }\n  lab /= total;\n  // opposite hues cancel out on their way to each other: give the mix back most of its color\n  float c = length(lab.yz);\n  lab.yz *= 1.0 + 0.65 * clamp(chroma / total / max(c, 1e-3) - 1.0, 0.0, 1.6);\n  // silk: folds of light across the flow, lighter on their crests, richer in their hollows\n  if (uMeshB.x > 0.0) {\n    float a = g.x * 2.3 + g.y * 3.4 + 3.2 * n.x + t * 0.1;\n    float f = sin(a) * 0.6 + sin(a * 1.9 - n.y * 4.0 - t * 0.07 + 1.0) * 0.4;\n    float lift = f * uMeshB.x * 0.085;\n    lab.x *= 1.0 + lift * mix(1.0, 1.8, uPointer.z);\n    lab.yz *= 1.0 - lift * 1.1;\n  }\n  // at night the colors burn at their heart and fall off fast into the dark\n  float night = uPointer.z * min(uMeshB.y, 1.5);\n  float heart = smoothstep(0.16, 0.62, lab.x);\n  lab *= mix(1.0, mix(0.52, 1.12, heart), night);\n  return fromOklab(lab);\n}\n\n// cloud density: large soft shapes (two reads), then the finer octaves folded into rounded puffs\n// (three more). The coarse part alone, plus what the rest adds on average, is enough to light a\n// cloud or to know that no cloud can be there\nconst mat2 ROT = mat2(0.8, -0.6, 0.6, 0.8);\nconst float FINE_MEAN = 0.12;\nconst float FINE_MAX = 0.3;\nfloat cloudCoarse(vec2 p) {\n  return 0.5 * noise4(p).x + 0.25 * noise4(ROT * p * 2.07 + vec2(3.1, 1.7)).y;\n}\nfloat cloudFine(vec2 p) {\n  mat2 rot = ROT;\n  p = rot * p * 2.07 + vec2(3.1, 1.7);\n  p = rot * p * 2.11 + vec2(1.3, 4.9);\n  vec4 n = noise4(p);\n  float v = 0.0;\n  v += 0.135 * abs(2.0 * n.x - 1.0) + 0.03 * n.y;\n  p = rot * p * 2.17 + vec2(5.7, 2.3);\n  n = noise4(p);\n  v += 0.07 * abs(2.0 * n.z - 1.0) + 0.02 * n.w;\n  p = rot * p * 2.3 + vec2(2.9, 8.1);\n  return v + 0.04 * abs(2.0 * noise4(p).x - 1.0);\n}\n// the sea mirrors the clouds through its waves: their coarse shapes are all it shows\nfloat detail = 1.0;\nfloat cloudField(vec2 p) {\n  return cloudCoarse(p) + (detail > 0.5 ? cloudFine(p) : FINE_MEAN);\n}\nfloat cloudLow(vec2 p) {\n  return cloudCoarse(p) + FINE_MEAN;\n}\n\nvoid main() {\n  vec2 res = uFrame.xy;\n  float t = uFrame.z;\n  float clock = uFrame.w;\n  vec2 uv = gl_FragCoord.xy / res;\n  float aspect = res.x / res.y;\n  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);\n\n  // shockwaves: expanding rings that bend everything behind them\n  float ring = 0.0;\n  for (int i = 0; i < 4; i++) {\n    vec4 rp = uRipples[i];\n    float age = clock - rp.z;\n    if (rp.w > 0.0 && age > 0.0 && age < 3.0) {\n      vec2 dv = p - (rp.xy - 0.5) * vec2(aspect, 1.0);\n      float d = length(dv);\n      float w = d - age * 0.85;\n      float k = exp(-w * w * 380.0) * (1.0 - age / 3.0) * rp.w;\n      ring += k;\n      p += dv / (d + 1e-4) * k * 0.035;\n    }\n  }\n\n  // roaming light (follows the cursor) with a subtle magnifying lens\n  vec2 md = p - (uPointer.xy - 0.5) * vec2(aspect, 1.0);\n  float ml = exp(-dot(md, md) * 7.0);\n  p -= md * 0.08 * ml * uFx.x;\n\n  // nebula\n  float neb = 0.0;\n  // the whole field, not only the dense clouds: the light theme paints with it\n  float nebField = 0.0;\n  vec3 nebCol = uNeb0;\n  if (uMix.x > 0.0) {\n    vec2 np = p * uShape.x;\n    // domain warping, three passes of four octaves: each reads two or more fields at once\n    vec2 q = fbm4(np * 1.3 + vec2(t * 0.012, t * 0.035)).xy;\n    vec2 r = fbm4(np * 1.7 + 3.0 * q + vec2(1.7, 9.2) + vec2(t * 0.045, -t * 0.04)).zw;\n    nebField = fbm4(np * 1.5 + 3.2 * r).x;\n    // thresholds matched to the earlier hash noise: the same clouds, at a fraction of the cost\n    neb = smoothstep(0.55, 0.92, nebField);\n    nebCol = mix(uNeb0, uNeb1, clamp(q.x * 1.7 - 0.2, 0.0, 1.0));\n    nebCol = mix(nebCol, uNeb2, clamp(r.y * r.y * 2.0, 0.0, 1.0));\n    nebCol = mix(nebCol, uNeb3, clamp(r.x * r.x * r.x * 2.2, 0.0, 1.0) * 0.55);\n    // slow drift of the palette towards warm highlights\n    nebCol = mix(nebCol, nebCol.brg * vec3(1.1, 0.95, 0.6), uFx.w * (0.5 + 0.5 * sin(t * 0.045)));\n  }\n\n  // aurora: waving curtains with a sharp lower edge and vertical streaks\n  float aur = 0.0;\n  // the same curtains without streaks nor a sharp edge: a soft veil for the light theme\n  float aurSoft = 0.0;\n  vec3 aurCol = vec3(0.0);\n  if (uMix.y > 0.0) {\n    float ta = t * uAuroraA.y;\n    float rise = 7.0 / uAuroraA.x;\n    float edge = 30.0 * uAuroraB.z;\n    for (int i = 0; i < 5; i++) {\n      float fi = float(i);\n      if (fi >= uAuroraB.x) break;\n      float yc = uShape.y + fi * 0.1 + uAuroraB.y * 0.5 * p.x\n        + uAuroraA.z * (0.07 * sin(p.x * (1.4 + fi * 0.6) + ta * (0.22 + fi * 0.07) + fi * 2.1)\n          + 0.03 * sin(p.x * 5.3 - ta * 0.41 + fi * 1.3)\n          + 0.015 * sin(p.x * 11.0 + ta * 0.9 + fi));\n      float dy = p.y - yc;\n      float band = exp(-max(dy, 0.0) * rise) * exp(-max(-dy, 0.0) * edge);\n      float streak = mix(1.0, 0.45 + 0.55 * noise4(vec2(p.x * 24.0 + fi * 17.0 + ta * 0.15, ta * 0.5 + fi)).y, uAuroraA.w);\n      float a = band * streak * (1.0 - fi * 0.22);\n      aur += a;\n      aurSoft += exp(-max(dy, 0.0) * 4.0 / uAuroraA.x) * exp(-max(-dy, 0.0) * 8.0) * (1.0 - fi * 0.22);\n      aurCol += a * mix(uAur0, uAur1, clamp(dy * 5.0 + fi * 0.25, 0.0, 1.0));\n    }\n  }\n\n  // light beams from a slowly swaying source above the screen\n  float rays = 0.0;\n  if (uMix.z > 0.0) {\n    vec2 sv = p - vec2(0.45 * sin(t * 0.06), 0.95);\n    float ang = atan(sv.x, -sv.y);\n    float s = uShape.z;\n    rays = pow(0.5 + 0.5 * sin(ang * 11.0 * s + t * 0.3), 7.0)\n      + 0.7 * pow(0.5 + 0.5 * sin(ang * 6.0 * s - t * 0.2 + 1.3), 9.0)\n      + 0.5 * pow(0.5 + 0.5 * sin(ang * 19.0 * s + t * 0.45 + 2.1), 12.0);\n    rays *= exp(-length(sv) * 0.9) * smoothstep(1.3, 0.2, abs(ang));\n  }\n\n  // diagonal light sweep (pulse)\n  float sweep = 0.0;\n  float pa = clock - uPointer.w;\n  if (uPointer.w > 0.0 && pa > 0.0 && pa < 1.6) {\n    float x = uv.x + (uv.y - 0.5) * 0.35;\n    sweep = exp(-pow((x - (pa * 1.1 - 0.2)) * 7.0, 2.0)) * (1.0 - pa / 1.6);\n  }\n\n  float intro = uShape.w > 0.0 ? smoothstep(0.0, uShape.w, clock) : 1.0;\n\n  // gradient mesh: what both themes are painted on\n  vec3 ground = uBg;\n  vec2 q = p / vec2(aspect, 1.0) + 0.5;\n  // the sea mirrors what is above its horizon: the same sky, read upside down through the waves\n  float hz = uSea.x;\n  float under = 0.0;\n  float depth = 0.0;\n  vec4 wave = vec4(0.5);\n  if (hz > 0.0 && q.y < hz) {\n    under = 1.0;\n    depth = (hz - q.y) / hz;\n    float far = 1.0 / (depth + 0.06);\n    // long crests, with ripples across them\n    float wx = (q.x - 0.5) * aspect * far;\n    wave = noise4(vec2(wx * 0.9 + t * 0.05, far * 7.0 + t * 0.5)) * 0.5\n      + noise4(vec2(wx * 2.4 - t * 0.1, far * 18.0 + t * 0.9)) * 0.3\n      + noise4(vec2(wx * 6.0 + t * 0.17, far * 44.0 + t * 1.4)) * 0.2;\n    // waves get bigger towards us\n    float swell = uSea.y * depth;\n    q = vec2(q.x + (wave.x - 0.5) * 0.018 * swell, hz + (hz - q.y) * 1.02 + (wave.y - 0.5) * 0.36 * swell * (0.3 + depth));\n    q.y = hz + abs(q.y - hz);\n    detail = 0.0;\n  }\n  if (uMeshA.x > 0.0) ground = mix(uBg, meshSky(q, aspect, t), uMeshA.x);\n  float up = max(q.y - hz, 0.0);\n  vec2 sv = (q - uSun.xy) * vec2(aspect, 1.0);\n  float sd = length(sv);\n  float sunOn = min(uSun.w, 1.0);\n  // how much of the disc shows through the clouds\n  float clear = 1.0;\n  if (uClouds.x > 0.0) {\n    float near = exp(-sd * 1.9) * sunOn;\n    // the shaded side takes the color of the sky around it: clouds belong to the air they are in\n    vec3 shade = mix(uCloudDim, ground, 0.22) * mix(1.0, 0.5, uPointer.z);\n    vec3 sunlit = mix(uCloudLit * mix(1.0, 0.78, uPointer.z), min(uSunC.rgb * 1.1 + 0.1, 1.0), near * 0.75);\n    float low = 0.64 - 0.3 * uClouds.y;\n\n    // a deck of small clouds seen from below, in rows, shrinking as it goes to the horizon\n    float far = 0.85 / (up + 0.2);\n    vec2 cp = vec2((q.x - 0.5) * aspect * far * 1.25, far * 3.1) * uClouds.z + vec2(t * 0.022, t * 0.014) * uClouds.w;\n    vec4 wide = noise4(cp * 0.42 + 5.1);\n    cp += 0.7 * (wide.xy - 0.5);\n    // patches of them, and clear sky between\n    float patchy = (wide.z - 0.5) * 0.34;\n    // what kind of cloud is here: fine ripples (mackerel sky), soft masses, or thin streaks\n    vec4 kind = noise4(cp * 0.11 + 17.0);\n    float ripple = smoothstep(0.42, 0.6, kind.x + (uCloudsB.x - 0.3) * 0.45);\n    float wisp = smoothstep(0.5, 0.66, kind.y) * (1.0 - ripple);\n    float coarse = cloudCoarse(cp);\n    float d = -1.0;\n    // plain clouds that cannot reach the threshold, whatever their fine octaves: clear sky\n    // (ripples reach at most half the field plus three quarters of their cells)\n    float reach = mix(coarse + FINE_MAX, (coarse + FINE_MAX) * 0.5 + 0.75 * 0.95, ripple);\n    if (wisp > 0.01 || mix(reach, 1.08, wisp) + patchy - low > 0.0) {\n      float field = coarse + (detail > 0.5 ? cloudFine(cp) : FINE_MEAN);\n      // ripples: rows of small cells, broken by the field\n      if (ripple > 0.01) {\n        float rows = 0.5 + 0.5 * sin(cp.y * 4.2 + cp.x * 0.9 + field * 8.0);\n        float cells = cloudLow(cp * vec2(3.4, 2.2) + 4.0);\n        field = mix(field, field * 0.5 + rows * cells * 0.75, ripple);\n      }\n      // streaks: stretched along the wind, thin and bright\n      if (wisp > 0.01) field = mix(field, cloudLow(vec2(cp.x * 0.35, cp.y * 2.4) + 9.0) * 1.08, wisp);\n      d = field + patchy - low;\n    }\n    float deck = smoothstep(0.0, mix(0.26, 0.12, ripple), d) * (1.0 - 0.35 * wisp);\n    if (deck > 0.003) {\n      // two steps towards the sun: how much cloud the light goes through to get here\n      vec2 to = normalize(vec2(-sv.x, 0.4 + max(sv.y, 0.0) * 0.5)) * 0.17;\n      float through = max(cloudLow(cp + to) + patchy - low, 0.0) * (detail > 0.5 ? 1.0 : 1.7);\n      if (detail > 0.5) through += 0.7 * max(cloudLow(cp + to * 2.3) + patchy - low, 0.0);\n      float lit = exp(-through * 6.5) * (0.5 + 0.6 * smoothstep(0.32, 0.0, d));\n      vec3 cloud = mix(shade, sunlit, clamp(lit * 1.25, 0.0, 1.0));\n      // thin edges let the light of a sun behind them through\n      cloud += (1.0 - cloud) * uSunC.rgb * near * (1.0 - smoothstep(0.05, 0.3, d)) * 0.8;\n      deck *= smoothstep(0.02, 0.16, up) * (1.0 - 0.25 * smoothstep(0.4, 0.9, up));\n      ground = mix(ground, cloud, deck * uClouds.x * 0.92);\n      clear *= 1.0 - deck * uClouds.x * 0.6;\n    }\n\n    // broken cumulus floating at mid height, in clusters with sky between them\n    if (uCloudsB.y > 0.0 && up > 0.05 && up < 0.62) {\n      vec2 pp = vec2((q.x - 0.5) * aspect * 2.6 + t * 0.012 * uClouds.w, up * 4.2) * uClouds.z;\n      float cluster = noise4(pp * vec2(0.32, 0.5) + 23.0).y;\n      float room = smoothstep(0.62 - 0.3 * uCloudsB.y, 0.8, cluster);\n      if (room > 0.01) {\n        pp += 0.4 * (noise4(pp * 0.7 + 2.0).xy - 0.5);\n        // the outline with the coarse octaves first: where even the finest could not make a cloud,\n        // nothing more to read\n        float puffCoarse = cloudCoarse(pp * 1.7);\n        float baseY = 0.1 + 0.3 * noise4(vec2(pp.x * 0.15, 3.0)).z;\n        float bound = room * 0.75 + (puffCoarse + FINE_MAX - 0.5) * 0.9 - abs((up - baseY - 0.03) * 3.2 - 0.18) * 1.6 + 0.08;\n        float puff = bound > 0.0 ? puffCoarse + (detail > 0.5 ? cloudFine(pp * 1.7) : FINE_MEAN) : 0.0;\n        // a flat base, a rounded top\n        float rise = up - baseY + (puff - 0.5) * 0.045;\n        float e = room * 0.75 + (puff - 0.5) * 0.9 - abs(rise * 3.2 - 0.18) * 1.6 - 0.15 * smoothstep(0.0, -0.03, rise) * 9.0;\n        float body = smoothstep(0.0, 0.13, e);\n        if (bound > 0.0 && body > 0.003) {\n          vec2 to = normalize(-sv + vec2(1e-3, 0.0)) * 0.12;\n          float ahead = cloudLow((pp + to) * 1.7);\n          // backlit near the sun: a dark core and a burning rim\n          float rim = (1.0 - smoothstep(0.0, 0.22, e)) * near;\n          // round: light on the top and on the side of the sun, a shaded belly\n          float lit = clamp(0.25 + (puff - ahead) * 5.0 + rise * 2.6 + 0.35 * smoothstep(0.05, 0.3, e), 0.0, 1.0) * (1.0 - 0.55 * near);\n          vec3 cloud = mix(shade * mix(0.9, 0.68, near), sunlit, lit);\n          cloud += (1.0 - cloud) * min(uSunC.rgb * 1.2 + 0.15, 1.0) * rim * 1.4;\n          ground = mix(ground, cloud, body * uClouds.x);\n          clear *= 1.0 - body * 0.9;\n        }\n      }\n    }\n\n    // towers of cumulus standing on the horizon, their tops rounded and lit\n    if (uSunC.w > 0.0 && up < 0.5) {\n      float x = (q.x - 0.5) * aspect + t * 0.0035 * uClouds.w;\n      for (int i = 0; i < 2; i++) {\n        float fi = float(i);\n        // a row of domes, some tall, some low, some missing: the highest one here is the top\n        float dome = 0.0;\n        float crown = 0.0;\n        for (int k = 0; k < 2; k++) {\n          // big masses, then the smaller heads that crowd on top of them\n          float cells = (k == 0 ? 1.9 : 6.5) + 1.2 * fi;\n          float cx = x * cells + fi * 7.3 + float(k) * 3.1;\n          float most = 0.0;\n          for (int j = -1; j <= 1; j++) {\n            float c = floor(cx) + float(j);\n            float h = hash(vec2(c, 3.7 + fi + float(k) * 4.0));\n            float w = (k == 0 ? 0.38 : 0.5) + 0.45 * hash(vec2(c, 9.1 + fi));\n            float dx = (cx - c - 0.5 - 0.3 * (hash(vec2(c, 5.3)) - 0.5)) / w;\n            float tall = k == 0 ? smoothstep(0.5, 0.97, h) : 0.35 + 0.65 * h;\n            most = max(most, tall * pow(max(0.0, 1.0 - dx * dx), 0.7));\n          }\n          if (k == 0) dome = most; else crown = most;\n        }\n        // a cauliflower: small heads crowd on the big ones\n        dome *= 0.55 + 0.6 * crown;\n        float top = uSunC.w * (0.015 + (0.27 - 0.11 * fi) * dome) * (0.6 + 0.8 * uClouds.y);\n        if (up > top + 0.09) continue;\n        vec2 bp = vec2(x * (1.0 + 0.35 * fi) + fi * 11.0, up * 1.15) * (4.6 + 2.0 * fi) * uClouds.z - vec2(0.0, t * 0.006);\n        bp += 0.35 * (noise4(bp * 0.8 + 3.7).xy - 0.5);\n        float amp = 0.12 + 0.5 * top;\n        float puff = cloudField(bp);\n        float e = top - up + (puff - 0.5) * amp;\n        float body = smoothstep(0.0, 0.012, e);\n        if (body < 0.003) continue;\n        vec2 to = normalize(-sv + vec2(1e-3, 0.02)) * 0.2;\n        float e2 = top - up - to.y * 0.1 + (cloudLow(bp + to) - 0.5) * amp;\n        // the side that faces the sun, and the tops, under the open sky\n        float lit = clamp(0.3 + (e - e2) * 13.0, 0.0, 1.0) * mix(1.15, 0.42, smoothstep(0.008, 0.16, e));\n        // higher up, more light: their feet are in the shade of the rest\n        lit *= 0.5 + 0.6 * smoothstep(0.0, top * 0.9 + 0.01, up);\n        vec3 cloud = mix(shade, sunlit, clamp(lit * 1.25, 0.0, 1.0));\n        // the far row is further in the haze\n        cloud = mix(cloud, ground, 0.22 * (1.0 - fi));\n        cloud += (1.0 - cloud) * uSunC.rgb * near * (1.0 - smoothstep(0.0, 0.05, e)) * 0.85;\n        // their feet melt into the haze\n        body *= smoothstep(-0.01, 0.035 + 0.02 * fi, up);\n        ground = mix(ground, cloud, body * uClouds.x);\n        clear *= 1.0 - body * 0.85;\n      }\n    }\n  }\n  if (uSun.w > 0.0) {\n    // light is added up, then exposed like film: the disc burns to white, its glow goes through\n    // yellow and orange to red on its own\n    float r = uSun.z * min(1.0, aspect * 1.25);\n    // the air flattens a low sun\n    float flat_ = length(sv * vec2(1.0, 1.07));\n    float disc = smoothstep(r * 1.1, r * 0.8, flat_);\n    // it burns through most of what passes in front of it\n    clear = mix(0.78, 1.0, clear);\n    float edge = sd / r;\n    // touching the sea, the sun goes through the most air and water mist: it blooms, its round\n    // edge melts into its own glare, and a pool of light spreads on the horizon\n    float touch = hz > 0.0 ? smoothstep(r * 3.2, r * 0.4, uSun.y - hz) : 0.0;\n    float bloom = (1.6 + 3.4 * touch) * exp(-edge * edge * mix(0.95, 0.5, touch));\n    bloom += touch * 2.2 * exp(-abs(sv.y) * 16.0) * exp(-abs(sv.x) / (r * 4.5));\n    float glow = 2.3 * exp(-edge * edge * 0.22) + 1.5 * exp(-edge * 0.42) + 0.9 * exp(-sd * 2.2);\n    // a flat streak of glare along the horizon, as through a lens\n    glow += 0.7 * exp(-abs(sv.y) * 38.0 / (1.0 + edge * 0.08)) * exp(-abs(sv.x) * 2.4);\n    float air = 0.5 * exp(-sd * 2.1) * (1.0 + 0.05 * sin(t * 0.5));\n    // a band of lit haze on the horizon, brightest under the sun\n    if (hz > 0.0) air += exp(-up * 11.0) * (0.1 + 0.42 * exp(-sv.x * sv.x * 2.2));\n    // faint shafts between the clouds\n    vec2 dir = sv / (sd + 1e-3);\n    air += 0.45 * smoothstep(0.45, 0.85, noise4(dir * 3.4 + vec2(t * 0.012, 4.0)).x) * exp(-sd * 2.8) * smoothstep(r, r * 3.0, sd);\n    vec3 tint = uSunC.rgb;\n    vec3 deep = tint * tint * vec3(1.0, 0.8, 0.85);\n    // the lower the light, the more air it crosses\n    vec3 low = mix(vec3(1.0, 0.72, 0.62), vec3(1.0), smoothstep(-r * 1.1, r * 0.9, sv.y));\n    // its own color, not the sky's behind it: a red sun stays red at night\n    ground *= 1.0 - mix(0.25, 0.75, uPointer.z) * disc * clear * sunOn * (1.0 - 0.6 * touch);\n    vec3 light0 = tint * low * disc * mix(4.2, 2.8, uPointer.z) * clear\n      + mix(deep, tint, exp(-edge * 0.7)) * glow * (0.35 + 0.65 * clear) * uSea.w\n      + min(tint * 1.1 + 0.08, 1.0) * bloom * (0.45 + 0.55 * clear) * mix(1.0, 0.7, uPointer.z)\n      + deep * air * uSea.w;\n    ground = 1.0 - (1.0 - ground) * exp(-light0 * uSun.w * mix(1.0, 0.85, uPointer.z));\n  }\n  if (under > 0.0) {\n    // water: deeper than the sky it mirrors, more and more as it comes to us\n    float fresnel = mix(0.92, 0.5, pow(depth, 0.7));\n    vec3 deepWater = mix(uCloudDim, uBg, 0.35) * mix(0.62, 0.32, uPointer.z);\n    ground = mix(deepWater, ground * mix(vec3(1.0), ground, 0.35), fresnel);\n    // thin lines of light where a ripple faces the sky\n    ground += (1.0 - ground) * smoothstep(0.7, 0.92, wave.w) * (1.0 - depth) * 0.12;\n    float path = exp(-pow((uv.x - uSun.x) * aspect / (0.1 + 0.42 * depth), 2.0));\n    float r0 = uSun.z * min(1.0, aspect * 1.25);\n    float touching = smoothstep(r0 * 3.2, r0 * 0.4, uSun.y - hz) * min(uSun.w, 1.0);\n    float pool = exp(-pow((uv.x - uSun.x) * aspect / (r0 * 2.2 + 0.25 * depth), 2.0)) * exp(-depth * 5.0) * touching;\n    ground = 1.0 - (1.0 - ground) * exp(-min(uSunC.rgb * 1.15 + 0.1, 1.0) * pool * (0.8 + 1.4 * smoothstep(0.35, 0.7, wave.z)) * mix(2.2, 1.4, uPointer.z));\n    // a long path of light, broken by the crests\n    float glint = (smoothstep(0.5, 0.7, wave.z) * 0.9 + 0.16) * path * (1.0 - 0.6 * depth);\n    // sparks of the sun on the crests, scattered around its path\n    glint += smoothstep(0.86, 0.96, wave.w) * (1.0 - 0.7 * depth) * 0.6 * exp(-pow((uv.x - uSun.x) * aspect / (0.3 + 0.8 * depth), 2.0)) * 0.9;\n    ground = 1.0 - (1.0 - ground) * exp(-min(uSunC.rgb * 1.15 + 0.1, 1.0) * glint * uSea.z * min(uSun.w, 1.0) * 1.6);\n  }\n\n  // dark theme: additive light over a deep background\n  vec3 dark = ground;\n  dark += nebCol * neb * 0.75 * uMix.x;\n  dark += aurCol * 0.45 * uMix.y;\n  dark += uRays * rays * 0.17 * uMix.z;\n  dark += uGlow * ml * (0.14 + neb * 0.45) * uMix.w;\n  dark += uGlow * (ring * 0.35 + sweep * 0.12);\n  dark = mix(uBg, dark, intro);\n  dark *= 1.0 - uFx.z * dot(uv - 0.5, uv - 0.5);\n\n  // light theme: a slow gradient mesh, large smooth fields of the palette's four colors gliding\n  // over bright paper (bent by shockwaves and the lens like the rest), the nebula as a faint\n  // marbling on top; then its finish (uDay): depth, an iridescent sheen and bokeh\n  vec3 light = ground;\n  float fold = 0.0;\n  // all of it is skipped while the sky is fully dark\n  if (uPointer.z < 0.999) {\n  if (uMix.x > 0.0) {\n    vec2 w = p * (0.55 + 0.45 * uShape.x);\n    w += 0.32 * vec2(sin(w.y * 1.6 + t * 0.05), sin(w.x * 1.3 - t * 0.04 + 1.1));\n    float f0 = 0.5 + 0.5 * sin(w.x * 1.5 + t * 0.055);\n    float f1 = 0.5 + 0.5 * sin(w.y * 1.9 - w.x * 0.7 - t * 0.047 + 1.7);\n    float f2 = 0.5 + 0.5 * sin((w.x + w.y) * 1.25 + t * 0.041 + 3.1);\n    float f3 = 0.5 + 0.5 * sin(length(w - vec2(0.45 * sin(t * 0.031), 0.15)) * 3.0 - t * 0.06);\n    // a gradient mesh already paints the sky: only the marbling goes on it\n    float k = uMix.x * (1.0 - uMeshA.x);\n    // split: the colors keep to one side of a slowly turning, gently waving diagonal; the\n    // background holds the other side, and the third color lights the seam between them\n    float side = 1.0;\n    float seam = 0.0;\n    if (uDay.w > 0.0) {\n      float ang = 2.4 + 0.35 * sin(t * 0.021);\n      float d = dot(p, vec2(cos(ang), sin(ang))) + 0.08 * sin(p.y * 3.1 + t * 0.07) + 0.05 * sin(p.x * 4.7 - t * 0.05);\n      side = mix(1.0, smoothstep(-0.32, 0.38, d), uDay.w);\n      seam = exp(-d * d * 9.0) * uDay.w;\n    }\n    k *= side;\n    light = mix(light, uNeb0, smoothstep(0.25, 1.0, f0) * 0.88 * k);\n    light = mix(light, uNeb1, smoothstep(0.32, 1.0, f1) * 0.85 * k);\n    light = mix(light, uNeb2, smoothstep(0.4, 1.0, f2) * 0.8 * k);\n    light = mix(light, uNeb3, smoothstep(0.45, 1.0, f3) * 0.75 * k);\n    light = mix(light, mix(light, nebCol, 0.45), smoothstep(0.64, 0.86, nebField) * 0.3 * mix(k, uMix.x, uMeshA.x));\n    light = mix(light, uNeb2, seam * 0.55 * uMix.x * (1.0 - uMeshA.x));\n    // the folds: a slow field of its own where the colors gather and deepen\n    fold = smoothstep(0.45, 1.0, 0.5 + 0.5 * sin(w.x * 0.9 - w.y * 1.4 + t * 0.035 + 2.3)) * k;\n  }\n  // the aurora on a bright sky: a soft veil, the curtains themselves (streaks, edge and all) in\n  // their colors, and a glow that lifts them off the colors behind\n  if (uMix.y > 0.0) {\n    vec3 ac = aurCol / max(aur, 1e-3);\n    light = mix(light, ac, clamp(aurSoft * 0.2 * uMix.y, 0.0, 0.5));\n    light = mix(light, ac, clamp(aur * 0.62 * uMix.y, 0.0, 0.88));\n    light += ac * clamp(aur, 0.0, 1.5) * 0.14 * uMix.y;\n  }\n\n  // contrast: a color multiplied by itself is the same hue, richer and deeper. In the folds and\n  // towards the edges (a colored vignette, never gray), plus a touch more saturation everywhere\n  if (uDay.x > 0.0) {\n    vec3 deep = light * light;\n    float edge = clamp(dot(uv - 0.5, uv - 0.5) * 2.2, 0.0, 1.0);\n    light = mix(light, deep, clamp(fold * 0.5 + edge * 0.4, 0.0, 0.8) * uDay.x);\n    float luma = dot(light, vec3(0.299, 0.587, 0.114));\n    light = max(mix(vec3(luma), light, 1.0 + 0.22 * uDay.x), 0.0);\n  }\n\n  light = mix(light, vec3(1.0), clamp(rays * 0.32 * uMix.z, 0.0, 0.6));\n  light = mix(light, uGlow, ml * 0.14 * uMix.w);\n\n  // sheen: a pearly band sweeping slowly across, its colors shifting like a soap bubble\n  if (uDay.y > 0.0) {\n    float sx = uv.x * 0.85 + uv.y * 0.55 + 0.08 * sin(uv.y * 4.0 + t * 0.12);\n    float band = fract(sx * 0.45 - t * 0.012) - 0.5;\n    float m = exp(-band * band * 60.0) + 0.35 * exp(-band * band * 12.0);\n    vec3 iri = 0.5 + 0.5 * cos(6.2832 * (sx * 1.7 - t * 0.025 + vec3(0.0, 0.33, 0.67)));\n    light = mix(light, mix(vec3(1.0), iri, 0.45), clamp(m * 0.38 * uDay.y, 0.0, 0.75));\n  }\n\n  // bokeh: two depths of soft discs of light, a brighter rim, drifting up and breathing\n  if (uDay.z > 0.0) {\n    float bok = 0.0;\n    for (int i = 0; i < 2; i++) {\n      float fi = float(i);\n      vec2 bp = p * (3.2 + fi * 2.6) + vec2(t * 0.03 * (1.0 + fi), -t * 0.06 * (1.0 + fi * 0.6)) + fi * 7.3;\n      vec2 cell = floor(bp);\n      float h = hash(cell + fi * 13.1);\n      if (h > 0.68) {\n        // every other random value of the disc from the same hash: one per cell, not four\n        vec2 o = (fract(vec2(h * 13.7, h * 71.3)) - 0.5) * 0.3;\n        float r = 0.17 + 0.14 * fract(h * 29.1);\n        float d = length(fract(bp) - 0.5 - o);\n        float disc = smoothstep(r, r - 0.05, d);\n        float rim = disc * smoothstep(r - 0.09, r - 0.02, d);\n        float breathe = 0.55 + 0.45 * sin(t * 0.4 + h * 40.0);\n        bok += (disc * 0.5 + rim * 0.5) * breathe * (1.0 - fi * 0.4);\n      }\n    }\n    light = mix(light, vec3(1.0), clamp(bok, 0.0, 1.0) * 0.32 * uDay.z);\n  }\n\n  light = mix(light, vec3(1.0), clamp(ring * 0.3 + sweep * 0.25, 0.0, 1.0));\n  // the paper shows through towards the top: a bright sky, calm behind headlines\n  light = mix(light, uBg, smoothstep(0.55, 1.1, uv.y) * 0.18 * (1.0 - uMeshA.x));\n  }\n  light = mix(uBg, light, intro);\n\n  vec3 col = mix(light, dark, uPointer.z);\n  col += (hash(gl_FragCoord.xy + fract(clock * 7.0) * 113.0) - 0.5) * uFx.y * (0.5 + 0.5 * uPointer.z);\n  gl_FragColor = vec4(col, 1.0);\n}\n`;var D=12,O=.7,J=[\"uFrame\",\"uPointer\",\"uRipples\",\"uMix\",\"uFx\",\"uDay\",\"uMeshA\",\"uMeshB\",\"uMeshP\",\"uMeshC\",\"uMeshBg\",\"uSun\",\"uSunC\",\"uClouds\",\"uCloudsB\",\"uCloudLit\",\"uCloudDim\",\"uSea\",\"uAuroraA\",\"uAuroraB\",\"uNoise\",\"uShape\",\"uBg\",\"uNeb0\",\"uNeb1\",\"uNeb2\",\"uNeb3\",\"uAur0\",\"uAur1\",\"uRays\",\"uGlow\"],Q=2.2,Y=typeof requestAnimationFrame==\"function\"?r=>requestAnimationFrame(r):r=>setTimeout(r,16),Z=typeof cancelAnimationFrame==\"function\"?r=>cancelAnimationFrame(r):r=>clearTimeout(r);function _(r,e,t){try{return r.getContext(e,t)}catch{return null}}function ee(r,e){if(typeof OffscreenCanvas<\"u\")return new OffscreenCanvas(r,e);let t=document.createElement(\"canvas\");return t.width=r,t.height=e,t}var N=r=>`${Math.round(r[0]*255)},${Math.round(r[1]*255)},${Math.round(r[2]*255)}`,te=1.6,se=new Set([\"palettes\",\"models\",\"scale\",\"minScale\",\"fps\",\"adaptive\",\"click\",\"intro\"]);function V(r,e,t){let s={...e},i=r;for(let[o,a]of Object.entries(e)){if(se.has(o))continue;let m=i[o];typeof a==\"number\"&&typeof m==\"number\"?s[o]=m+(a-m)*t:Array.isArray(a)&&Array.isArray(m)&&a.length===m.length&&a.every(p=>typeof p==\"number\")?s[o]=a.map((p,l)=>m[l]+(p-m[l])*t):t<.5&&(s[o]=m)}return s.palettes={dark:U(r.palettes.dark,e.palettes.dark,t),light:U(r.palettes.light,e.palettes.light,t)},s}function U(r,e,t){let s=(i,o)=>[i[0]+(o[0]-i[0])*t,i[1]+(o[1]-i[1])*t,i[2]+(o[2]-i[2])*t];return{background:s(r.background,e.background),nebula:[s(r.nebula[0],e.nebula[0]),s(r.nebula[1],e.nebula[1]),s(r.nebula[2],e.nebula[2]),s(r.nebula[3],e.nebula[3])],aurora:[s(r.aurora[0],e.aurora[0]),s(r.aurora[1],e.aurora[1])],mesh:r.mesh.map((i,o)=>s(i,e.mesh[o])),meshBase:s(r.meshBase,e.meshBase),sun:s(r.sun,e.sun),clouds:[s(r.clouds[0],e.clouds[0]),s(r.clouds[1],e.clouds[1])],rays:s(r.rays,e.rays),glow:s(r.glow,e.glow),stars:[s(r.stars[0],e.stars[0]),s(r.stars[1],e.stars[1]),s(r.stars[2],e.stars[2])],spotlight:[s(r.spotlight[0],e.spotlight[0]),s(r.spotlight[1],e.spotlight[1])],lines:s(r.lines,e.lines),meteor:s(r.meteor,e.meteor),grid:[...s([r.grid[0],r.grid[1],r.grid[2]],[e.grid[0],e.grid[1],e.grid[2]]),r.grid[3]+(e.grid[3]-r.grid[3])*t]}}var I=class{constructor(e,t,s,i){this.glCanvas=e;this.fxCanvas=t;this.emit=s;this.cfg=i.config,this.dark=i.dark,this.darkMix=i.dark?1:0,this.palette=i.dark?i.config.palettes.dark:i.config.palettes.light,this.animated=i.animated,this.stats=i.stats,this.glScale=i.config.scale,this.glStep=1/(i.config.fps+1),i.config.intro&&(this.ripples.set([.5,.8,.35,1],0),this.nextRipple=1),this.initGl()||this.fail(),this.ctx=_(t,\"2d\")}glCanvas;fxCanvas;emit;gl=null;off=null;view=null;u={};ctx;cfg;dark;darkMix;palette;paletteMix=-1;morph=null;animated;visible=!0;sized=!1;running=!1;rafId=0;t0=performance.now();time=0;last=0;lastGl=-1;lastFx=-1;glStep;glScale;busyUntil=0;lastPointer=-99;w=1;h=1;dpr=1;spotAlpha=0;mouse={x:.5,y:.6,tx:.5,ty:.6,px:-9999,py:-9999,sx:-9999,sy:-9999,inside:!1};ripples=new Float32Array(16);nextRipple=0;sweepAt=0;stars=[];meteors=[];rings=[];near=[];nearPool=[];links=Array.from({length:D},()=>[]);nextMeteor=2;birds=[];nextFlock=3;sprites=[];spriteKey=\"\";frameTimes=0;frameCount=0;adaptAt=0;stats;statsAt=0;statFx=0;statGl=0;readySent=!1;models=null;modelDpr=1;handle(e){switch(e.type){case\"config\":this.setConfig(e.config,!!e.morph);break;case\"resize\":this.resize(e.w,e.h,e.dpr);break;case\"pointer\":this.pointer(e.x,e.y,e.inside);break;case\"click\":this.click(e.x,e.y,e.effect??this.cfg.click);break;case\"pulse\":this.sweepAt=this.now();break;case\"theme\":if(this.dark===e.dark)break;this.dark=e.dark,this.running||this.renderStatic();break;case\"animated\":this.animated=e.on,this.sync();break;case\"visible\":this.visible=e.on,this.sync();break;case\"busy\":this.busyUntil=this.now()+2;break;case\"stats\":this.stats=e.on;break;case\"modelData\":this.models?.load(e.key,e.asset);break;case\"modelPlaces\":this.placeModels(e.places);break}}placeModels(e){this.cfg.models=this.cfg.models.map((t,s)=>{let[i,o,a]=e.slice(s*3,s*3+3);return Number.isFinite(i)?{...t,x:i,y:o,size:a}:t}),this.models?.place(this.cfg.models),this.running||this.renderStatic()}attachModels(e){this.models?.destroy(),this.models=e,e.onChange=()=>{this.running||this.renderStatic()},e.configure(this.cfg.models),e.resize(this.w,this.h,this.modelDpr),this.lastGl=-1,this.running||this.renderStatic()}destroy(){this.models?.destroy(),this.models=null,this.stop(),this.gl?.getExtension(\"WEBGL_lose_context\")?.loseContext(),this.gl=null}now(){return(performance.now()-this.t0)/1e3}fail(){this.gl=null,this.emit({type:\"glFailed\"})}markReady(){this.readySent||(this.readySent=!0,this.emit({type:\"ready\"}))}initGl(){let e={alpha:!1,antialias:!1,depth:!1,stencil:!1,preserveDrawingBuffer:!1},t=null;if(typeof OffscreenCanvas<\"u\"){let o=new OffscreenCanvas(1,1);t=_(o,\"webgl\",e);let a=t?_(this.glCanvas,\"bitmaprenderer\"):null;t&&a?(this.off=o,this.view=a):t=null}if(t??=_(this.glCanvas,\"webgl\",e),!t||!this.setupProgram(t))return!1;let s=t,i=this.off??this.glCanvas;return i.addEventListener(\"webglcontextlost\",o=>{o.preventDefault(),this.gl=null}),i.addEventListener(\"webglcontextrestored\",()=>{this.setupProgram(s)?this.gl=s:this.fail()}),this.gl=t,!0}setupProgram(e){let t=(u,y)=>{let f=e.createShader(u);return f?(e.shaderSource(f,y),e.compileShader(f),e.getShaderParameter(f,e.COMPILE_STATUS)?f:(e.isContextLost()||console.warn(\"[deep-sky]\",e.getShaderInfoLog(f)),null)):null},s=t(e.VERTEX_SHADER,W),i=t(e.FRAGMENT_SHADER,(e.getExtension(\"EXT_shader_texture_lod\")?j:K)+H),o=e.createProgram();if(!s||!i||!o)return!1;if(e.attachShader(o,s),e.attachShader(o,i),e.linkProgram(o),!e.getProgramParameter(o,e.LINK_STATUS))return e.isContextLost()||console.warn(\"[deep-sky]\",e.getProgramInfoLog(o)),!1;e.useProgram(o),e.bindBuffer(e.ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),e.STATIC_DRAW);let a=e.getAttribLocation(o,\"aPos\");e.enableVertexAttribArray(a),e.vertexAttribPointer(a,2,e.FLOAT,!1,0,0);for(let u of J)this.u[u]=e.getUniformLocation(o,u);let m=256,p=new Uint8Array(m*m*4),l=2654435769;for(let u=0;u<p.length;u++)l^=l<<13,l^=l>>>17,l^=l<<5,p[u]=l&255;return e.activeTexture(e.TEXTURE0),e.bindTexture(e.TEXTURE_2D,e.createTexture()),e.texImage2D(e.TEXTURE_2D,0,e.RGBA,m,m,0,e.RGBA,e.UNSIGNED_BYTE,p),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.REPEAT),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.REPEAT),e.uniform1i(this.u.uNoise,0),!0}shaderPalette(){if(this.paletteMix!==this.darkMix){let{dark:e,light:t}=this.cfg.palettes;this.palette=this.darkMix>=1?e:this.darkMix<=0?t:U(t,e,this.darkMix),this.paletteMix=this.darkMix}return this.palette}renderGl(e){let t=this.gl;if(!t)return;let{u:s,cfg:i,mouse:o}=this,a=this.shaderPalette(),m=t.drawingBufferWidth,p=t.drawingBufferHeight;t.viewport(0,0,m,p),t.uniform4f(s.uFrame,m,p,this.time,e),t.uniform4f(s.uPointer,o.x,o.y,this.darkMix,this.sweepAt),t.uniform4fv(s.uRipples,this.ripples),t.uniform4f(s.uMix,i.nebula,i.aurora,i.rays,i.glow),t.uniform4f(s.uFx,i.lens,i.grain,i.vignette,i.shimmer),t.uniform4f(s.uDay,i.daylight[0],i.daylight[1],i.daylight[2],i.daylight[3]);let[l,u,y,f,b,S]=i.mesh;t.uniform4f(s.uMeshA,l,8.5/(u*u),y,f),l>0&&(t.uniform2f(s.uMeshB,b,S),t.uniform4fv(s.uMeshP,i.meshPoints),t.uniform3fv(s.uMeshC,a.mesh.flat()),t.uniform3fv(s.uMeshBg,a.meshBase));let[z,A,w,R,P]=i.sun;t.uniform4f(s.uSun,z,A,w,R),t.uniform4f(s.uClouds,...i.clouds),t.uniform2f(s.uCloudsB,i.cloudKinds[0],i.cloudKinds[1]),t.uniform4f(s.uSea,i.sea[0],i.sea[1],i.sea[2],P),t.uniform4f(s.uSunC,a.sun[0],a.sun[1],a.sun[2],i.towers),t.uniform3fv(s.uCloudLit,a.clouds[0]),t.uniform3fv(s.uCloudDim,a.clouds[1]),t.uniform4f(s.uAuroraA,...i.auroraShape),t.uniform4f(s.uAuroraB,i.auroraForm[0],i.auroraForm[1],i.auroraForm[2],0),t.uniform4f(s.uShape,i.nebulaScale,i.auroraPosition-.5,i.raysSpread,i.intro?Q:0),t.uniform3fv(s.uBg,a.background),t.uniform3fv(s.uNeb0,a.nebula[0]),t.uniform3fv(s.uNeb1,a.nebula[1]),t.uniform3fv(s.uNeb2,a.nebula[2]),t.uniform3fv(s.uNeb3,a.nebula[3]),t.uniform3fv(s.uAur0,a.aurora[0]),t.uniform3fv(s.uAur1,a.aurora[1]),t.uniform3fv(s.uRays,a.rays),t.uniform3fv(s.uGlow,a.glow),t.drawArrays(t.TRIANGLES,0,3);let k=this.models?.active?this.models:null;if(this.off&&this.view){let F=this.off.transferToImageBitmap();k?.backdrop(F),this.view.transferFromImageBitmap(F)}else k?.backdrop(this.glCanvas);this.statGl++,this.markReady()}sync(){this.animated&&this.visible?this.start():(this.stop(),this.animated||this.renderStatic())}start(){if(this.running||!this.sized||!this.animated||!this.visible)return;this.running=!0,this.last=this.now(),this.statsAt=this.last,this.statFx=0,this.statGl=0,this.adaptAt=this.last+3;let e=()=>{if(!this.running)return;this.rafId=Y(e);let t=this.now(),s=t-this.last;if(this.last=t,this.time+=Math.min(s,.1)*this.cfg.speed,this.morph){let p=Math.min(1,(t-this.morph.start)/te),l=p*p*(3-2*p);this.cfg=p>=1?this.morph.to:V(this.morph.from,this.morph.to,l),this.paletteMix=-1,p>=1&&(this.morph=null)}let i=t<this.busyUntil,o=t-this.lastPointer<5,a=this.cfg.grid>0&&this.cfg.gridSpeed>0||!!this.models?.active,m=!i&&(o||a||this.cfg.fps>45)?1/62:1/31;if(t-this.lastFx>=m){let p=Math.min(.05,Math.max(.001,t-this.lastFx))*60;this.lastFx=t,this.step(p),this.renderFx(t,p),this.renderModels(t)}t-this.lastGl>=(i?1/12:this.glStep)&&(this.lastGl=t,this.renderGl(t)),this.adapt(t,s),this.report(t)};this.rafId=Y(e)}stop(){this.running=!1,Z(this.rafId)}renderStatic(){if(!this.sized)return;this.darkMix=this.dark?1:0,this.mouse.x=.5,this.mouse.y=.6,this.spotAlpha=0;let e=this.now()+100;this.renderGl(e),this.renderFx(e,0),this.renderModels(e)}renderModels(e){let t=this.models;if(!t?.active)return;let s=this.mouse;t.render({time:this.time,clock:e,light:[s.x,s.y],ripples:this.ripples,sweepAt:this.sweepAt,palette:this.shaderPalette(),dark:this.darkMix,glow:this.cfg.glow,animated:this.running})}step(e){let t=this.mouse;t.inside||(t.tx=.5+.32*Math.sin(this.time*.11),t.ty=.62+.18*Math.sin(this.time*.17+1));let s=1-Math.pow(.93,e);t.x+=(t.tx-t.x)*s,t.y+=(t.ty-t.y)*s;let i=this.dark?1:0;this.darkMix+=(i-this.darkMix)*(1-Math.pow(.9,e)),Math.abs(i-this.darkMix)<.002&&(this.darkMix=i)}adapt(e,t){if(!this.cfg.adaptive||(t<.25&&(this.frameTimes+=t,this.frameCount++),e-this.adaptAt<1.5))return;let s=this.frameCount,i=s?this.frameTimes/s:0;this.frameTimes=0,this.frameCount=0,this.adaptAt=e,!(s<20||i<=1/40)&&(this.models?.active&&this.modelDpr>1.01?(this.modelDpr=Math.max(1,this.modelDpr*.75),this.models.resize(this.w,this.h,this.modelDpr)):this.glScale>this.cfg.minScale+.01?(this.glScale=Math.max(this.cfg.minScale,this.glScale*.7),this.applySize()):this.glStep<1/15&&(this.glStep+=1/60))}report(e){if(!this.stats)return;let t=e-this.statsAt;t<1||(this.emit({type:\"stats\",fps:Math.round(this.statFx/t),shaderFps:Math.round(this.statGl/t),scale:Math.round(this.glScale*100)/100,particles:this.stars.length}),this.statsAt=e,this.statFx=0,this.statGl=0)}setConfig(e,t=!1){let s=this.cfg,i=this.cfg;this.morph=null,this.cfg=e,this.paletteMix=-1;let o=a=>JSON.stringify([a.palettes.dark.stars,a.palettes.dark.meteor,a.palettes.light.stars,a.palettes.light.meteor]);o(e)!==o(s)&&(this.spriteKey=\"\"),(e.scale!==s.scale||e.minScale!==s.minScale)&&(this.glScale=e.scale,this.sized&&this.applySize()),e.fps!==s.fps&&(this.glStep=1/(e.fps+1)),e.meteors!==s.meteors&&(this.nextMeteor=this.time+.5),this.models?.configure(e.models),this.sized&&this.fitStars(),this.running?t&&(this.morph={from:i,to:e,start:this.now()},this.cfg=V(i,e,0)):this.renderStatic()}resize(e,t,s){let i=Math.max(1,e)/this.w,o=Math.max(1,t)/this.h;if(this.w=Math.max(1,e),this.h=Math.max(1,t),this.dpr=s,this.modelDpr=s,this.applySize(),this.sized)for(let a of this.stars)a.x*=i,a.y*=o;this.fitStars(),this.sized?this.running||this.renderStatic():(this.sized=!0,this.sync())}applySize(){let e=Math.max(1,Math.round(this.w*this.glScale)),t=Math.max(1,Math.round(this.h*this.glScale));this.glCanvas.width=e,this.glCanvas.height=t,this.off&&(this.off.width=e,this.off.height=t),this.fxCanvas.width=Math.max(1,Math.round(this.w*this.dpr)),this.fxCanvas.height=Math.max(1,Math.round(this.h*this.dpr)),this.ctx?.setTransform(this.dpr,0,0,this.dpr,0,0),this.models?.resize(this.w,this.h,this.modelDpr)}pointer(e,t,s){let i=this.mouse;i.inside=s,s&&(i.sx<-1e3&&(i.sx=e,i.sy=t),i.px=e,i.py=t,i.tx=e/this.w,i.ty=1-t/this.h,this.lastPointer=this.now())}click(e,t,s){if(!this.running||s===\"none\")return;let i=this.now(),o=s===\"shockwave\";this.rings.length<24&&this.rings.push({x:e,y:t,start:i,strong:o}),o&&this.ripples.set([e/this.w,1-t/this.h,i,1],this.nextRipple++%4*4);let a=o?260:160,m=o?6:2.2;for(let p of this.stars){let l=p.x-e,u=p.y-t,y=Math.sqrt(l*l+u*u)||1;if(y>a)continue;let f=(1-y/a)*m;p.ix+=l/y*f,p.iy+=u/y*f}}fitStars(){let e=Math.min(220,Math.max(70,this.w*this.h/8e3)),t=Math.round(e*this.cfg.stars);for(;this.stars.length<t;)this.stars.push(this.newStar(!0));this.stars.length>t&&(this.stars.length=t)}newStar(e){let t=.15+Math.pow(Math.random(),1.5)*.85;return{x:Math.random()*this.w,y:e?Math.random()*this.h:this.h+10,z:t,vx:(Math.random()-.5)*.1*t,vy:-(.05+Math.random()*.25)*t,ix:0,iy:0,size:.5+t*1.6,phase:Math.random()*Math.PI*2,tint:Math.floor(Math.random()*3)}}buildSprites(e,t){this.sprites=[...e.stars,e.meteor].map(s=>{let i=ee(64,64),o=_(i,\"2d\");if(o){let a=N(s),m=o.createRadialGradient(32,32,0,32,32,32);m.addColorStop(0,`rgba(${a},1)`),m.addColorStop(.12,`rgba(${a},0.85)`),m.addColorStop(.35,`rgba(${a},0.2)`),m.addColorStop(1,`rgba(${a},0)`),o.fillStyle=m,o.fillRect(0,0,64,64)}return i}),this.spriteKey=t}renderGrid(e,t){let s=this.cfg,{w:i,h:o}=this,[a,m,p,l]=t.grid,u=`${Math.round(a*255)},${Math.round(m*255)},${Math.round(p*255)}`,y=l*s.grid;if(y<=0)return;let f=s.gridSize,b=s.gridTilt*Math.PI/180,S=Math.sin(b),z=Math.cos(b),A=700,w=s.gridHeight*o*.8,R=c=>A/(A+c*S),P=c=>o-c*z*R(c),k=P(w);if(o-k<1)return;let F=e.createLinearGradient(0,o,0,k);for(let c=0;c<=8;c++){let g=w*c/8;F.addColorStop((o-P(g))/(o-k),`rgba(${u},${y*(1-c/8)})`)}let T=R(w);e.globalAlpha=1,e.fillStyle=F,e.beginPath();let h=Math.ceil(i/f);for(let c=-h;c<=h;c++){let g=c*f,d=i/2+g,v=i/2+g*T;Math.max(d,v)<-1||Math.min(d,v)>i+1||(e.moveTo(d-.5,o),e.lineTo(d+.5,o),e.lineTo(v+.5*T,k),e.lineTo(v-.5*T,k),e.closePath())}e.fill();let n=this.time*26.67*s.gridSpeed%f;for(let c=(f-n)%f;c<w;c+=f){let g=R(c),d=z*g*g,v=d*f,M=y*(1-c/w)*Math.min(1,d)*Math.min(1,v/4);if(M<.002)continue;e.fillStyle=`rgba(${u},${M})`;let x=Math.max(1,d);e.fillRect(0,P(c)-x/2,i,x)}}renderBirds(e,t,s){let i=t*Math.max(0,this.cfg.speed);if(t>0&&this.time>this.nextFlock&&!this.birds.length){let l=Math.random()<.5?1:-1,u=Math.max(1,Math.round(this.cfg.birds*(.6+Math.random()*.8))),y=this.h*(.2+Math.random()*.35),f=Math.min(1.4,Math.max(.7,this.h/800));for(let b=0;b<u;b++){let S=Math.ceil(b/2),z=b%2?1:-1;this.birds.push({x:(l>0?-40:this.w+40)-l*S*(26+Math.random()*14)*f,y:y+z*S*(14+Math.random()*10)*f+Math.random()*6,vx:l*(.55+Math.random()*.1)*f,size:(6+Math.random()*3)*f,phase:Math.random()*6.3,beat:.16+Math.random()*.05})}this.nextFlock=this.time+22+Math.random()*18}let[o,a,m]=s.clouds[1],p=this.darkMix>.5?\"rgb(8,4,14)\":`rgb(${Math.round(o*90)},${Math.round(a*70)},${Math.round(m*110)})`;e.globalCompositeOperation=\"source-over\",e.globalAlpha=.82,e.strokeStyle=p,e.lineCap=\"round\",e.lineJoin=\"round\";for(let l=this.birds.length-1;l>=0;l--){let u=this.birds[l];if(u.x+=u.vx*i,u.phase+=u.beat*i,u.y+=Math.sin(u.phase*.21)*.05*i,u.x<-120||u.x>this.w+120){this.birds.splice(l,1);continue}let y=Math.sin(u.phase)*(Math.sin(u.phase*.18)>-.2?1:.25),f=u.size,b=-y*f*.55;e.lineWidth=Math.max(1,f*.16),e.beginPath(),e.moveTo(u.x-f,u.y+b),e.quadraticCurveTo(u.x-f*.45,u.y-f*.32+b*.3,u.x,u.y+f*.08),e.quadraticCurveTo(u.x+f*.45,u.y-f*.32+b*.3,u.x+f,u.y+b),e.stroke()}e.globalCompositeOperation=this.darkMix>.5?\"lighter\":\"source-over\"}renderFx(e,t){let s=this.ctx;if(!s)return;let i=this.cfg,o=this.darkMix>.5,a=o?i.palettes.dark:i.palettes.light,m=o?\"dark\":\"light\";this.spriteKey!==m&&this.buildSprites(a,m),s.clearRect(0,0,this.w,this.h),s.globalCompositeOperation=\"source-over\",i.grid>0&&this.renderGrid(s,a),s.globalCompositeOperation=o?\"lighter\":\"source-over\";let p=o?1:.9,l=this.mouse;if(t>0){let h=l.inside&&i.spotlight>0?1:0;this.spotAlpha+=(h-this.spotAlpha)*(1-Math.pow(.85,t));let n=1-Math.pow(.55,t);l.sx+=(l.px-l.sx)*n,l.sy+=(l.py-l.sy)*n}if(this.spotAlpha>.01&&i.spotlight>0){let h=this.spotAlpha*i.spotlight,n=i.spotlightRadius,[c,g]=a.spotlight,d=s.createRadialGradient(l.sx,l.sy,0,l.sx,l.sy,n);d.addColorStop(0,`rgba(${N(c)},${(o?.45:.3)*h})`),d.addColorStop(o?.35:.4,`rgba(${N(g)},${(o?.16:.1)*h})`),d.addColorStop(1,`rgba(${N(g)},0)`),s.globalAlpha=1,s.fillStyle=d,s.fillRect(l.sx-n,l.sy-n,n*2,n*2)}let u=46*i.parallax,y=(l.x-.5)*-u,f=(l.y-.5)*u,b=Math.pow(.94,t),S=t*i.starSpeed*i.speed,z=l.inside&&t>0&&i.field>0,A=i.fieldRadius,w=this.near;w.length=0;let R=5*i.starSize,P=i.twinkle*.45,k=i.sun[3]>0?this.darkMix:1,F=i.sea[0]>0?this.h*(1-i.sea[0]):1/0;for(let h of this.stars){let n=h.x+y*h.z,c=h.y+f*h.z;if(z){let x=n-l.px,C=c-l.py,B=x*x+C*C;if(B<A*A){let E=Math.sqrt(B)||1,X=(1-E/A)*h.z*t*i.field;if(h.ix+=(-C/E*.32+x/E*.1)*X,h.iy+=(x/E*.32+C/E*.1)*X,i.constellations){let G=this.nearPool[w.length]??={x:0,y:0,d:0};G.x=n,G.y=c,G.d=E,w.push(G)}}}h.ix*=b,h.iy*=b,h.x+=h.vx*S+h.ix*t,h.y+=h.vy*S+h.iy*t,(h.y<-20||h.y>this.h+20||h.x<-40||h.x>this.w+40)&&Object.assign(h,this.newStar(!1));let g=1-P*(1-Math.sin(this.time*(1.2+h.z*1.5)+h.phase)),d=h.size*R,v=(.2+.8*h.z)*g*p*(c>F?0:k),M=this.sprites[h.tint];if(s.globalAlpha=v,s.drawImage(M,n-d,c-d,d*2,d*2),i.flares&&h.z>.88){let x=d*1.8*g;s.globalAlpha=v*.55,s.drawImage(M,n-x,c-.6,x*2,1.2),s.drawImage(M,n-.6,c-x,1.2,x*2)}}if(w.length){let h=i.linkDistance,n=this.links;for(let g of n)g.length=0;let c=(g,d,v,M,x)=>{let C=Math.round(g/O*(D-1));C>0&&n[Math.min(D-1,C)].push(d,v,M,x)};for(let g=0;g<w.length;g++){let d=w[g],v=1-d.d/A;c(v*.35,d.x,d.y,l.px,l.py);for(let M=g+1;M<w.length;M++){let x=w[M],C=d.x-x.x,B=d.y-x.y,E=C*C+B*B;E>h*h||c((1-Math.sqrt(E)/h)*v*O,d.x,d.y,x.x,x.y)}}s.lineWidth=.8,s.strokeStyle=`rgb(${N(a.lines)})`;for(let g=1;g<D;g++){let d=n[g];if(d.length){s.globalAlpha=g/(D-1)*O*p,s.beginPath();for(let v=0;v<d.length;v+=4)s.moveTo(d[v],d[v+1]),s.lineTo(d[v+2],d[v+3]);s.stroke()}}}if(i.birds>0&&this.renderBirds(s,t,a),t>0&&i.meteors>0&&this.time>this.nextMeteor){this.nextMeteor=this.time+(2.5+Math.random()*4.5)/i.meteors;let h=Math.random()<.5?1:-1,n=(.35+Math.random()*.35)*Math.PI*.5,c=9+Math.random()*7;this.meteors.push({x:this.w*(.15+Math.random()*.7),y:this.h*Math.random()*.35,vx:Math.cos(n)*c*h,vy:Math.sin(n)*c,life:1,len:140+Math.random()*180})}let T=t*Math.max(0,i.speed);for(let h=this.meteors.length-1;h>=0;h--){let n=this.meteors[h];if(n.x+=n.vx*T,n.y+=n.vy*T,n.life-=.013*T,n.life<=0){this.meteors.splice(h,1);continue}let c=Math.hypot(n.vx,n.vy),g=n.x-n.vx/c*n.len,d=n.y-n.vy/c*n.len,v=N(a.meteor),M=s.createLinearGradient(g,d,n.x,n.y);M.addColorStop(0,`rgba(${v},0)`),M.addColorStop(1,`rgba(${v},${.9*n.life})`),s.globalAlpha=p,s.strokeStyle=M,s.lineWidth=1.6,s.beginPath(),s.moveTo(g,d),s.lineTo(n.x,n.y),s.stroke(),s.globalAlpha=n.life*p,s.drawImage(this.sprites[3],n.x-9,n.y-9,18,18)}for(let h=this.rings.length-1;h>=0;h--){let n=this.rings[h],c=(e-n.start)/(n.strong?1.1:.9);if(c>=1||c<0){this.rings.splice(h,1);continue}s.strokeStyle=`rgb(${N(a.lines)})`,s.globalAlpha=(1-c)*(n.strong?.5:.35)*p,s.lineWidth=(n.strong?1.8:1.2)*(1-c)+.3,s.beginPath(),s.arc(n.x,n.y,(1-Math.pow(1-c,3))*(n.strong?190:110),0,Math.PI*2),s.stroke()}s.globalAlpha=1,s.globalCompositeOperation=\"source-over\",this.statFx++,this.markReady()}};var L=self,q=null,$=r=>L.postMessage(r);L.addEventListener(\"message\",({data:r})=>{if(r.type===\"init\")q=new I(r.gl,r.fx,$,r);else if(r.type===\"modelsInit\")try{let e=URL.createObjectURL(new Blob([r.code],{type:\"text/javascript\"}));if(L.importScripts(e),URL.revokeObjectURL(e),!L.deepSkyModels)throw new Error(\"the 3D layer did not load\");q?.attachModels(L.deepSkyModels(r.canvas,$))}catch(e){$({type:\"modelError\",key:\"*\",message:`3D layer: ${e instanceof Error?e.message:e}`})}else q?.handle(r)});L.postMessage({type:\"boot\"});})();\n";
// src/color.ts
const cache = /* @__PURE__ */ new Map();
let probe;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
/**
* Parses any CSS color. Hex and rgb() are parsed directly; everything else (hsl, oklch, named
* colors…) is painted on a 1×1 canvas and read back. Invalid colors give magenta, on purpose.
*/
function parseColor(input) {
	const key = String(input).trim();
	let out = cache.get(key);
	if (!out) {
		out = parseHex(key) ?? parseRgb(key) ?? probeColor(key) ?? [
			1,
			0,
			1,
			1
		];
		cache.set(key, out);
	}
	return out;
}
/** sRGB (0..1) to OKLab: where colors melt into each other without turning gray or muddy */
function toOklab([r, g, b]) {
	const lin = (v) => v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4);
	const R = lin(r);
	const G = lin(g);
	const B = lin(b);
	const l = Math.cbrt(.4122214708 * R + .5363325363 * G + .0514459929 * B);
	const m = Math.cbrt(.2119034982 * R + .6806995451 * G + .1073969566 * B);
	const s = Math.cbrt(.0883024619 * R + .2817188376 * G + .6299787005 * B);
	return [
		.2104542553 * l + .793617785 * m - .0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
		.0259040371 * l + .7827717662 * m - .808675766 * s
	];
}
/** `rgba(r, g, b, a)` string, for CSS gradients */
function toRgba(input, alpha = 1) {
	const [r, g, b, a] = parseColor(input);
	const c = (v) => Math.round(v * 255);
	return `rgba(${c(r)}, ${c(g)}, ${c(b)}, ${+(a * alpha).toFixed(3)})`;
}
function parseHex(s) {
	const m = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(s);
	if (!m) return null;
	let h = m[1];
	if (h.length <= 4) h = [...h].map((c) => c + c).join("");
	const n = (i) => parseInt(h.slice(i, i + 2), 16) / 255;
	return [
		n(0),
		n(2),
		n(4),
		h.length === 8 ? n(6) : 1
	];
}
function parseRgb(s) {
	const m = /^rgba?\((.*)\)$/i.exec(s);
	if (!m) return null;
	const parts = m[1].split(/[\s,/]+/).filter(Boolean);
	if (parts.length < 3 || parts.length > 4) return null;
	const value = (p, max) => {
		const n = Number(p.endsWith("%") ? p.slice(0, -1) : p);
		return p.endsWith("%") ? n / 100 : n / max;
	};
	const out = [
		value(parts[0], 255),
		value(parts[1], 255),
		value(parts[2], 255),
		parts[3] === void 0 ? 1 : value(parts[3], 1)
	];
	return out.some((v) => !Number.isFinite(v)) ? null : out.map(clamp01);
}
function probeColor(s) {
	if (probe === void 0) {
		probe = null;
		try {
			probe = (typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(1, 1) : typeof document !== "undefined" ? Object.assign(document.createElement("canvas"), {
				width: 1,
				height: 1
			}) : null)?.getContext("2d", { willReadFrequently: true }) ?? null;
		} catch {
			probe = null;
		}
	}
	if (!probe) return null;
	probe.fillStyle = "#000";
	probe.fillStyle = s;
	const a = probe.fillStyle;
	probe.fillStyle = "#fff";
	probe.fillStyle = s;
	if (a !== probe.fillStyle) return null;
	probe.clearRect(0, 0, 1, 1);
	probe.fillRect(0, 0, 1, 1);
	const d = probe.getImageData(0, 0, 1, 1).data;
	return [
		d[0] / 255,
		d[1] / 255,
		d[2] / 255,
		d[3] / 255
	];
}
// src/engine/protocol.ts
/** surfaces, by shader id */
const MATERIALS = [
	"auto",
	"chrome",
	"glass",
	"hologram",
	"iridescent",
	"wire",
	"nebula"
];
/** built-in shapes, generated by the 3D layer */
const SHAPES = [
	"orb",
	"knot",
	"torus",
	"crystal",
	"gem",
	"planet",
	"cube"
];
// src/presets.ts
/**
* Built-in looks. A preset sets complete dark and light palettes plus any layer tweak;
* user options are applied on top.
*/
const presets = {
	cosmos: {
		palette: {
			dark: {
				background: "#030409",
				nebula: [
					"#3d178c",
					"#0a47bf",
					"#009ea8",
					"#d92e9e"
				],
				aurora: ["#1affb8", "#9e52ff"],
				rays: "#8cb8ff",
				glow: "#6cbcff",
				stars: [
					"#aadcff",
					"#c8aaff",
					"#ffffff"
				],
				spotlight: ["#82c3ff", "#9678ff"],
				lines: "#96beff",
				meteor: "#ffffff",
				grid: "rgba(96, 165, 250, 0.14)"
			},
			light: {
				background: "#f6f7fd",
				nebula: [
					"#a78bfa",
					"#60a5fa",
					"#2dd4bf",
					"#f472b6"
				],
				aurora: ["#2dd4bf", "#a78bfa"],
				rays: "#ffffff",
				glow: "#b7a8ff",
				stars: [
					"#ffffff",
					"#ffffff",
					"#e0dcff"
				],
				spotlight: ["#a5b4fc", "#7dd3fc"],
				lines: "#6366f1",
				meteor: "#6366f1",
				grid: "rgba(70, 100, 200, 0.12)"
			}
		},
		aurora: { height: 1.2 }
	},
	synthwave: {
		palette: {
			dark: {
				background: "#080214",
				nebula: [
					"#2a0b4f",
					"#5b14b0",
					"#ff2fb0",
					"#ff7a3d"
				],
				aurora: ["#ff3cac", "#7b4dff"],
				rays: "#ff9be0",
				glow: "#ff5fc8",
				stars: [
					"#ffb8f0",
					"#b9c6ff",
					"#ffffff"
				],
				spotlight: ["#ff5fc8", "#7a5cff"],
				lines: "#ff9ee5",
				meteor: "#ffe3f7",
				grid: "rgba(255, 70, 200, 0.45)"
			},
			light: {
				background: "#fdf4fb",
				nebula: [
					"#c084fc",
					"#818cf8",
					"#f472b6",
					"#e879f9"
				],
				aurora: ["#f472b6", "#818cf8"],
				rays: "#ffffff",
				glow: "#f0a6ff",
				stars: [
					"#ffffff",
					"#ffffff",
					"#fbe0ff"
				],
				spotlight: ["#f0abfc", "#c4b5fd"],
				lines: "#c026d3",
				meteor: "#a21caf",
				grid: "rgba(192, 38, 211, 0.2)"
			}
		},
		nebula: {
			intensity: .9,
			shimmer: .12
		},
		aurora: {
			intensity: 1.9,
			position: .43
		},
		rays: { intensity: .75 },
		meteors: { frequency: 1.3 },
		grid: {
			size: 56,
			speed: 1.7,
			height: .58,
			tilt: 72,
			opacity: 1
		}
	},
	ember: {
		palette: {
			dark: {
				background: "#0b0504",
				nebula: [
					"#4a1208",
					"#a8380c",
					"#ffad42",
					"#d62a5e"
				],
				aurora: ["#ff9a3d", "#ff3d77"],
				rays: "#ffc590",
				glow: "#ffa05a",
				stars: [
					"#ffd8b0",
					"#ffb3c6",
					"#fff4e6"
				],
				spotlight: ["#ffab66", "#ff4f7b"],
				lines: "#ffc49a",
				meteor: "#fff1df",
				grid: "rgba(255, 140, 80, 0.14)"
			},
			light: {
				background: "#fff8f2",
				nebula: [
					"#fb923c",
					"#f87171",
					"#fbbf24",
					"#f472b6"
				],
				aurora: ["#fbbf24", "#f472b6"],
				rays: "#fff3dc",
				glow: "#ffb27a",
				stars: [
					"#ffffff",
					"#ffffff",
					"#ffe7d1"
				],
				spotlight: ["#fdba74", "#fda4af"],
				lines: "#ea580c",
				meteor: "#ea580c",
				grid: "rgba(234, 88, 12, 0.12)"
			}
		},
		nebula: {
			intensity: 1.05,
			shimmer: .08
		},
		aurora: {
			intensity: .65,
			position: .78,
			curtains: 2,
			height: 1.4,
			waves: 1.3,
			tilt: .2,
			streaks: .6
		},
		rays: { intensity: 1.35 },
		meteors: { frequency: .8 }
	},
	abyss: {
		palette: {
			dark: {
				background: "#01060a",
				nebula: [
					"#04223f",
					"#05558a",
					"#00c3ff",
					"#078c86"
				],
				aurora: ["#00ffd1", "#0077ff"],
				rays: "#8ae2ff",
				glow: "#4cc9ff",
				stars: [
					"#9ae6ff",
					"#7cf3e2",
					"#e9fbff"
				],
				spotlight: ["#4cc9ff", "#2f6bff"],
				lines: "#8fe3ff",
				meteor: "#e6fbff",
				grid: "rgba(56, 189, 248, 0.12)"
			},
			light: {
				background: "#f1f8fc",
				nebula: [
					"#38bdf8",
					"#3b82f6",
					"#2dd4bf",
					"#34d399"
				],
				aurora: ["#2dd4bf", "#60a5fa"],
				rays: "#ffffff",
				glow: "#7dd3fc",
				stars: [
					"#ffffff",
					"#ffffff",
					"#d9f3ff"
				],
				spotlight: ["#7dd3fc", "#93c5fd"],
				lines: "#0284c7",
				meteor: "#0369a1",
				grid: "rgba(2, 132, 199, 0.12)"
			}
		},
		nebula: {
			intensity: .9,
			scale: .85
		},
		aurora: {
			intensity: .5,
			position: .82,
			curtains: 2,
			height: 2,
			waves: .6,
			streaks: .3,
			speed: .7
		},
		rays: {
			intensity: 1.9,
			spread: .8
		},
		stars: {
			speed: 1.6,
			flares: false
		},
		meteors: false,
		grid: false
	},
	/** the sun is almost gone: a red ember on the sea, neon pink and deep blue */
	afterglow: {
		theme: "dark",
		palette: {
			dark: {
				background: "#05040f",
				nebula: [
					"#101a5c",
					"#8a1c8a",
					"#ff4a3a",
					"#e0246a"
				],
				mesh: [
					"#ff4a3a",
					"#e0246a",
					"#8a1c8a",
					"#4a1c9e",
					"#101a5c",
					"#080c30"
				],
				sun: "#ff4a30",
				clouds: ["#f0408a", "#140c3c"],
				aurora: ["#f0408a", "#4a1c9e"],
				rays: "#ff6a4a",
				glow: "#ff6a4a",
				stars: [
					"#ffe6d6",
					"#e6d6ff",
					"#ffffff"
				],
				spotlight: ["#ff6a4a", "#f0408a"],
				lines: "#ffd9e6",
				meteor: "#fff3f0",
				grid: "rgba(255, 150, 170, 0.14)"
			},
			light: {
				background: "#d0489e",
				nebula: [
					"#3f3fd0",
					"#d63fae",
					"#ff7a5c",
					"#ff4f7e"
				],
				mesh: [
					"#ff7a5c",
					"#ff4f7e",
					"#d63fae",
					"#9a3fe0",
					"#3f3fd0",
					"#2430a8"
				],
				sun: "#ff8f5a",
				clouds: ["#ff86a8", "#3c2490"],
				aurora: ["#ff7aa8", "#9a3fe0"],
				rays: "#fff3d6",
				glow: "#ffe6c2",
				stars: [
					"#ffffff",
					"#ffffff",
					"#fff0dc"
				],
				spotlight: ["#ffe6c2", "#ffd0e0"],
				lines: "#ffffff",
				meteor: "#ffffff",
				grid: "rgba(255, 255, 255, 0.22)"
			}
		},
		nebula: false,
		mesh: {
			layout: "coast",
			drift: .5,
			flow: .45,
			silk: .25
		},
		sun: {
			x: .5,
			y: .705,
			size: .11,
			birds: 6
		},
		clouds: {
			cover: .55,
			towers: .9
		},
		sea: {
			level: .28,
			waves: 1.2
		},
		daylight: {
			contrast: .3,
			sheen: 0,
			bokeh: 0
		},
		aurora: false,
		rays: false,
		glow: false,
		cursor: false,
		click: "none",
		stars: {
			density: .25,
			speed: .4,
			parallax: 0
		},
		meteors: false,
		grid: false,
		grain: .016
	},
	/** hot and cold: red and orange on the left, electric blue on the right, violet where they meet */
	sunset: {
		theme: "light",
		palette: {
			dark: {
				background: "#06060f",
				nebula: [
					"#c42a1a",
					"#f07a12",
					"#2f55ff",
					"#8a3cff"
				],
				mesh: [
					"#f0321f",
					"#d9700f",
					"#5a20d8",
					"#1f46ff",
					"#1478e0",
					"#070920"
				],
				aurora: ["#ff7a3d", "#5b7cff"],
				rays: "#ffc590",
				glow: "#ff9a52",
				stars: [
					"#ffd8b0",
					"#b9c6ff",
					"#ffffff"
				],
				spotlight: ["#ffab66", "#5b7cff"],
				lines: "#ffc49a",
				meteor: "#fff1df",
				grid: "rgba(255, 140, 80, 0.14)"
			},
			light: {
				background: "#4a6cf5",
				nebula: [
					"#ff4a2a",
					"#ffa020",
					"#7b3cff",
					"#ff6a3d"
				],
				mesh: [
					"#ff3b2f",
					"#ff9b1f",
					"#6c3bff",
					"#1d48ff",
					"#9bd6ff",
					"#4a8cff"
				],
				aurora: ["#fde047", "#c084fc"],
				rays: "#ffffff",
				glow: "#ffd0a8",
				stars: [
					"#ffffff",
					"#ffffff",
					"#ffe2c4"
				],
				spotlight: ["#ffd0a8", "#a5b4fc"],
				lines: "#ffffff",
				meteor: "#ffffff",
				grid: "rgba(255, 255, 255, 0.22)"
			}
		},
		nebula: false,
		mesh: { layout: "diagonal" },
		daylight: {
			contrast: .35,
			sheen: .12,
			bokeh: 0
		},
		aurora: false,
		rays: false,
		glow: { intensity: .4 },
		stars: { density: .5 },
		meteors: { frequency: .6 },
		grid: false,
		grain: .016
	},
	/** the golden hour: honey and tangerine, rose clouds, a lilac that comes down */
	mango: {
		theme: "light",
		palette: {
			dark: {
				background: "#0d0606",
				nebula: [
					"#4a1a58",
					"#c24a24",
					"#ffa51f",
					"#f07a1f"
				],
				mesh: [
					"#ff9a1f",
					"#f0651f",
					"#c8402e",
					"#a0244c",
					"#4a1666",
					"#180a34"
				],
				sun: "#ff7630",
				clouds: ["#ff7a4a", "#3a1030"],
				aurora: ["#ff9a4a", "#a02c44"],
				rays: "#ffc25c",
				glow: "#ffc25c",
				stars: [
					"#ffe6d6",
					"#e6d6ff",
					"#ffffff"
				],
				spotlight: ["#ffc25c", "#ff9a4a"],
				lines: "#ffd9e6",
				meteor: "#fff3f0",
				grid: "rgba(255, 150, 170, 0.14)"
			},
			light: {
				background: "#ffa04a",
				nebula: [
					"#f0568a",
					"#ff8a3d",
					"#ffd24a",
					"#ffb52e"
				],
				mesh: [
					"#ffc23a",
					"#ff9a2a",
					"#ff7a36",
					"#ff6250",
					"#ee4f88",
					"#8452dc"
				],
				sun: "#ffb05a",
				clouds: ["#ffc27a", "#b8406e"],
				aurora: ["#ffdb9e", "#ff6f5c"],
				rays: "#fff3d6",
				glow: "#ffe6c2",
				stars: [
					"#ffffff",
					"#ffffff",
					"#fff0dc"
				],
				spotlight: ["#ffe6c2", "#ffd0e0"],
				lines: "#ffffff",
				meteor: "#ffffff",
				grid: "rgba(255, 255, 255, 0.22)"
			}
		},
		nebula: false,
		mesh: {
			layout: "coast",
			drift: .5,
			flow: .45,
			silk: .25
		},
		sun: {
			x: .2,
			y: .6,
			size: .1,
			halo: 1.3,
			birds: 4
		},
		clouds: {
			cover: .5,
			scale: .9,
			towers: .5,
			ripples: .2,
			puffs: .85
		},
		sea: {
			level: .22,
			glints: 1.3
		},
		daylight: {
			contrast: .3,
			sheen: 0,
			bokeh: 0
		},
		aurora: false,
		rays: false,
		glow: false,
		cursor: false,
		click: "none",
		stars: {
			density: .25,
			speed: .4,
			parallax: 0
		},
		meteors: false,
		grid: false,
		grain: .016
	},
	/** a tropical lagoon: turquoise and aqua water, sunlight dancing through it */
	lagoon: {
		theme: "light",
		palette: {
			dark: {
				background: "#010809",
				nebula: [
					"#03303a",
					"#06606b",
					"#2fe0c8",
					"#1f6fb3"
				],
				aurora: ["#3fffd8", "#3f9bff"],
				rays: "#9ff5ea",
				glow: "#4fe3d0",
				stars: [
					"#b5fff3",
					"#9fdcff",
					"#effffd"
				],
				spotlight: ["#4fe3d0", "#3f9bff"],
				lines: "#8ff0e3",
				meteor: "#e6fffb",
				grid: "rgba(79, 227, 208, 0.12)"
			},
			light: {
				background: "#effaf9",
				nebula: [
					"#818cf8",
					"#38bdf8",
					"#5eead4",
					"#2dd4bf"
				],
				aurora: ["#ffffff", "#67e8f9"],
				rays: "#ffffff",
				glow: "#6edbd0",
				stars: [
					"#ffffff",
					"#ffffff",
					"#dcfbf6"
				],
				spotlight: ["#99f6e4", "#a5f3fc"],
				lines: "#0d9488",
				meteor: "#0f766e",
				grid: "rgba(13, 148, 136, 0.1)"
			}
		},
		nebula: {
			intensity: 1,
			scale: .9,
			shimmer: 0
		},
		daylight: { bokeh: 1.4 },
		aurora: {
			intensity: 1,
			position: .8,
			curtains: 2,
			height: 2.2,
			waves: .5,
			streaks: .3,
			speed: .8
		},
		rays: {
			intensity: 1.7,
			spread: .9
		},
		stars: {
			speed: 1.4,
			flares: false,
			density: .8
		},
		meteors: false,
		grid: false
	},
	/** a petal opening: magenta and violet around a hot heart, cyan at its edges */
	iris: {
		theme: "light",
		palette: {
			dark: {
				background: "#08040f",
				nebula: [
					"#4a0f8c",
					"#b3127a",
					"#1260c9",
					"#ff5fa8"
				],
				mesh: [
					"#f51f8e",
					"#5a14d8",
					"#2640f0",
					"#5a0f78",
					"#128ee0",
					"#0c0426"
				],
				aurora: ["#ff6ac1", "#6a8bff"],
				rays: "#ffc2ec",
				glow: "#ff7ac8",
				stars: [
					"#ffc9ec",
					"#c2c9ff",
					"#ffffff"
				],
				spotlight: ["#ff7ac8", "#7a8bff"],
				lines: "#ffb8e6",
				meteor: "#fff0fa",
				grid: "rgba(255, 122, 200, 0.12)"
			},
			light: {
				background: "#8a5cff",
				nebula: [
					"#ff4fa3",
					"#8a3cff",
					"#3d7bff",
					"#ff8ad0"
				],
				mesh: [
					"#ff3f95",
					"#a43dff",
					"#4b5bff",
					"#ff86c8",
					"#38c6ff",
					"#6a3dff"
				],
				aurora: ["#ff9ad6", "#8fd2ff"],
				rays: "#ffffff",
				glow: "#ffc2e6",
				stars: [
					"#ffffff",
					"#ffffff",
					"#ffe0f3"
				],
				spotlight: ["#ffc2e6", "#c2d4ff"],
				lines: "#ffffff",
				meteor: "#ffffff",
				grid: "rgba(255, 255, 255, 0.22)"
			}
		},
		nebula: false,
		mesh: {
			layout: "bloom",
			silk: .7,
			flow: 1.3
		},
		daylight: {
			contrast: .35,
			sheen: .15,
			bokeh: 0
		},
		aurora: false,
		rays: false,
		glow: { intensity: .4 },
		stars: { density: .6 },
		meteors: { frequency: .6 },
		grid: false,
		grain: .016
	},
	/** morning on the ice: white light, pale blue, lilac and a breath of rose */
	polar: {
		theme: "light",
		palette: {
			dark: {
				background: "#040711",
				nebula: [
					"#16306e",
					"#2a4fb5",
					"#5a6fd4",
					"#7a4fb0"
				],
				mesh: [
					"#4a8cff",
					"#2a2f9a",
					"#142058",
					"#8a4ed0",
					"#22a0d8",
					"#090f28"
				],
				aurora: ["#8fe9ff", "#b79bff"],
				rays: "#cfe6ff",
				glow: "#9fc8ff",
				stars: [
					"#d6ecff",
					"#e2d6ff",
					"#ffffff"
				],
				spotlight: ["#9fc8ff", "#b79bff"],
				lines: "#c2dcff",
				meteor: "#f2f8ff",
				grid: "rgba(159, 200, 255, 0.12)"
			},
			light: {
				background: "#eef4ff",
				nebula: [
					"#a9ccff",
					"#c4b8ff",
					"#ffffff",
					"#ffc9e0"
				],
				mesh: [
					"#8fc2ff",
					"#f4f8ff",
					"#b9a8ff",
					"#ffc4dd",
					"#d9ecff",
					"#a6e3f5"
				],
				aurora: ["#b8f0ff", "#d6c8ff"],
				rays: "#ffffff",
				glow: "#ffffff",
				stars: [
					"#ffffff",
					"#ffffff",
					"#eaf2ff"
				],
				spotlight: ["#ffffff", "#d6e4ff"],
				lines: "#5b7bd6",
				meteor: "#5b7bd6",
				grid: "rgba(91, 123, 214, 0.14)"
			}
		},
		nebula: false,
		mesh: {
			layout: "corners",
			softness: .95,
			silk: .8
		},
		daylight: {
			contrast: .5,
			sheen: .3,
			bokeh: 0
		},
		aurora: false,
		rays: false,
		glow: { intensity: .4 },
		stars: { density: .6 },
		meteors: { frequency: .5 },
		grid: false,
		grain: .012
	}
};
const presetNames = Object.keys(presets);
// src/options.ts
/** clicks on these never trigger the click effect */
const DEFAULT_CLICK_IGNORE = "a, button, input, select, textarea, label, summary, [role=\"button\"], [role=\"link\"], [contenteditable]:not([contenteditable=\"false\"]), [data-deep-sky-ignore]";
const qualities = {
	low: {
		scale: .35,
		minScale: .2,
		fps: 24,
		maxDpr: 1,
		adaptive: true
	},
	medium: {
		scale: .5,
		minScale: .2,
		fps: 30,
		maxDpr: 1.5,
		adaptive: true
	},
	high: {
		scale: .75,
		minScale: .3,
		fps: 60,
		maxDpr: 2,
		adaptive: true
	},
	ultra: {
		scale: 1,
		minScale: .4,
		fps: 60,
		maxDpr: 2,
		adaptive: false
	}
};
/** values used when neither the options nor the preset set them */
const defaults = {
	theme: "dark",
	speed: 1,
	animate: "auto",
	intro: true,
	nebula: {
		enabled: true,
		intensity: 1,
		scale: 1,
		shimmer: .22
	},
	mesh: {
		enabled: false,
		intensity: 1,
		layout: "diagonal",
		softness: 1,
		drift: 1,
		flow: 1,
		silk: .5,
		depth: 1
	},
	sun: {
		enabled: false,
		intensity: 1,
		x: .5,
		y: .6,
		size: .24,
		halo: 1,
		birds: 0
	},
	clouds: {
		enabled: false,
		intensity: .9,
		cover: .5,
		scale: 1,
		speed: 1,
		towers: 1,
		ripples: .3,
		puffs: .5
	},
	sea: {
		enabled: false,
		level: .26,
		waves: 1,
		glints: 1
	},
	daylight: {
		enabled: true,
		contrast: 1,
		sheen: 1,
		bokeh: 1,
		split: 0
	},
	aurora: {
		enabled: true,
		intensity: 1,
		position: .7,
		height: 1,
		speed: 1,
		waves: 1,
		curtains: 3,
		streaks: 1,
		tilt: 0,
		edge: 1
	},
	rays: {
		enabled: true,
		intensity: 1,
		spread: 1
	},
	glow: {
		enabled: true,
		intensity: 1,
		lens: 1
	},
	stars: {
		enabled: true,
		density: 1,
		size: 1,
		twinkle: 1,
		parallax: 1,
		flares: true,
		speed: 1
	},
	meteors: {
		enabled: true,
		frequency: 1
	},
	grid: {
		enabled: true,
		size: 64,
		speed: 1,
		height: .55,
		tilt: 64,
		opacity: .9
	},
	cursor: {
		enabled: true,
		spotlight: 1,
		spotlightRadius: 280,
		field: 1,
		fieldRadius: 170,
		constellations: true,
		linkDistance: 105
	},
	click: "shockwave",
	clickIgnore: DEFAULT_CLICK_IGNORE,
	grain: .02,
	vignette: .6,
	models: [],
	quality: "medium",
	worker: true,
	zIndex: -1,
	pauseWhenHidden: true,
	yieldToPage: true
};
/** a model's settings when neither it nor the preset sets them */
const modelDefaults = {
	material: "auto",
	color: null,
	anchor: null,
	x: .5,
	y: .5,
	size: .5,
	rotation: [
		0,
		0,
		0
	],
	spin: 18,
	float: 1,
	follow: .35,
	react: 1,
	morph: 0,
	glow: 1,
	rays: .6,
	opacity: 1,
	reveal: 1
};
/** where the colors of each mesh layout sit: x, y from the top, reach */
const meshLayouts = {
	diagonal: [
		{
			x: 0,
			y: .06,
			size: 1.05
		},
		{
			x: .14,
			y: .68,
			size: .95
		},
		{
			x: .46,
			y: .42,
			size: .75
		},
		{
			x: 1,
			y: .2,
			size: 1.05
		},
		{
			x: .86,
			y: 1.02,
			size: 1
		},
		{
			x: .66,
			y: .62,
			size: .75
		}
	],
	horizon: [
		{
			x: .24,
			y: 1.06,
			size: 1.05
		},
		{
			x: .82,
			y: 1,
			size: 1
		},
		{
			x: .3,
			y: .62,
			size: .9
		},
		{
			x: .82,
			y: .54,
			size: .9
		},
		{
			x: .2,
			y: .02,
			size: 1.1
		},
		{
			x: .8,
			y: -.02,
			size: 1.1
		}
	],
	coast: [
		{
			x: .22,
			y: .78,
			size: .85
		},
		{
			x: .82,
			y: .76,
			size: .85
		},
		{
			x: .18,
			y: .42,
			size: .85
		},
		{
			x: .84,
			y: .44,
			size: .85
		},
		{
			x: .2,
			y: -.06,
			size: 1.05
		},
		{
			x: .82,
			y: -.1,
			size: 1.05
		}
	],
	bloom: [
		{
			x: .5,
			y: .56,
			size: .85
		},
		{
			x: .16,
			y: .3,
			size: .95
		},
		{
			x: .84,
			y: .32,
			size: .95
		},
		{
			x: .1,
			y: 1,
			size: .95
		},
		{
			x: .9,
			y: 1,
			size: .95
		},
		{
			x: .5,
			y: -.06,
			size: .9
		}
	],
	corners: [
		{
			x: 0,
			y: 0,
			size: 1.05
		},
		{
			x: 1,
			y: .04,
			size: 1.05
		},
		{
			x: 1,
			y: 1,
			size: 1.05
		},
		{
			x: 0,
			y: .96,
			size: 1.05
		},
		{
			x: .36,
			y: .5,
			size: .8
		},
		{
			x: .68,
			y: .48,
			size: .8
		}
	]
};
/** the colors of a palette's mesh */
function meshColors(p) {
	return p.mesh && p.mesh.length > 1 ? p.mesh.slice(0, 6) : [
		p.nebula[0],
		p.nebula[1],
		p.nebula[2],
		p.nebula[3],
		p.aurora[0],
		p.aurora[1]
	];
}
function resolveModels(value) {
	if (!value) return [];
	return (Array.isArray(value) ? value : [value]).map((m) => typeof m === "string" ? { src: m } : m).filter((m) => m && m.src !== void 0 && m.src !== null && m.src !== "").map((m) => {
		const out = {
			...modelDefaults,
			...defined(m),
			src: m.src
		};
		out.rotation = [
			0,
			1,
			2
		].map((i) => m.rotation?.[i] ?? 0);
		return out;
	});
}
const bufferIds = /* @__PURE__ */ new WeakMap();
let nextBuffer = 1;
/** identifies a model's source across updates: built-in shapes, URLs, buffers */
function modelKey(src) {
	if (src instanceof ArrayBuffer) {
		let id = bufferIds.get(src);
		if (id === void 0) bufferIds.set(src, id = nextBuffer++);
		return `buf:${id}`;
	}
	const s = String(src);
	return SHAPES.includes(s) ? `shape:${s}` : `url:${s}`;
}
const isPlain = (v) => Object.prototype.toString.call(v) === "[object Object]";
/** drops undefined values so that spreading never erases a default */
function defined(value) {
	const out = {};
	if (value) {
		for (const [k, v] of Object.entries(value)) if (v !== void 0) out[k] = v;
	}
	return out;
}
/** a layer: `false` hides it, `true` shows it, an object shows it with tweaks */
function layer(base, ...values) {
	const out = { ...base };
	for (const value of values) {
		if (value === void 0) continue;
		if (typeof value === "boolean") out.enabled = value;
		else {
			Object.assign(out, defined(value));
			if (value.enabled === void 0) out.enabled = true;
		}
	}
	return out;
}
/** a palette with overrides; tuples merge item by item, so `nebula: [, '#f0f']` works */
function palette(base, override) {
	const out = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, Array.isArray(v) ? [...v] : v]));
	for (const [key, value] of Object.entries(defined(override))) {
		const prev = out[key];
		const size = key === "mesh" && Array.isArray(value) ? Math.max(value.length, Array.isArray(prev) ? prev.length : 0) : 0;
		if (size && Array.isArray(prev)) while (prev.length < size) prev.push(value[prev.length]);
		out[key] = Array.isArray(prev) && Array.isArray(value) ? prev.map((c, i) => value[i] ?? c) : value;
	}
	return out;
}
/** presets that were removed, and the one that comes closest */
const renamedPresets = {
	graphite: "cosmos",
	daybreak: "sunset",
	horizon: "mango",
	mirage: "lagoon",
	flamingo: "mango",
	blossom: "iris",
	porcelain: "polar"
};
/** a preset by name; a removed one gives its closest, an unknown one cosmos */
function presetName(name) {
	if (!name) return "cosmos";
	if (name in presets) return name;
	return renamedPresets[name] ?? "cosmos";
}
function getPreset(preset) {
	if (preset && typeof preset === "object") return preset;
	return presets[presetName(preset)];
}
/** Applies the preset and every default: the full, explicit version of some options */
function normalizeOptions(options = {}) {
	const preset = getPreset(options.preset);
	const quality = options.quality ?? preset.quality ?? defaults.quality;
	return {
		preset: typeof options.preset === "object" ? void 0 : presetName(options.preset),
		theme: options.theme ?? preset.theme ?? defaults.theme,
		palette: {
			dark: palette(preset.palette.dark, options.palette?.dark),
			light: palette(preset.palette.light, options.palette?.light)
		},
		speed: options.speed ?? preset.speed ?? defaults.speed,
		animate: options.animate ?? preset.animate ?? defaults.animate,
		intro: options.intro ?? preset.intro ?? defaults.intro,
		nebula: layer({ ...defaults.nebula }, preset.nebula, options.nebula),
		mesh: layer({ ...defaults.mesh }, preset.mesh, options.mesh),
		sun: layer({ ...defaults.sun }, preset.sun, options.sun),
		clouds: layer({ ...defaults.clouds }, preset.clouds, options.clouds),
		sea: layer({ ...defaults.sea }, preset.sea, options.sea),
		daylight: layer({ ...defaults.daylight }, preset.daylight, options.daylight),
		aurora: layer({ ...defaults.aurora }, preset.aurora, options.aurora),
		rays: layer({ ...defaults.rays }, preset.rays, options.rays),
		glow: layer({ ...defaults.glow }, preset.glow, options.glow),
		stars: layer({ ...defaults.stars }, preset.stars, options.stars),
		meteors: layer({ ...defaults.meteors }, preset.meteors, options.meteors),
		grid: layer({ ...defaults.grid }, preset.grid, options.grid),
		cursor: layer({ ...defaults.cursor }, preset.cursor, options.cursor),
		click: options.click ?? preset.click ?? defaults.click,
		clickIgnore: options.clickIgnore ?? preset.clickIgnore ?? defaults.clickIgnore,
		grain: options.grain ?? preset.grain ?? defaults.grain,
		vignette: options.vignette ?? preset.vignette ?? defaults.vignette,
		models: resolveModels(options.models ?? preset.models),
		quality: typeof quality === "string" ? { ...qualities[quality] ?? qualities.medium } : {
			...qualities.medium,
			...defined(quality)
		},
		worker: options.worker ?? defaults.worker,
		fixed: options.fixed ?? preset.fixed,
		zIndex: options.zIndex ?? preset.zIndex ?? defaults.zIndex,
		pauseWhenHidden: options.pauseWhenHidden ?? preset.pauseWhenHidden ?? defaults.pauseWhenHidden,
		yieldToPage: options.yieldToPage ?? preset.yieldToPage ?? defaults.yieldToPage
	};
}
/** `a` updated with `b`: layer objects and palettes merge, everything else is replaced */
function mergeOptions(a, b) {
	const out = { ...a };
	for (const [key, value] of Object.entries(b)) {
		if (value === void 0) continue;
		const prev = out[key];
		if (key === "palette" && isPlain(prev) && isPlain(value)) {
			const p = prev;
			const v = value;
			out[key] = {
				dark: {
					...p.dark,
					...v.dark
				},
				light: {
					...p.light,
					...v.light
				}
			};
		} else if (key !== "preset" && isPlain(prev) && isPlain(value)) out[key] = {
			...prev,
			...value
		};
		else out[key] = value;
	}
	return out;
}
const clamp = (v, min, max) => Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
/**
* Where an anchored model goes in the sky: its `x`, `y` and `size` are relative to the anchor's
* box, the result to the sky's. An anchor without a size (display: none…) hides the model.
*/
function anchorPlace(anchor, sky, m) {
	return [
		clamp((anchor.left + m.x * anchor.width - sky.left) / sky.width, -2, 3),
		clamp((anchor.top + m.y * anchor.height - sky.top) / sky.height, -2, 3),
		anchor.width && anchor.height ? clamp(m.size * anchor.height / sky.height, .01, 4) : 0
	];
}
const rgb = (color) => {
	const [r, g, b] = parseColor(color);
	return [
		r,
		g,
		b
	];
};
function enginePalette(p) {
	return {
		background: rgb(p.background),
		nebula: [
			rgb(p.nebula[0]),
			rgb(p.nebula[1]),
			rgb(p.nebula[2]),
			rgb(p.nebula[3])
		],
		aurora: [rgb(p.aurora[0]), rgb(p.aurora[1])],
		mesh: Array.from({ length: 6 }, (_, i) => toOklab(parseColor(meshColors(p)[i] ?? p.background))),
		meshBase: toOklab(parseColor(p.background)),
		sun: rgb(p.sun ?? p.glow),
		clouds: [rgb(p.clouds?.[0] ?? p.nebula[2]), rgb(p.clouds?.[1] ?? p.nebula[0])],
		rays: rgb(p.rays),
		glow: rgb(p.glow),
		stars: [
			rgb(p.stars[0]),
			rgb(p.stars[1]),
			rgb(p.stars[2])
		],
		spotlight: [rgb(p.spotlight[0]), rgb(p.spotlight[1])],
		lines: rgb(p.lines),
		meteor: rgb(p.meteor),
		grid: parseColor(p.grid)
	};
}
/** what the engine needs: parsed colors, clamped numbers, 0 for disabled layers */
function toEngineConfig(r) {
	const on = (enabled, value) => enabled ? value : 0;
	const layout = Array.isArray(r.mesh.layout) ? r.mesh.layout : meshLayouts[r.mesh.layout] ?? meshLayouts.diagonal;
	const points = Math.min(6, layout.length, Math.max(meshColors(r.palette.dark).length, meshColors(r.palette.light).length));
	return {
		palettes: {
			dark: enginePalette(r.palette.dark),
			light: enginePalette(r.palette.light)
		},
		speed: clamp(r.speed, 0, 10),
		intro: r.intro,
		nebula: on(r.nebula.enabled, clamp(r.nebula.intensity, 0, 4)),
		nebulaScale: clamp(r.nebula.scale, .1, 10),
		shimmer: clamp(r.nebula.shimmer, 0, 1),
		mesh: [
			on(r.mesh.enabled && points > 0, clamp(r.mesh.intensity, 0, 1)),
			clamp(r.mesh.softness, .3, 3),
			clamp(r.mesh.drift, 0, 3),
			clamp(r.mesh.flow, 0, 3),
			clamp(r.mesh.silk, 0, 2),
			clamp(r.mesh.depth, 0, 3)
		],
		meshPoints: Array.from({ length: 6 }, (_, i) => i < points ? [
			clamp(layout[i].x, -1, 2),
			1 - clamp(layout[i].y, -1, 2),
			clamp(layout[i].size ?? 1, .2, 3),
			1
		] : [
			0,
			0,
			1,
			0
		]).flat(),
		sun: [
			clamp(r.sun.x, -.5, 1.5),
			1 - clamp(r.sun.y, -.5, 1.5),
			clamp(r.sun.size, .02, 1) / 2,
			on(r.sun.enabled, clamp(r.sun.intensity, 0, 2)),
			clamp(r.sun.halo, 0, 3)
		],
		clouds: [
			on(r.clouds.enabled, clamp(r.clouds.intensity, 0, 1)),
			clamp(r.clouds.cover, 0, 1),
			clamp(r.clouds.scale, .2, 4),
			clamp(r.clouds.speed, 0, 5)
		],
		towers: clamp(r.clouds.towers, 0, 2),
		cloudKinds: [clamp(r.clouds.ripples, 0, 1), clamp(r.clouds.puffs, 0, 1)],
		birds: on(r.sun.enabled, Math.round(clamp(r.sun.birds, 0, 12))),
		sea: [
			on(r.sea.enabled, clamp(r.sea.level, .05, .8)),
			clamp(r.sea.waves, 0, 3),
			clamp(r.sea.glints, 0, 3)
		],
		daylight: [
			on(r.daylight.enabled, clamp(r.daylight.contrast, 0, 2)),
			on(r.daylight.enabled, clamp(r.daylight.sheen, 0, 2)),
			on(r.daylight.enabled, clamp(r.daylight.bokeh, 0, 2)),
			on(r.daylight.enabled, clamp(r.daylight.split, 0, 1))
		],
		aurora: on(r.aurora.enabled, clamp(r.aurora.intensity, 0, 4)),
		auroraPosition: clamp(r.aurora.position, -.2, 1.2),
		auroraShape: [
			clamp(r.aurora.height, .2, 4),
			clamp(r.aurora.speed, 0, 5),
			clamp(r.aurora.waves, 0, 3),
			clamp(r.aurora.streaks, 0, 1)
		],
		auroraForm: [
			Math.round(clamp(r.aurora.curtains, 1, 5)),
			clamp(r.aurora.tilt, -1, 1),
			clamp(r.aurora.edge, .2, 3)
		],
		rays: on(r.rays.enabled, clamp(r.rays.intensity, 0, 4)),
		raysSpread: clamp(r.rays.spread, .1, 5),
		glow: on(r.glow.enabled, clamp(r.glow.intensity, 0, 4)),
		lens: on(r.glow.enabled, clamp(r.glow.lens, 0, 4)),
		grain: clamp(r.grain, 0, .3),
		vignette: clamp(r.vignette, 0, 1.5),
		stars: on(r.stars.enabled, clamp(r.stars.density, 0, 4)),
		starSize: clamp(r.stars.size, .1, 5),
		twinkle: clamp(r.stars.twinkle, 0, 1),
		parallax: clamp(r.stars.parallax, 0, 5),
		flares: r.stars.flares,
		starSpeed: clamp(r.stars.speed, 0, 10),
		meteors: on(r.meteors.enabled, clamp(r.meteors.frequency, 0, 10)),
		spotlight: on(r.cursor.enabled, clamp(r.cursor.spotlight, 0, 3)),
		spotlightRadius: clamp(r.cursor.spotlightRadius, 20, 2e3),
		field: on(r.cursor.enabled, clamp(r.cursor.field, 0, 5)),
		fieldRadius: clamp(r.cursor.fieldRadius, 20, 1e3),
		constellations: r.cursor.enabled && r.cursor.constellations,
		linkDistance: clamp(r.cursor.linkDistance, 10, 500),
		grid: on(r.grid.enabled, clamp(r.grid.opacity, 0, 1)),
		gridSize: clamp(r.grid.size, 8, 400),
		gridSpeed: clamp(r.grid.speed, 0, 10),
		gridHeight: clamp(r.grid.height, .05, 1),
		gridTilt: clamp(r.grid.tilt, 0, 85),
		models: r.models.map((m) => ({
			key: modelKey(m.src),
			material: Math.max(0, MATERIALS.indexOf(m.material)),
			color: m.color ? rgb(m.color) : null,
			x: clamp(m.x, -1, 2),
			y: clamp(m.y, -1, 2),
			size: clamp(m.size, .01, 4),
			rotation: m.rotation.map((d) => clamp(d, -36e3, 36e3) * Math.PI / 180),
			spin: clamp(m.spin, -3600, 3600) * Math.PI / 180,
			float: clamp(m.float, 0, 5),
			follow: clamp(m.follow, 0, 2),
			react: clamp(m.react, 0, 5),
			morph: clamp(m.morph, 0, 2),
			glow: clamp(m.glow, 0, 3),
			rays: clamp(m.rays, 0, 3),
			opacity: clamp(m.opacity, 0, 1),
			reveal: clamp(m.reveal, 0, 1)
		})),
		click: r.click,
		scale: clamp(r.quality.scale, .1, 2),
		minScale: clamp(Math.min(r.quality.minScale, r.quality.scale), .05, 2),
		fps: clamp(r.quality.fps, 1, 240),
		adaptive: r.quality.adaptive
	};
}
// src/deep-sky.ts
const LAYER = {
	position: "absolute",
	inset: "0",
	width: "100%",
	height: "100%",
	display: "block"
};
/**
* Mounts a deep-sky background inside `container`, behind its content.
*
* ```ts
* const sky = createDeepSky(document.body, { preset: 'ember' });
* sky.set({ theme: 'light' });
* ```
*/
function createDeepSky(container, options = {}) {
	return mountDeepSky(container, options, {});
}
/** @internal */
function mountDeepSky(container, options, ctx) {
	if (typeof window === "undefined") throw new Error("[deep-sky] createDeepSky() needs a browser: call it after mount.");
	const doc = container.ownerDocument;
	const win = doc.defaultView ?? window;
	const isPage = container === doc.body || container === doc.documentElement;
	const scope = ctx.scope === void 0 ? container : ctx.scope;
	let opts = options;
	let r = normalizeOptions(opts);
	const restore = [];
	const setStyle = (el, prop, value) => {
		const prev = el.style.getPropertyValue(prop);
		const priority = el.style.getPropertyPriority(prop);
		el.style.setProperty(prop, value);
		restore.push(() => el.style.setProperty(prop, prev, priority));
	};
	if (ctx.adjust !== false) {
		const cs = win.getComputedStyle(container);
		if (!isPage && cs.position === "static") setStyle(container, "position", "relative");
		if (cs.isolation !== "isolate") setStyle(container, "isolation", "isolate");
	}
	const el = (tag, css) => {
		const node = doc.createElement(tag);
		for (const [k, v] of Object.entries(css)) node.style.setProperty(k, v);
		return node;
	};
	const newGlCanvas = () => el("canvas", {
		...LAYER,
		opacity: "0",
		transition: r.intro ? "opacity 1.2s ease-out" : "none"
	});
	const root = el("div", {
		inset: "0",
		overflow: "hidden",
		"pointer-events": "none",
		"user-select": "none",
		contain: "strict",
		transition: "background-color 0.6s ease"
	});
	root.setAttribute("aria-hidden", "true");
	root.setAttribute("data-deep-sky", "");
	let glCanvas = newGlCanvas();
	let fxCanvas = el("canvas", LAYER);
	root.append(glCanvas, fxCanvas);
	(ctx.layerParent ?? (container === doc.documentElement ? doc.body : container)).prepend(root);
	const mqDark = win.matchMedia("(prefers-color-scheme: dark)");
	const mqReduce = win.matchMedia("(prefers-reduced-motion: reduce)");
	let paused = false;
	let destroyed = false;
	let mode = "pending";
	let link = null;
	let blobUrl = null;
	let size = null;
	let rect = {
		left: 0,
		top: 0,
		width: 0,
		height: 0
	};
	let inView = true;
	let pageVisible = doc.visibilityState !== "hidden";
	let pointerInside = false;
	let fallback = null;
	let fallbackAnim = null;
	let resolveReady;
	const ready = new Promise((resolve) => resolveReady = resolve);
	const isDark = () => r.theme === "auto" ? mqDark.matches : r.theme === "dark";
	const isAnimated = () => !paused && (r.animate === "auto" ? !mqReduce.matches : r.animate !== false);
	const isVisible = () => !r.pauseWhenHidden || inView && pageVisible;
	const send = (msg) => link?.send(msg);
	const init = () => ({
		config: engineConfig(),
		dark: isDark(),
		animated: isAnimated(),
		stats: !!opts.onStats
	});
	const onEvent = (e) => {
		if (destroyed) return;
		if (e.type === "ready") {
			glCanvas.style.opacity = "1";
			resolveReady();
		} else if (e.type === "glFailed") {
			if (mode === "worker") toMainThread("WebGL is not available in workers");
			else showCss("WebGL is not available");
		} else if (e.type === "stats") {
			const { type: _, ...stats } = e;
			opts.onStats?.({
				...stats,
				mode
			});
		} else if (e.type === "modelError") modelError(e.key, e.message);
	};
	/** the engine starts from scratch: send the current size and visibility */
	const afterLink = () => {
		if (size) send({
			type: "resize",
			...size
		});
		send({
			type: "visible",
			on: isVisible()
		});
		lastPlaces = "";
		syncModels();
	};
	const anchored = () => r.models.some((m) => m.anchor);
	/** x, y and size of each model in the layer, from its anchor's box (NaN: not anchored) */
	const places = () => {
		measure();
		return r.models.flatMap((m) => {
			const target = typeof m.anchor === "string" ? doc.querySelector(m.anchor) : m.anchor;
			return target && rect.width && rect.height ? anchorPlace(target.getBoundingClientRect(), rect, m) : [
				NaN,
				NaN,
				NaN
			];
		});
	};
	const engineConfig = () => {
		const config = toEngineConfig(r);
		if (!anchored()) return config;
		const p = places();
		config.models.forEach((m, i) => {
			if (Number.isFinite(p[i * 3])) [m.x, m.y, m.size] = p.slice(i * 3, i * 3 + 3);
		});
		return config;
	};
	let anchorFrame = 0;
	let lastPlaces = "";
	const followAnchors = () => {
		anchorFrame = 0;
		if (destroyed || !anchored()) return;
		anchorFrame = win.requestAnimationFrame(followAnchors);
		const p = places();
		const key = p.map((v) => v.toFixed(4)).join();
		if (key === lastPlaces) return;
		lastPlaces = key;
		send({
			type: "modelPlaces",
			places: p
		});
	};
	const watchAnchors = () => {
		if (!anchorFrame && anchored()) anchorFrame = win.requestAnimationFrame(followAnchors);
	};
	let modelCanvas = null;
	/** the link the 3D layer is attached to, and when it is ready */
	let modelLink = null;
	let modelsReady = Promise.resolve(false);
	/** model files already sent to the engine */
	const sentModels = /* @__PURE__ */ new Set();
	const modelError = (key, message) => {
		const src = key === "*" ? "*" : r.models.find((m) => modelKey(m.src) === key)?.src ?? key;
		console.warn(`[deep-sky] ${src === "*" ? "3D layer" : `model ${String(src)}`}: ${message}`);
		opts.onModelError?.(src, message);
	};
	/** starts the 3D layer the first time models show up, then sends the files it lacks */
	const syncModels = async () => {
		const current = link;
		if (!r.models.length || !current || mode === "css") return;
		if (modelLink !== current) {
			modelLink = current;
			sentModels.clear();
			const canvas = el("canvas", LAYER);
			if (modelCanvas) modelCanvas.replaceWith(canvas);
			else root.append(canvas);
			modelCanvas = canvas;
			modelsReady = current.attachModels(canvas).then(() => true, (e) => {
				modelError("*", e instanceof Error ? e.message : String(e));
				return false;
			});
		}
		if (!await modelsReady || link !== current || destroyed) return;
		const base = doc.baseURI;
		for (const m of r.models) {
			const key = modelKey(m.src);
			if (key.startsWith("shape:") || sentModels.has(key)) continue;
			sentModels.add(key);
			import("./load-D1_qetIu.js").then(({ loadAsset }) => loadAsset(m.src, base)).then(({ asset, transfer }) => {
				if (link === current) current.send({
					type: "modelData",
					key,
					asset
				}, transfer);
			}).catch((e) => modelError(key, e instanceof Error ? e.message : String(e)));
		}
	};
	const bootWorker = (spec) => {
		if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined" || !("transferControlToOffscreen" in glCanvas)) return Promise.resolve(null);
		return new Promise((resolve) => {
			let worker;
			try {
				if (spec === true) {
					blobUrl = URL.createObjectURL(new Blob([_virtual_deep_sky_worker_default], { type: "text/javascript" }));
					worker = new Worker(blobUrl, { name: "deep-sky" });
				} else worker = new Worker(spec, { name: "deep-sky" });
			} catch {
				resolve(null);
				return;
			}
			const done = (ok) => {
				clearTimeout(timer);
				worker.removeEventListener("message", onMessage);
				worker.removeEventListener("error", onError);
				if (!ok) worker.terminate();
				resolve(ok ? worker : null);
			};
			const onMessage = (e) => {
				if (e.data?.type === "boot") done(true);
			};
			const onError = (e) => {
				e.preventDefault();
				done(false);
			};
			const timer = setTimeout(() => done(false), 5e3);
			worker.addEventListener("message", onMessage);
			worker.addEventListener("error", onError);
		});
	};
	const start = async () => {
		const worker = r.worker === false ? null : await bootWorker(r.worker);
		if (blobUrl) {
			URL.revokeObjectURL(blobUrl);
			blobUrl = null;
		}
		if (destroyed) {
			worker?.terminate();
			return;
		}
		if (!worker) {
			if (r.worker !== false) opts.onFallback?.("main-thread", "Web Workers or OffscreenCanvas are not available");
			await startMainThread();
			return;
		}
		const gl = glCanvas.transferControlToOffscreen();
		const fx = fxCanvas.transferControlToOffscreen();
		worker.addEventListener("message", (e) => onEvent(e.data));
		worker.addEventListener("error", () => toMainThread("the worker crashed"));
		link = {
			send: (msg, transfer = []) => worker.postMessage(msg, transfer),
			attachModels: async (canvas) => {
				const { modelsWorker } = await import("./code-BSK5cAwt.js");
				const off = canvas.transferControlToOffscreen();
				const init = {
					type: "modelsInit",
					canvas: off,
					code: modelsWorker
				};
				worker.postMessage(init, [off]);
			},
			destroy: () => worker.terminate()
		};
		mode = "worker";
		const msg = {
			type: "init",
			gl,
			fx,
			...init()
		};
		worker.postMessage(msg, [gl, fx]);
		afterLink();
	};
	const startMainThread = async () => {
		const { Engine } = await import("./engine-CViC2oX7.js");
		if (destroyed) return;
		mode = "main-thread";
		const engine = new Engine(glCanvas, fxCanvas, onEvent, init());
		link = {
			send: (msg) => engine.handle(msg),
			attachModels: async (canvas) => {
				const { ModelLayer } = await import("./layer-CuBkUYIu.js");
				engine.attachModels(new ModelLayer(canvas, onEvent));
			},
			destroy: () => engine.destroy()
		};
		afterLink();
	};
	/** canvases already transferred to the worker can't come back: swap in new ones */
	const toMainThread = (reason) => {
		if (destroyed || mode !== "worker") return;
		link?.destroy();
		link = null;
		mode = "pending";
		const gl = newGlCanvas();
		const fx = el("canvas", LAYER);
		glCanvas.replaceWith(gl);
		fxCanvas.replaceWith(fx);
		glCanvas = gl;
		fxCanvas = fx;
		opts.onFallback?.("main-thread", reason);
		startMainThread();
	};
	/** no WebGL at all: soft CSS halos instead of the shader (particles keep running) */
	const showCss = (reason) => {
		if (mode === "css") return;
		mode = "css";
		glCanvas.style.display = "none";
		fallback = el("div", {
			position: "absolute",
			inset: "-20%",
			filter: "blur(40px)"
		});
		root.prepend(fallback);
		if (typeof fallback.animate === "function") fallbackAnim = fallback.animate([{ transform: "none" }, { transform: "translate(6%, 4%) rotate(8deg)" }], {
			duration: 24e3,
			iterations: Infinity,
			direction: "alternate",
			easing: "ease-in-out"
		});
		applyDom();
		resolveReady();
		opts.onFallback?.("css", reason);
	};
	const applyDom = () => {
		const p = isDark() ? r.palette.dark : r.palette.light;
		root.style.position = r.fixed ?? isPage ? "fixed" : "absolute";
		root.style.zIndex = String(r.zIndex);
		root.style.backgroundColor = p.background;
		const layout = Array.isArray(r.mesh.layout) ? r.mesh.layout : meshLayouts[r.mesh.layout] ?? meshLayouts.diagonal;
		const mesh = r.mesh.enabled ? meshColors(p).map((color, i) => {
			const { x, y, size = 1 } = layout[i] ?? {};
			return x === void 0 || y === void 0 ? "" : `radial-gradient(${size * 60}% ${size * 60}% at ${x * 100}% ${y * 100}%, ${toRgba(color)}, transparent 75%)`;
		}).filter(Boolean).join(", ") : "";
		root.style.backgroundImage = mesh;
		if (fallback) {
			const [a, b, c] = p.nebula;
			fallback.style.background = mesh || `radial-gradient(40% 40% at 20% 15%, ${toRgba(a, .35)}, transparent 70%), radial-gradient(35% 35% at 85% 45%, ${toRgba(b, .3)}, transparent 70%), radial-gradient(35% 35% at 45% 95%, ${toRgba(c, .22)}, transparent 70%)`;
			if (isAnimated()) fallbackAnim?.play();
			else fallbackAnim?.pause();
		}
	};
	const measure = () => {
		const b = root.getBoundingClientRect();
		rect = {
			left: b.left,
			top: b.top,
			width: b.width,
			height: b.height
		};
	};
	const resize = () => {
		measure();
		const dpr = Math.min(r.quality.maxDpr, win.devicePixelRatio || 1);
		if (size && size.w === rect.width && size.h === rect.height && size.dpr === dpr) return;
		size = {
			w: rect.width,
			h: rect.height,
			dpr
		};
		send({
			type: "resize",
			...size
		});
	};
	const resizeObserver = new ResizeObserver(resize);
	resizeObserver.observe(root);
	let dprQuery = null;
	const onDpr = () => {
		resize();
		watchDpr();
	};
	const watchDpr = () => {
		dprQuery?.removeEventListener("change", onDpr);
		dprQuery = win.matchMedia(`(resolution: ${win.devicePixelRatio || 1}dppx)`);
		dprQuery.addEventListener("change", onDpr);
	};
	watchDpr();
	let scrollFrame = 0;
	const onScroll = () => {
		if (scrollFrame) return;
		scrollFrame = win.requestAnimationFrame(() => {
			scrollFrame = 0;
			measure();
		});
	};
	const inRect = (x, y) => x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
	const onMove = (e) => {
		if (!r.cursor.enabled) return;
		const x = e.clientX - rect.left;
		const y = e.clientY - rect.top;
		const inside = inRect(x, y);
		if (inside) send({
			type: "pointer",
			x,
			y,
			inside: true
		});
		else if (pointerInside) send({
			type: "pointer",
			x: 0,
			y: 0,
			inside: false
		});
		pointerInside = inside;
	};
	const onLeave = () => {
		if (!pointerInside) return;
		pointerInside = false;
		send({
			type: "pointer",
			x: 0,
			y: 0,
			inside: false
		});
	};
	const onUp = (e) => {
		if (e.pointerType === "touch") onLeave();
	};
	const ignored = (target) => {
		try {
			return !!r.clickIgnore && !!target.closest(r.clickIgnore);
		} catch {
			return false;
		}
	};
	const onDown = (e) => {
		if (r.click === "none" || !e.isPrimary || e.button > 0) return;
		const x = e.clientX - rect.left;
		const y = e.clientY - rect.top;
		if (!inRect(x, y)) return;
		const target = e.target;
		if (target?.closest) {
			if (ignored(target)) return;
			if (!isPage && scope && !scope.contains(target)) return;
		}
		send({
			type: "click",
			x,
			y
		});
	};
	const sendState = () => {
		send({
			type: "visible",
			on: isVisible()
		});
	};
	const intersection = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
		inView = entries[entries.length - 1].isIntersecting;
		sendState();
	});
	intersection?.observe(root);
	const onVisibility = () => {
		pageVisible = doc.visibilityState !== "hidden";
		sendState();
	};
	const onScheme = () => {
		if (r.theme !== "auto") return;
		send({
			type: "theme",
			dark: isDark()
		});
		applyDom();
	};
	const onMotion = () => {
		if (r.animate !== "auto") return;
		send({
			type: "animated",
			on: isAnimated()
		});
		applyDom();
	};
	let longTasks = null;
	const watchLongTasks = () => {
		if (!r.yieldToPage) {
			longTasks?.disconnect();
			longTasks = null;
			return;
		}
		if (longTasks || typeof PerformanceObserver === "undefined" || !PerformanceObserver.supportedEntryTypes?.includes("longtask")) return;
		let lastBusy = 0;
		longTasks = new PerformanceObserver(() => {
			const now = performance.now();
			if (now - lastBusy < 500) return;
			lastBusy = now;
			send({ type: "busy" });
		});
		longTasks.observe({ type: "longtask" });
	};
	const listeners = [
		[
			win,
			"pointermove",
			onMove,
			{ passive: true }
		],
		[
			win,
			"pointerdown",
			onDown,
			{ passive: true }
		],
		[
			win,
			"pointerup",
			onUp,
			{ passive: true }
		],
		[
			win,
			"pointercancel",
			onUp,
			{ passive: true }
		],
		[
			win,
			"blur",
			onLeave
		],
		[
			win,
			"scroll",
			onScroll,
			{
				passive: true,
				capture: true
			}
		],
		[
			doc.documentElement,
			"mouseleave",
			onLeave
		],
		[
			doc,
			"visibilitychange",
			onVisibility
		],
		[
			mqDark,
			"change",
			onScheme
		],
		[
			mqReduce,
			"change",
			onMotion
		]
	];
	for (const [target, type, fn, o] of listeners) target.addEventListener(type, fn, o);
	const set = (next, replace = false) => {
		if (destroyed) return;
		const hadStats = !!opts.onStats;
		const was = opts.preset;
		opts = replace ? { ...next } : mergeOptions(opts, next);
		r = normalizeOptions(opts);
		const morph = (opts.preset ?? "cosmos") !== (was ?? "cosmos");
		send({
			type: "config",
			config: engineConfig(),
			morph
		});
		lastPlaces = "";
		watchAnchors();
		send({
			type: "theme",
			dark: isDark()
		});
		send({
			type: "animated",
			on: isAnimated()
		});
		send({
			type: "visible",
			on: isVisible()
		});
		if (!!opts.onStats !== hadStats) send({
			type: "stats",
			on: !!opts.onStats
		});
		if (!r.cursor.enabled) onLeave();
		watchLongTasks();
		resize();
		applyDom();
		syncModels();
	};
	const setPaused = (value) => {
		paused = value;
		send({
			type: "animated",
			on: isAnimated()
		});
		applyDom();
	};
	const destroy = () => {
		if (destroyed) return;
		destroyed = true;
		link?.destroy();
		link = null;
		if (blobUrl) URL.revokeObjectURL(blobUrl);
		resizeObserver.disconnect();
		intersection?.disconnect();
		longTasks?.disconnect();
		dprQuery?.removeEventListener("change", onDpr);
		for (const [target, type, fn, o] of listeners) target.removeEventListener(type, fn, o);
		if (scrollFrame) win.cancelAnimationFrame(scrollFrame);
		if (anchorFrame) win.cancelAnimationFrame(anchorFrame);
		fallbackAnim?.cancel();
		root.remove();
		for (const undo of restore.reverse()) undo();
		resolveReady();
	};
	applyDom();
	watchLongTasks();
	watchAnchors();
	start();
	return {
		get element() {
			return root;
		},
		get mode() {
			return mode;
		},
		get options() {
			return opts;
		},
		ready,
		set,
		pulse: () => send({ type: "pulse" }),
		burst: (x, y, effect) => send({
			type: "click",
			x,
			y,
			effect: effect ?? (r.click === "ring" ? "ring" : "shockwave")
		}),
		play: () => setPaused(false),
		pause: () => setPaused(true),
		destroy
	};
}
export { mergeOptions as a, modelDefaults as c, renamedPresets as d, presetNames as f, SHAPES as h, defaults as i, normalizeOptions as l, MATERIALS as m, mountDeepSky as n, meshColors as o, presets as p, DEFAULT_CLICK_IGNORE as r, meshLayouts as s, createDeepSky as t, qualities as u };
