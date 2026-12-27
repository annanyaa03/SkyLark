// src/models/geometry.ts
const defaultMaterial = () => ({
	base: [
		1,
		1,
		1,
		1
	],
	metallic: 1,
	roughness: 1,
	emissive: [
		0,
		0,
		0
	],
	baseTex: -1,
	mrTex: -1,
	normalTex: -1,
	emissiveTex: -1,
	occlusionTex: -1,
	alphaMode: 0,
	alphaCutoff: .5
});
/** a polished white surface for the built-in shapes */
const shapeMaterial = () => ({
	...defaultMaterial(),
	metallic: 1,
	roughness: .12
});
const TAU = Math.PI * 2;
function mesh(positions, normals, uvs, indices) {
	return {
		positions: new Float32Array(positions),
		normals: new Float32Array(normals),
		uvs: uvs && new Float32Array(uvs),
		colors: null,
		indices: indices && new Uint32Array(indices),
		material: shapeMaterial()
	};
}
/** a parametric surface, (u, v) in [0, 1]², wrapped into a grid of quads */
function surface(segU, segV, at) {
	const pos = [];
	const nor = [];
	const uv = [];
	const idx = [];
	for (let j = 0; j <= segV; j++) for (let i = 0; i <= segU; i++) {
		const p = at(i / segU, j / segV);
		pos.push(p[0], p[1], p[2]);
		nor.push(p[3], p[4], p[5]);
		uv.push(i / segU, j / segV);
	}
	for (let j = 0; j < segV; j++) for (let i = 0; i < segU; i++) {
		const a = j * (segU + 1) + i;
		const b = a + segU + 1;
		idx.push(a, a + 1, b, a + 1, b + 1, b);
	}
	return orient(mesh(pos, nor, uv, idx));
}
/** flips the triangles whose winding disagrees with their vertex normals (front = counter-clockwise) */
function orient(m) {
	const { positions: p, normals: n, indices } = m;
	if (!indices) return m;
	for (let t = 0; t < indices.length; t += 3) {
		const [a, b, c] = [
			indices[t] * 3,
			indices[t + 1] * 3,
			indices[t + 2] * 3
		];
		const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
		const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
		const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
		if (fx * (n[a] + n[b] + n[c]) + fy * (n[a + 1] + n[b + 1] + n[c + 1]) + fz * (n[a + 2] + n[b + 2] + n[c + 2]) < 0) {
			indices[t + 1] = c / 3;
			indices[t + 2] = b / 3;
		}
	}
	return m;
}
/** faceted shape from a convex point hull given as triangles: flat normals pointing outwards */
function faceted(points, tris) {
	const pos = [];
	const nor = [];
	const center = [
		0,
		1,
		2
	].map((k) => points.reduce((s, p) => s + p[k], 0) / points.length);
	for (let [a, b, c] of tris) {
		let [pa, pb, pc] = [
			points[a],
			points[b],
			points[c]
		];
		const u = [
			pb[0] - pa[0],
			pb[1] - pa[1],
			pb[2] - pa[2]
		];
		const v = [
			pc[0] - pa[0],
			pc[1] - pa[1],
			pc[2] - pa[2]
		];
		let f = [
			u[1] * v[2] - u[2] * v[1],
			u[2] * v[0] - u[0] * v[2],
			u[0] * v[1] - u[1] * v[0]
		];
		const out = [
			0,
			1,
			2
		].map((k) => (pa[k] + pb[k] + pc[k]) / 3 - center[k]);
		if (f[0] * out[0] + f[1] * out[1] + f[2] * out[2] < 0) {
			[b, c] = [c, b];
			[pb, pc] = [pc, pb];
			f = f.map((x) => -x);
		}
		const l = Math.hypot(f[0], f[1], f[2]) || 1;
		for (const p of [
			pa,
			pb,
			pc
		]) {
			pos.push(p[0], p[1], p[2]);
			nor.push(f[0] / l, f[1] / l, f[2] / l);
		}
	}
	return mesh(pos, nor, null, null);
}
function sphere(radius, segU = 96, segV = 64) {
	return surface(segU, segV, (u, v) => {
		const th = u * TAU;
		const ph = v * Math.PI;
		const x = Math.sin(ph) * Math.cos(th);
		const y = Math.cos(ph);
		const z = Math.sin(ph) * Math.sin(th);
		return [
			x * radius,
			y * radius,
			z * radius,
			x,
			y,
			z
		];
	});
}
function torus(R, r, low) {
	return surface(low ? 32 : 128, low ? 12 : 48, (u, v) => {
		const th = u * TAU;
		const ph = v * TAU;
		const nx = Math.cos(ph) * Math.cos(th);
		const ny = Math.cos(ph) * Math.sin(th);
		const nz = Math.sin(ph);
		return [
			R * Math.cos(th) + r * nx,
			R * Math.sin(th) + r * ny,
			r * nz,
			nx,
			ny,
			nz
		];
	});
}
/** (2, 3) torus knot: a tube around the curve, framed like a ribbon that follows it */
function knot(low) {
	const P = 2;
	const Q = 3;
	const curve = (t) => {
		const r = .5 * (2 + Math.cos(Q * t));
		return [
			r * Math.cos(P * t),
			r * Math.sin(P * t),
			.5 * Math.sin(Q * t)
		];
	};
	const tube = .26;
	return surface(low ? 128 : 320, low ? 8 : 40, (u, v) => {
		const t = u * TAU;
		const p1 = curve(t);
		const p2 = curve(t + .01);
		const T = [
			p2[0] - p1[0],
			p2[1] - p1[1],
			p2[2] - p1[2]
		];
		let N = [
			p2[0] + p1[0],
			p2[1] + p1[1],
			p2[2] + p1[2]
		];
		const B = [
			T[1] * N[2] - T[2] * N[1],
			T[2] * N[0] - T[0] * N[2],
			T[0] * N[1] - T[1] * N[0]
		];
		N = [
			B[1] * T[2] - B[2] * T[1],
			B[2] * T[0] - B[0] * T[2],
			B[0] * T[1] - B[1] * T[0]
		];
		const lb = Math.hypot(B[0], B[1], B[2]);
		const ln = Math.hypot(N[0], N[1], N[2]);
		const cx = -Math.cos(v * TAU);
		const cy = Math.sin(v * TAU);
		const n = [
			0,
			1,
			2
		].map((k) => cx * N[k] / ln + cy * B[k] / lb);
		return [
			p1[0] + tube * n[0],
			p1[1] + tube * n[1],
			p1[2] + tube * n[2],
			n[0],
			n[1],
			n[2]
		];
	});
}
/** a hexagonal quartz: long point on top, short one below */
function crystal() {
	const pts = [[
		0,
		1.05,
		0
	], [
		0,
		-.7,
		0
	]];
	for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 6; i++) {
		const a = i / 6 * TAU + ring * .08;
		const r = .36 + ring * .02;
		pts.push([
			Math.cos(a) * r,
			ring ? -.3 : .42,
			Math.sin(a) * r
		]);
	}
	const tris = [];
	for (let i = 0; i < 6; i++) {
		const j = (i + 1) % 6;
		const [ua, ub, la, lb] = [
			2 + i,
			2 + j,
			8 + i,
			8 + j
		];
		tris.push([
			0,
			ua,
			ub
		], [
			ua,
			la,
			ub
		], [
			ub,
			la,
			lb
		], [
			1,
			lb,
			la
		]);
	}
	return faceted(pts, tris);
}
function icosahedron() {
	const t = (1 + Math.sqrt(5)) / 2;
	return faceted([
		[
			-1,
			t,
			0
		],
		[
			1,
			t,
			0
		],
		[
			-1,
			-t,
			0
		],
		[
			1,
			-t,
			0
		],
		[
			0,
			-1,
			t
		],
		[
			0,
			1,
			t
		],
		[
			0,
			-1,
			-t
		],
		[
			0,
			1,
			-t
		],
		[
			t,
			0,
			-1
		],
		[
			t,
			0,
			1
		],
		[
			-t,
			0,
			-1
		],
		[
			-t,
			0,
			1
		]
	], [
		[
			0,
			11,
			5
		],
		[
			0,
			5,
			1
		],
		[
			0,
			1,
			7
		],
		[
			0,
			7,
			10
		],
		[
			0,
			10,
			11
		],
		[
			1,
			5,
			9
		],
		[
			5,
			11,
			4
		],
		[
			11,
			10,
			2
		],
		[
			10,
			7,
			6
		],
		[
			7,
			1,
			8
		],
		[
			3,
			9,
			4
		],
		[
			3,
			4,
			2
		],
		[
			3,
			2,
			6
		],
		[
			3,
			6,
			8
		],
		[
			3,
			8,
			9
		],
		[
			4,
			9,
			5
		],
		[
			2,
			4,
			11
		],
		[
			6,
			2,
			10
		],
		[
			8,
			6,
			7
		],
		[
			9,
			8,
			1
		]
	]);
}
function cube() {
	const pts = [];
	for (let i = 0; i < 8; i++) pts.push([
		i & 1 ? .5 : -.5,
		i & 2 ? .5 : -.5,
		i & 4 ? .5 : -.5
	]);
	return faceted(pts, [
		[
			0,
			1,
			3,
			2
		],
		[
			4,
			5,
			7,
			6
		],
		[
			0,
			1,
			5,
			4
		],
		[
			2,
			3,
			7,
			6
		],
		[
			0,
			2,
			6,
			4
		],
		[
			1,
			3,
			7,
			5
		]
	].flatMap(([a, b, c, d]) => [[
		a,
		b,
		c
	], [
		a,
		c,
		d
	]]));
}
/** a flat ring around the planet: both of its sides are lit */
function rings(inner, outer, low) {
	return surface(low ? 48 : 160, low ? 2 : 1, (u, v) => {
		const th = u * TAU;
		const r = inner + (outer - inner) * v;
		return [
			Math.cos(th) * r,
			0,
			Math.sin(th) * r,
			0,
			1,
			0
		];
	});
}
function merge(parts) {
	const pos = [];
	const nor = [];
	const uv = [];
	const idx = [];
	for (const part of parts) {
		const base = pos.length / 3;
		pos.push(...part.positions);
		nor.push(...part.normals);
		if (part.uvs) uv.push(...part.uvs);
		else for (let i = 0; i < part.positions.length / 3; i++) uv.push(0, 0);
		if (part.indices) for (const i of part.indices) idx.push(i + base);
		else for (let i = 0; i < part.positions.length / 3; i++) idx.push(i + base);
	}
	return mesh(pos, nor, uv, idx);
}
function tilt(m, angle) {
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	for (const arr of [m.positions, m.normals]) for (let i = 0; i < arr.length; i += 3) {
		const x = arr[i];
		const y = arr[i + 1];
		arr[i] = x * c - y * s;
		arr[i + 1] = x * s + y * c;
	}
	return m;
}
/** a built-in shape; `low`: fewer triangles, for the wireframe (dense meshes glow as a blob) */
function shape(name, low = false) {
	switch (name) {
		case "knot": return [knot(low)];
		case "torus": return [torus(.36, .15, low)];
		case "crystal": return [crystal()];
		case "gem": return [icosahedron()];
		case "planet": return [tilt(merge([low ? sphere(.42, 20, 12) : sphere(.42), rings(.56, .86, low)]), .38)];
		case "cube": return [cube()];
		default: return [low ? sphere(.5, 22, 14) : sphere(.5)];
	}
}
/** smooth normals from the triangles, when a file has none */
function computeNormals(positions, indices) {
	const n = new Float32Array(positions.length);
	const count = indices ? indices.length : positions.length / 3;
	for (let t = 0; t < count; t += 3) {
		const [a, b, c] = indices ? [
			indices[t],
			indices[t + 1],
			indices[t + 2]
		] : [
			t,
			t + 1,
			t + 2
		];
		const p = positions;
		const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
		const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
		const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
		for (const v of [
			a,
			b,
			c
		]) {
			n[v * 3] += fx;
			n[v * 3 + 1] += fy;
			n[v * 3 + 2] += fz;
		}
	}
	for (let i = 0; i < n.length; i += 3) {
		const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
		n[i] /= l;
		n[i + 1] /= l;
		n[i + 2] /= l;
	}
	return n;
}
/** centers the meshes and scales them so that their largest side is 1 */
function normalize(meshes) {
	const min = [
		Infinity,
		Infinity,
		Infinity
	];
	const max = [
		-Infinity,
		-Infinity,
		-Infinity
	];
	for (const m of meshes) {
		const p = m.positions;
		for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) {
			if (p[i + k] < min[k]) min[k] = p[i + k];
			if (p[i + k] > max[k]) max[k] = p[i + k];
		}
	}
	if (!isFinite(min[0])) return;
	const center = [
		0,
		1,
		2
	].map((k) => (min[k] + max[k]) / 2);
	const scale = 1 / (Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 1);
	for (const m of meshes) {
		const p = m.positions;
		for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) p[i + k] = (p[i + k] - center[k]) * scale;
	}
}
/** one vertex per triangle corner, with barycentric coordinates: the wireframe draws the edges */
function unweld(m) {
	const count = m.indices ? m.indices.length : m.positions.length / 3;
	const at = (i) => m.indices ? m.indices[i] : i;
	const take = (src, size) => {
		const out = new Float32Array(count * size);
		for (let i = 0; i < count; i++) {
			const v = at(i);
			for (let k = 0; k < size; k++) out[i * size + k] = src[v * size + k];
		}
		return out;
	};
	const bary = new Float32Array(count * 3);
	for (let i = 0; i < count; i++) bary[i * 3 + i % 3] = 1;
	return {
		positions: take(m.positions, 3),
		normals: take(m.normals, 3),
		uvs: m.uvs && take(m.uvs, 2),
		colors: m.colors && take(m.colors, 4),
		bary,
		count
	};
}
// src/models/math.ts
const identity = () => new Float32Array([
	1,
	0,
	0,
	0,
	0,
	1,
	0,
	0,
	0,
	0,
	1,
	0,
	0,
	0,
	0,
	1
]);
function perspective(fovy, aspect, near, far) {
	const f = 1 / Math.tan(fovy / 2);
	const nf = 1 / (near - far);
	const m = /* @__PURE__ */ new Float32Array(16);
	m[0] = f / aspect;
	m[5] = f;
	m[10] = (far + near) * nf;
	m[11] = -1;
	m[14] = 2 * far * near * nf;
	return m;
}
function multiply(a, b) {
	const out = /* @__PURE__ */ new Float32Array(16);
	for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
		let s = 0;
		for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
		out[c * 4 + r] = s;
	}
	return out;
}
/** translation · rotation · scale (uniform or per axis) */
function compose(q, t, s) {
	const [x, y, z, w] = q;
	const x2 = x + x;
	const y2 = y + y;
	const z2 = z + z;
	const xx = x * x2;
	const xy = x * y2;
	const xz = x * z2;
	const yy = y * y2;
	const yz = y * z2;
	const zz = z * z2;
	const wx = w * x2;
	const wy = w * y2;
	const wz = w * z2;
	return new Float32Array([
		(1 - (yy + zz)) * s[0],
		(xy + wz) * s[0],
		(xz - wy) * s[0],
		0,
		(xy - wz) * s[1],
		(1 - (xx + zz)) * s[1],
		(yz + wx) * s[1],
		0,
		(xz + wy) * s[2],
		(yz - wx) * s[2],
		(1 - (xx + yy)) * s[2],
		0,
		t[0],
		t[1],
		t[2],
		1
	]);
}
/** upper 3×3 of a mat4, inverted and transposed: transforms normals */
function normalMatrix(m) {
	const [a, b, c, , d, e, f, , g, h, i] = m;
	const A = e * i - f * h;
	const B = -(d * i - f * g);
	const C = d * h - e * g;
	const k = 1 / (a * A + b * B + c * C || 1);
	return new Float32Array([
		A * k,
		B * k,
		C * k,
		-(b * i - c * h) * k,
		(a * i - c * g) * k,
		-(a * h - b * g) * k,
		(b * f - c * e) * k,
		-(a * f - c * d) * k,
		(a * e - b * d) * k
	]);
}
function quatMultiply(a, b) {
	const [ax, ay, az, aw] = a;
	const [bx, by, bz, bw] = b;
	return [
		aw * bx + ax * bw + ay * bz - az * by,
		aw * by - ax * bz + ay * bw + az * bx,
		aw * bz + ax * by - ay * bx + az * bw,
		aw * bw - ax * bx - ay * by - az * bz
	];
}
function quatNormalize(q) {
	const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
	return [
		q[0] / l,
		q[1] / l,
		q[2] / l,
		q[3] / l
	];
}
/** rotation of `angle` radians around a unit axis */
function quatAxis(axis, angle) {
	const s = Math.sin(angle / 2);
	return [
		axis[0] * s,
		axis[1] * s,
		axis[2] * s,
		Math.cos(angle / 2)
	];
}
/** Euler angles in radians, applied X then Y then Z */
function quatEuler(x, y, z) {
	return quatMultiply(quatAxis([
		0,
		0,
		1
	], z), quatMultiply(quatAxis([
		0,
		1,
		0
	], y), quatAxis([
		1,
		0,
		0
	], x)));
}
/** turns `q` by the angular velocity `w` (rad/s, world axes) for `dt` seconds */
function quatIntegrate(q, w, dt) {
	const speed = Math.hypot(w[0], w[1], w[2]);
	if (speed < 1e-6) return q;
	return quatNormalize(quatMultiply(quatAxis([
		w[0] / speed,
		w[1] / speed,
		w[2] / speed
	], speed * dt), q));
}
// src/models/gltf.ts
const SIZES = {
	SCALAR: 1,
	VEC2: 2,
	VEC3: 3,
	VEC4: 4,
	MAT4: 16
};
const READERS = {
	5120: [
		1,
		(v, o) => v.getInt8(o),
		127
	],
	5121: [
		1,
		(v, o) => v.getUint8(o),
		255
	],
	5122: [
		2,
		(v, o) => v.getInt16(o, true),
		32767
	],
	5123: [
		2,
		(v, o) => v.getUint16(o, true),
		65535
	],
	5125: [
		4,
		(v, o) => v.getUint32(o, true),
		1
	],
	5126: [
		4,
		(v, o) => v.getFloat32(o, true),
		1
	]
};
/** extensions that change nothing for us, or only details */
const HARMLESS = [
	"KHR_materials_emissive_strength",
	"KHR_texture_transform",
	"KHR_materials_unlit"
];
function read(gltf, buffers, index, Out) {
	const acc = gltf.accessors?.[index];
	if (!acc) throw new Error(`invalid glTF: accessor ${index} is missing`);
	const size = SIZES[acc.type] ?? 1;
	const out = new Out(acc.count * size);
	const reader = READERS[acc.componentType];
	if (acc.bufferView === void 0 || !reader) return out;
	const [bytes, get, max] = reader;
	const view = gltf.bufferViews?.[acc.bufferView];
	const buffer = view && buffers[view.buffer];
	if (!buffer) throw new Error(`invalid glTF: no data for accessor ${index}`);
	const data = new DataView(buffer);
	const stride = view.byteStride || size * bytes;
	const start = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
	const norm = acc.normalized && out instanceof Float32Array ? max : 1;
	for (let i = 0; i < acc.count; i++) {
		const o = start + i * stride;
		for (let k = 0; k < size; k++) {
			const v = get(data, o + k * bytes);
			out[i * size + k] = norm === 1 ? v : Math.max(v / norm, -1);
		}
	}
	return out;
}
function material(gltf, index) {
	const m = defaultMaterial();
	const src = index === void 0 ? null : gltf.materials?.[index];
	if (!src) return m;
	const pbr = src.pbrMetallicRoughness ?? {};
	const image = (ref) => {
		const tex = ref && gltf.textures?.[ref.index];
		const source = tex?.source ?? tex?.extensions?.EXT_texture_webp?.source;
		return typeof source === "number" ? source : -1;
	};
	if (pbr.baseColorFactor) {
		const [r, g, b, a] = pbr.baseColorFactor;
		m.base = [
			r,
			g,
			b,
			a
		];
	}
	m.metallic = pbr.metallicFactor ?? 1;
	m.roughness = pbr.roughnessFactor ?? 1;
	const strength = src.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1;
	const [er, eg, eb] = src.emissiveFactor ?? [
		0,
		0,
		0
	];
	m.emissive = [
		er * strength,
		eg * strength,
		eb * strength
	];
	m.baseTex = image(pbr.baseColorTexture);
	m.mrTex = image(pbr.metallicRoughnessTexture);
	m.normalTex = image(src.normalTexture);
	m.emissiveTex = image(src.emissiveTexture);
	m.occlusionTex = image(src.occlusionTexture);
	if (m.emissiveTex >= 0 && m.emissive.every((c) => c === 0)) m.emissive = [
		strength,
		strength,
		strength
	];
	m.alphaMode = src.alphaMode === "MASK" ? 1 : src.alphaMode === "BLEND" ? 2 : 0;
	m.alphaCutoff = src.alphaCutoff ?? .5;
	if (src.extensions?.KHR_materials_unlit) {
		m.metallic = 0;
		m.roughness = 1;
	}
	return m;
}
function primitive(gltf, buffers, prim, world) {
	if ((prim.mode ?? 4) !== 4 || prim.attributes?.POSITION === void 0) return null;
	const a = prim.attributes;
	const positions = read(gltf, buffers, a.POSITION, Float32Array);
	let indices = prim.indices === void 0 ? null : read(gltf, buffers, prim.indices, Uint32Array);
	let normals = a.NORMAL === void 0 ? null : read(gltf, buffers, a.NORMAL, Float32Array);
	const uvs = a.TEXCOORD_0 === void 0 ? null : read(gltf, buffers, a.TEXCOORD_0, Float32Array);
	let colors = null;
	if (a.COLOR_0 !== void 0) {
		const raw = read(gltf, buffers, a.COLOR_0, Float32Array);
		const size = SIZES[gltf.accessors[a.COLOR_0].type];
		colors = new Float32Array(raw.length / size * 4).fill(1);
		for (let i = 0; i < raw.length / size; i++) for (let k = 0; k < size; k++) colors[i * 4 + k] = raw[i * size + k];
	}
	const m = world;
	for (let i = 0; i < positions.length; i += 3) {
		const [x, y, z] = [
			positions[i],
			positions[i + 1],
			positions[i + 2]
		];
		positions[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
		positions[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
		positions[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
	}
	const nm = normalMatrix(m);
	if (nm[0] * (nm[4] * nm[8] - nm[5] * nm[7]) - nm[3] * (nm[1] * nm[8] - nm[2] * nm[7]) + nm[6] * (nm[1] * nm[5] - nm[2] * nm[4]) < 0) {
		indices ??= Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
		for (let t = 0; t + 2 < indices.length; t += 3) [indices[t + 1], indices[t + 2]] = [indices[t + 2], indices[t + 1]];
	}
	if (normals) for (let i = 0; i < normals.length; i += 3) {
		const [x, y, z] = [
			normals[i],
			normals[i + 1],
			normals[i + 2]
		];
		const nx = nm[0] * x + nm[3] * y + nm[6] * z;
		const ny = nm[1] * x + nm[4] * y + nm[7] * z;
		const nz = nm[2] * x + nm[5] * y + nm[8] * z;
		const l = Math.hypot(nx, ny, nz) || 1;
		normals[i] = nx / l;
		normals[i + 1] = ny / l;
		normals[i + 2] = nz / l;
	}
	else {
		const flat = unweld({
			positions,
			normals: positions,
			uvs,
			colors,
			indices,
			material: defaultMaterial()
		});
		return {
			positions: flat.positions,
			normals: computeNormals(flat.positions, null),
			uvs: flat.uvs,
			colors: flat.colors,
			indices: null,
			material: material(gltf, prim.material)
		};
	}
	return {
		positions,
		normals,
		uvs,
		colors,
		indices,
		material: material(gltf, prim.material)
	};
}
function local(node) {
	if (node.matrix) return Float32Array.from(node.matrix);
	return compose(node.rotation ?? [
		0,
		0,
		0,
		1
	], node.translation ?? [
		0,
		0,
		0
	], node.scale ?? [
		1,
		1,
		1
	]);
}
/** every triangle of the default scene, normalized to a unit box */
function parseGltf(asset) {
	const gltf = asset.gltf;
	const unsupported = (gltf.extensionsRequired ?? []).filter((e) => !HARMLESS.includes(e));
	if (unsupported.length) throw new Error(`unsupported glTF extension ${unsupported.join(", ")} (export without compression)`);
	const meshes = [];
	const visit = (index, parent, depth) => {
		const node = gltf.nodes?.[index];
		if (!node || depth > 64) return;
		const world = multiply(parent, local(node));
		for (const prim of gltf.meshes?.[node.mesh]?.primitives ?? []) {
			const m = primitive(gltf, asset.buffers, prim, world);
			if (m) meshes.push(m);
		}
		for (const child of node.children ?? []) visit(child, world, depth + 1);
	};
	const scene = gltf.scenes?.[gltf.scene ?? 0];
	if (scene) for (const root of scene.nodes ?? []) visit(root, identity(), 0);
	else for (const m of gltf.meshes ?? []) for (const prim of m.primitives ?? []) {
		const data = primitive(gltf, asset.buffers, prim, identity());
		if (data) meshes.push(data);
	}
	if (!meshes.length) throw new Error("no triangles in this glTF file");
	normalize(meshes);
	return meshes;
}
// src/models/shaders.ts
/**
* GLSL ES 3.00 for the 3D layer. Models live in the same light as the sky: the roaming light
* is a point light, the aurora colors are rim lights, the nebula frame is what metals reflect
* and glass refracts, and shockwaves bend the meshes as they pass.
*
* Colors are decoded with a gamma of 2 (c²) and encoded back (√c) after tone mapping.
*/
const NOISE = `
float hash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
`;
const SCENE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aColor;
layout(location = 4) in vec3 aBary;

uniform mat4 uProj;
uniform mat4 uModel;
uniform mat3 uNormalMat;
uniform vec4 uScreen;      // width, height, time, clock
uniform vec4 uRipples[4];  // x, y (0..1, y up), start, strength
uniform vec4 uFx;          // appear, morph, react, glitch

out vec3 vPos;
out vec3 vNormal;
out vec2 vUv;
out vec4 vColor;
out vec3 vBary;
out vec3 vObj;
${NOISE}
// liquid surface: the mesh breathes along its normals
vec3 morph(vec3 p, vec3 n) {
  float t = uScreen.z;
  float k = noise3(p * 2.4 + vec3(0.0, t * 0.5, t * 0.3)) * 0.65 + noise3(p * 5.1 - t * 0.4) * 0.35;
  return p + n * (k - 0.45) * 0.3 * uFx.y;
}

void main() {
  vec3 p = aPos;
  vec3 n = aNormal;
  if (uFx.y > 0.0) {
    vec3 q = morph(p, n);
    // normal of the moved surface, from two neighbours
    vec3 t = normalize(abs(n.y) < 0.99 ? cross(n, vec3(0.0, 1.0, 0.0)) : cross(n, vec3(1.0, 0.0, 0.0)));
    vec3 b = cross(n, t);
    vec3 n2 = cross(morph(p + t * 0.01, n) - q, morph(p + b * 0.01, n) - q);
    n = length(n2) > 0.0 ? normalize(n2) : n;
    p = q;
  }

  // shockwaves from the sky: a bulge rides the ring across the model
  vec4 clip = uProj * (uModel * vec4(p, 1.0));
  float aspect = uScreen.x / uScreen.y;
  vec2 sp = clip.xy / clip.w * 0.5 * vec2(aspect, 1.0);
  float push = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 rp = uRipples[i];
    float age = uScreen.w - rp.z;
    if (rp.w > 0.0 && age > 0.0 && age < 3.0) {
      float w = length(sp - (rp.xy - 0.5) * vec2(aspect, 1.0)) - age * 0.85;
      push += exp(-w * w * 90.0) * (1.0 - age / 3.0) * rp.w;
    }
  }
  p += n * push * 0.08 * uFx.z;

  // hologram: slices jump sideways now and then
  if (uFx.w > 0.0) {
    float slice = floor(p.y * 22.0);
    float tick = floor(uScreen.w * 14.0);
    float g = step(0.94 - uFx.w * 0.2, hash3(vec3(slice, tick, 1.0)));
    p.x += g * (hash3(vec3(slice, tick, 7.0)) - 0.5) * 0.12 * uFx.w;
  }

  vec4 view = uModel * vec4(p, 1.0);
  vPos = view.xyz;
  vNormal = uNormalMat * n;
  vUv = aUv;
  vColor = aColor;
  vBary = aBary;
  vObj = aPos;
  gl_Position = uProj * view;
}
`;
const SCENE_FRAG = `#version 300 es
precision highp float;
in vec3 vPos;
in vec3 vNormal;
in vec2 vUv;
in vec4 vColor;
in vec3 vBary;
in vec3 vObj;
out vec4 outColor;

uniform vec4 uScreen;      // width, height, time, clock
uniform vec4 uRipples[4];
uniform vec4 uLights;      // sweep start, dark mix, roaming light, rim lights
uniform vec4 uMat;         // material, metallic, roughness, opacity
uniform vec4 uBase;        // base color (decoded), alpha
uniform vec4 uEmissive;    // emissive (decoded), alpha cutoff (< 0: none)
uniform vec4 uFx;          // appear, morph, react, glitch
uniform vec4 uTex;         // has base color, metal-rough, normal, emissive maps
uniform float uHasOcc;
uniform vec3 uLightPos;    // roaming light, view space
uniform vec3 uBg;
uniform vec3 uNeb0;
uniform vec3 uNeb1;
uniform vec3 uNeb2;
uniform vec3 uNeb3;
uniform vec3 uAur0;
uniform vec3 uAur1;
uniform vec3 uGlow;
uniform sampler2D uBackdrop;
uniform sampler2D uBaseTex;
uniform sampler2D uMrTex;
uniform sampler2D uNormalTex;
uniform sampler2D uEmissiveTex;
uniform sampler2D uOccTex;
${NOISE}
float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise3(p);
    p = p * 2.03 + vec3(3.1, 1.7, 4.3);
    a *= 0.5;
  }
  return v;
}

/** the sky behind the model, blurred by roughness (the frame is stored top row first) */
vec3 backdrop(vec2 uv, float lod) {
  uv = clamp(uv, 0.002, 0.998);
  vec3 c = textureLod(uBackdrop, vec2(uv.x, 1.0 - uv.y), lod).rgb;
  return c * c;
}

/** what a mirror sees: the sky around, plus soft studio lights tinted by the palette */
vec3 env(vec3 r, float rough) {
  float t = uScreen.z;
  vec2 uv = gl_FragCoord.xy / uScreen.xy + r.xy * 0.22;
  vec3 c = backdrop(uv, 1.0 + rough * 6.0) * mix(0.9, 1.5, uLights.y);
  float up = r.y * 0.5 + 0.5;
  c += mix(uNeb0, uNeb2, smoothstep(0.15, 0.95, up)) * 0.22;
  // a dark floor below the horizon gives metals their contrast
  c *= mix(0.25, 1.0, smoothstep(-0.55, 0.05, r.y));
  float soft = mix(1.0, 0.35, rough);
  float top = smoothstep(0.7, 0.7 + 0.12 / soft, r.y);
  float ang = atan(r.x, -r.z);
  float horizon = exp(-pow((r.y - 0.02) * 14.0 * soft, 2.0)) * (0.5 + 0.5 * sin(ang * 3.0 + t * 0.25));
  float left = smoothstep(-0.72, -0.86, r.x) * smoothstep(-0.1, 0.3, r.y);
  float right = smoothstep(0.72, 0.86, r.x) * smoothstep(0.5, 0.0, r.y);
  c += mix(uGlow, vec3(1.0), 0.5) * top * 1.7 * soft;
  c += mix(uAur0, uAur1, 0.5 + 0.5 * sin(ang * 2.0 - t * 0.2)) * horizon * 1.5;
  c += (uAur0 * left + uAur1 * right) * 1.4 * soft;
  return c;
}

vec3 brdf(vec3 N, vec3 V, vec3 L, vec3 albedo, float metal, float rough, vec3 f0) {
  float NoL = dot(N, L);
  if (NoL <= 0.0) return vec3(0.0);
  vec3 H = normalize(L + V);
  float NoH = max(dot(N, H), 0.0);
  float VoH = max(dot(V, H), 0.0);
  float NoV = max(dot(N, V), 1e-3);
  float a = rough * rough;
  float a2 = a * a;
  float d = NoH * NoH * (a2 - 1.0) + 1.0;
  float D = a2 / (3.14159 * d * d);
  float k = a * 0.5 + 0.0001;
  float G = 0.25 / ((NoV * (1.0 - k) + k) * (NoL * (1.0 - k) + k));
  vec3 F = f0 + (1.0 - f0) * pow(1.0 - VoH, 5.0);
  return ((1.0 - F) * (1.0 - metal) * albedo / 3.14159 + F * min(D * G, 60.0)) * NoL;
}

/** the roaming light, two aurora rim lights behind, a soft key from above, and a rim glow */
vec3 lights(vec3 N, vec3 V, vec3 albedo, float metal, float rough, vec3 f0) {
  vec3 toL = uLightPos - vPos;
  float d2 = dot(toL, toL);
  vec3 c = brdf(N, V, toL * inversesqrt(d2), albedo, metal, rough, f0) * uGlow * uLights.z * 10.0 / (1.0 + d2 * 0.35);
  c += brdf(N, V, normalize(vec3(-0.8, 0.35, -0.5)), albedo, metal, rough, f0) * uAur0 * uLights.w * 2.2;
  c += brdf(N, V, normalize(vec3(0.85, 0.5, -0.35)), albedo, metal, rough, f0) * uAur1 * uLights.w * 2.2;
  c += brdf(N, V, normalize(vec3(0.2, 1.0, 0.45)), albedo, metal, rough, f0) * mix(uNeb2, vec3(1.0), 0.3) * 0.9;
  float rim = pow(1.0 - max(dot(N, V), 0.0), 4.0);
  c += mix(uAur0, uAur1, N.x * 0.5 + 0.5) * rim * uLights.w * 0.8;
  return c;
}

/** normal maps without tangents: the frame comes from screen-space derivatives */
vec3 perturb(vec3 N, vec3 p, vec2 uv, vec3 m) {
  vec3 dp1 = dFdx(p);
  vec3 dp2 = dFdy(p);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N);
  vec3 dp1perp = cross(N, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
  return normalize(mat3(T * inv, B * inv, N) * (m * 2.0 - 1.0));
}

void main() {
  float t = uScreen.z;
  float clock = uScreen.w;
  vec2 suv = gl_FragCoord.xy / uScreen.xy;
  float aspect = uScreen.x / uScreen.y;
  int mode = int(uMat.x + 0.5);

  // materialize: a noise front builds the model, with a burning edge
  float dn = noise3(vObj * 6.0) * 0.7 + noise3(vObj * 15.0) * 0.3;
  float ap = uFx.x * 1.3 - 0.15;
  if (dn > ap) discard;
  float edge = uFx.x < 1.0 ? 1.0 - smoothstep(0.0, 0.06, ap - dn) : 0.0;

  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vPos);

  vec4 base = uBase * vColor;
  if (uTex.x > 0.5) {
    vec4 tb = texture(uBaseTex, vUv);
    base *= vec4(tb.rgb * tb.rgb, tb.a);
  }
  if (uEmissive.w >= 0.0 && base.a < uEmissive.w) discard;
  if (uTex.z > 0.5) N = perturb(N, vPos, vUv, texture(uNormalTex, vUv).xyz);
  float NoV = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - NoV, 5.0);
  vec3 R = reflect(-V, N);

  vec3 col;
  float alpha = base.a;
  bool emissive = false;

  if (mode == 2) {
    // glass: the sky behind, bent per channel (dispersion), and reflections on top
    vec3 tr = refract(-V, N, 0.67);
    vec2 off = tr.xy * (0.05 + 0.12 * (1.0 - NoV));
    vec3 refr = vec3(
      backdrop(suv + off * 0.82, 0.6).r,
      backdrop(suv + off, 0.6).g,
      backdrop(suv + off * 1.18, 0.6).b);
    float F = 0.04 + 0.96 * fres;
    col = refr * base.rgb * mix(1.15, 1.6, uLights.y) * (1.0 - F) + env(R, 0.04) * F;
    col += lights(N, V, vec3(0.0), 0.0, 0.05, vec3(0.04));
    col += base.rgb * mix(uAur0, uAur1, N.y * 0.5 + 0.5) * pow(1.0 - NoV, 2.0) * 0.6;
    alpha = 1.0;
  } else if (mode == 3) {
    // hologram: fresnel shell, scanlines, a scanning band and some flicker
    vec3 hc = uBase.r < 0.0 ? mix(uAur0, uAur1, smoothstep(-0.5, 0.5, vObj.y)) : base.rgb;
    float rim = pow(1.0 - NoV, 3.0);
    float lines = smoothstep(0.35, 0.95, 0.5 + 0.5 * sin(gl_FragCoord.y * 0.85 - t * 10.0));
    float band = pow(0.5 + 0.5 * sin(suv.y * 7.0 - t * 2.2), 16.0);
    float flick = 0.82 + 0.18 * hash3(vec3(floor(clock * 24.0), 0.0, 3.0));
    col = hc * (0.03 + rim * 1.7 + lines * rim * 0.5 + lines * 0.05 + band * 0.45) * flick * (gl_FrontFacing ? 1.0 : 0.35);
    alpha = clamp(0.02 + rim * 0.3, 0.0, 0.5);
    emissive = true;
  } else if (mode == 5) {
    // neon wireframe: glowing edges, brighter corners, a faint fill
    float e = min(min(vBary.x, vBary.y), vBary.z);
    float fw = max(fwidth(e), 1e-4);
    float line = 1.0 - smoothstep(fw * 0.5, fw * 1.7, e);
    float corner = smoothstep(0.9, 1.0, max(max(vBary.x, vBary.y), vBary.z));
    float face = gl_FrontFacing ? 1.0 : 0.4;
    col = base.rgb * (line * 2.3 + corner * 2.2 + 0.04 + pow(1.0 - NoV, 3.0) * 0.3) * face;
    alpha = clamp(line * 0.85 + 0.07, 0.0, 1.0);
    emissive = true;
  } else if (mode == 6) {
    // nebula: the sky's own clouds, folded inside the model, under a glossy coat
    vec3 p = vObj * 2.3;
    vec3 q = vec3(fbm3(p + vec3(0.0, t * 0.07, 0.0)), fbm3(p + vec3(5.2, 1.3, -t * 0.05)), fbm3(p + vec3(1.7, 9.2, 4.1)));
    float n = fbm3(p + 2.6 * q);
    vec3 nc = mix(uNeb0, uNeb1, clamp(q.x * 1.7 - 0.2, 0.0, 1.0));
    nc = mix(nc, uNeb2, clamp(n * n * 2.0, 0.0, 1.0));
    nc = mix(nc, uNeb3, clamp(q.z * q.z * q.z * 2.2, 0.0, 1.0) * 0.6);
    float dens = smoothstep(0.28, 0.85, n);
    // the palette is dark on purpose (it is a background): lift it, inside the model it glows
    nc = mix(nc, sqrt(nc), 0.45);
    col = nc * base.rgb * (0.05 + dens * dens * 2.4);
    // stars: one point in a few cells of a 3D grid, where the surface passes close to it
    vec3 sp3 = vObj * 26.0;
    vec3 cell = floor(sp3);
    vec3 at = vec3(hash3(cell + 1.0), hash3(cell + 2.0), hash3(cell + 5.0)) * 0.6 + 0.2;
    float star = step(0.9, hash3(cell)) * smoothstep(0.16, 0.0, length(fract(sp3) - at));
    col += star * (0.6 + 0.4 * sin(t * 3.0 + hash3(cell + 3.0) * 30.0)) * 3.0 * (1.0 - dens);
    float F = 0.04 + 0.96 * fres;
    col = col * (1.0 - F) + env(R, 0.06) * F;
    col += lights(N, V, vec3(0.0), 0.0, 0.07, vec3(0.04));
    alpha = 1.0;
  } else {
    // physically based: the file's materials, chrome, or a thin-film coat
    float metal = uMat.y;
    float rough = uMat.z;
    if (uTex.y > 0.5) {
      vec4 mr = texture(uMrTex, vUv);
      rough *= mr.g;
      metal *= mr.b;
    }
    rough = clamp(rough, 0.03, 1.0);
    vec3 albedo = base.rgb;
    vec3 f0 = mix(vec3(0.04), albedo, metal);
    if (mode == 4) {
      float th = noise3(vObj * 3.0 + t * 0.08);
      vec3 film = 0.5 + 0.5 * cos(6.2832 * (NoV * 1.5 + th * 0.9 + vec3(0.0, 0.33, 0.67)));
      f0 = mix(f0, film * film, 0.92);
    }
    vec3 F = f0 + (max(vec3(1.0 - rough), f0) - f0) * fres;
    vec3 kd = (1.0 - F) * (1.0 - metal) * albedo;
    vec3 amb = mix(uNeb0, uNeb2, N.y * 0.5 + 0.5) * 0.7 + uBg * 0.4;
    float occ = uHasOcc > 0.5 ? texture(uOccTex, vUv).r : 1.0;
    col = (kd * amb + env(R, rough) * F) * occ;
    col += lights(N, V, albedo, metal, rough, f0);
    vec3 em = uEmissive.rgb;
    if (uTex.w > 0.5) {
      vec3 te = texture(uEmissiveTex, vUv).rgb;
      em *= te * te;
    }
    col += em;
  }

  // the sky's events light the model too: shockwave rings, light sweeps
  vec2 sp = (suv - 0.5) * vec2(aspect, 1.0);
  float ring = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 rp = uRipples[i];
    float age = clock - rp.z;
    if (rp.w > 0.0 && age > 0.0 && age < 3.0) {
      float w = length(sp - (rp.xy - 0.5) * vec2(aspect, 1.0)) - age * 0.85;
      ring += exp(-w * w * 380.0) * (1.0 - age / 3.0) * rp.w;
    }
  }
  float sweep = 0.0;
  float pa = clock - uLights.x;
  if (uLights.x > 0.0 && pa > 0.0 && pa < 1.6) {
    float x = suv.x + (suv.y - 0.5) * 0.35;
    sweep = exp(-pow((x - (pa * 1.1 - 0.2)) * 7.0, 2.0)) * (1.0 - pa / 1.6);
  }
  col += uGlow * (ring * 3.5 * (0.5 + uFx.z) + sweep * 2.0 + edge * 7.0);

  float o = uMat.w;
  if (emissive) {
    // premultiplied, with light beyond the coverage: adds up like light
    outColor = vec4(col * o, max(alpha, edge) * o);
  } else {
    outColor = vec4(col * alpha * o, alpha * o);
  }
}
`;
const POST_VERT = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;
/** keeps what is brighter than white, averaged over 4 taps (it also downsamples) */
const BRIGHT_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
void main() {
  vec3 c = texture(uTex, vUv + uTexel * vec2(-1.0, -1.0)).rgb
    + texture(uTex, vUv + uTexel * vec2(1.0, -1.0)).rgb
    + texture(uTex, vUv + uTexel * vec2(-1.0, 1.0)).rgb
    + texture(uTex, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  outColor = vec4(c * smoothstep(0.8, 2.2, l), 1.0);
}
`;
/** 9-tap gaussian in 5 bilinear samples */
const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uDir;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 0.227027;
  c += (texture(uTex, vUv + uDir * 1.3846).rgb + texture(uTex, vUv - uDir * 1.3846).rgb) * 0.316216;
  c += (texture(uTex, vUv + uDir * 3.2308).rgb + texture(uTex, vUv - uDir * 3.2308).rgb) * 0.070270;
  outColor = vec4(c, 1.0);
}
`;
/** scene + bloom + light shafts from the roaming light, tone mapped */
const COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform sampler2D uBloomWide;
uniform vec4 uPost;   // bloom, shafts, exposure
uniform vec2 uLight;  // roaming light, uv
void main() {
  vec4 s = texture(uScene, vUv);
  vec3 b = texture(uBloom, vUv).rgb + texture(uBloomWide, vUv).rgb * 1.6;
  vec3 shafts = vec3(0.0);
  if (uPost.y > 0.0) {
    vec2 dir = (vUv - uLight) * (0.6 / 32.0);
    vec2 p = vUv;
    float w = 1.0;
    for (int i = 0; i < 32; i++) {
      p -= dir;
      shafts += texture(uBloomWide, p).rgb * w;
      w *= 0.92;
    }
    shafts *= 0.065;
  }
  vec3 c = s.rgb + b * uPost.x + shafts * uPost.y;
  c = vec3(1.0) - exp(-c * uPost.z);
  outColor = vec4(sqrt(c), s.a);
}
`;
// src/models/layer.ts
/** camera: vertical field of view, distance to the models, distance to the roaming light */
const FOV = 30 * Math.PI / 180;
const TAN = Math.tan(FOV / 2);
const DEPTH = 8;
const LIGHT_DEPTH = 5.4;
/** seconds to materialize, and to dissolve away */
const APPEAR = 1.8;
const VANISH = .8;
const MODE = {
	auto: 0,
	chrome: 1,
	glass: 2,
	hologram: 3,
	iridescent: 4,
	wire: 5,
	nebula: 6
};
const decode = (c) => [
	c[0] * c[0],
	c[1] * c[1],
	c[2] * c[2]
];
function context(canvas, type, attrs) {
	try {
		return canvas.getContext(type, attrs);
	} catch {
		return null;
	}
}
var ModelLayer = class {
	canvas;
	emit;
	gl = null;
	off = null;
	view = null;
	scene;
	bright;
	blur;
	composite;
	white = null;
	sky = null;
	empty = null;
	hdr = false;
	parallel = null;
	linked = false;
	targets = null;
	failed = false;
	assets = /* @__PURE__ */ new Map();
	instances = [];
	/** removed models, dissolving away */
	leaving = [];
	seen = /* @__PURE__ */ new Map();
	w = 1;
	h = 1;
	dpr = 1;
	last = NaN;
	drawn = false;
	onChange;
	constructor(canvas, emit) {
		this.canvas = canvas;
		this.emit = emit;
		if (!this.init()) this.fail("WebGL 2 is not available for the 3D layer");
	}
	/** something is on screen or on its way: hidden models (`reveal: 0`) cost nothing */
	get active() {
		if (this.failed) return false;
		return [...this.instances, ...this.leaving].some((i) => i.appear > 0 || i.cfg.reveal > 0);
	}
	fail(message) {
		this.failed = true;
		this.gl = null;
		this.emit({
			type: "modelError",
			key: "*",
			message
		});
	}
	init() {
		const attrs = {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false,
			preserveDrawingBuffer: false
		};
		let gl = null;
		if (typeof OffscreenCanvas !== "undefined") {
			const off = new OffscreenCanvas(1, 1);
			gl = context(off, "webgl2", attrs);
			const view = gl ? context(this.canvas, "bitmaprenderer") : null;
			if (gl && view) {
				this.off = off;
				this.view = view;
			} else gl = null;
		}
		gl ??= context(this.canvas, "webgl2", attrs);
		if (!gl) return false;
		const target = this.off ?? this.canvas;
		target.addEventListener("webglcontextlost", (e) => {
			e.preventDefault();
			this.gl = null;
		});
		target.addEventListener("webglcontextrestored", () => {
			this.gl = gl;
			this.targets = null;
			for (const a of this.assets.values()) {
				if (typeof a !== "object" || a instanceof Error) continue;
				a.textures = null;
				for (const p of [...a.prims, ...a.lowPoly ?? []]) p.geo = p.wire = null;
			}
			if (!this.setup()) this.fail("the 3D layer could not restart");
		});
		this.gl = gl;
		return this.setup();
	}
	/**
	* Starts compiling without waiting: asking for the status right away would block the thread
	* (the sky with it) for as long as the driver needs, hundreds of milliseconds on some GPUs.
	*/
	program(vs, fs) {
		const gl = this.gl;
		const shader = (type, src) => {
			const s = gl.createShader(type);
			gl.shaderSource(s, src);
			gl.compileShader(s);
			return s;
		};
		const p = gl.createProgram();
		const shaders = [shader(gl.VERTEX_SHADER, vs), shader(gl.FRAGMENT_SHADER, fs)];
		for (const s of shaders) gl.attachShader(p, s);
		gl.linkProgram(p);
		const cache = /* @__PURE__ */ new Map();
		return {
			p,
			shaders,
			u: (name) => {
				if (!cache.has(name)) cache.set(name, gl.getUniformLocation(p, name));
				return cache.get(name);
			}
		};
	}
	/** true once every program is linked; with KHR_parallel_shader_compile it never waits */
	compiled() {
		if (this.linked) return true;
		const gl = this.gl;
		const programs = [
			this.scene,
			this.bright,
			this.blur,
			this.composite
		];
		const ext = this.parallel;
		if (ext && !programs.every(({ p }) => gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR))) return false;
		for (const { p, shaders } of programs) {
			if (gl.getProgramParameter(p, gl.LINK_STATUS) || gl.isContextLost()) continue;
			const log = shaders.map((s) => gl.getShaderInfoLog(s)).join("\n") || gl.getProgramInfoLog(p);
			console.warn("[deep-sky]", log);
			this.fail("the 3D shaders did not compile");
			return false;
		}
		gl.useProgram(this.scene.p);
		[
			"uBackdrop",
			"uBaseTex",
			"uMrTex",
			"uNormalTex",
			"uEmissiveTex",
			"uOccTex"
		].forEach((name, i) => gl.uniform1i(this.scene.u(name), i));
		gl.useProgram(this.composite.p);
		[
			"uScene",
			"uBloom",
			"uBloomWide"
		].forEach((name, i) => gl.uniform1i(this.composite.u(name), i));
		this.linked = true;
		return true;
	}
	setup() {
		const gl = this.gl;
		this.parallel = gl.getExtension("KHR_parallel_shader_compile");
		this.linked = false;
		this.scene = this.program(SCENE_VERT, SCENE_FRAG);
		this.bright = this.program(POST_VERT, BRIGHT_FRAG);
		this.blur = this.program(POST_VERT, BLUR_FRAG);
		this.composite = this.program(POST_VERT, COMPOSITE_FRAG);
		const pixel = (rgba) => {
			const t = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, t);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
			return t;
		};
		this.white = pixel([
			255,
			255,
			255,
			255
		]);
		this.sky = pixel([
			8,
			10,
			24,
			255
		]);
		this.empty = gl.createVertexArray();
		this.hdr = !!(gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float"));
		return true;
	}
	place(models) {
		this.instances.forEach((inst, i) => {
			if (models[i]?.key === inst.cfg.key) inst.cfg = models[i];
		});
	}
	configure(models) {
		const prev = this.instances;
		this.instances = models.map((cfg, i) => {
			const old = prev[i];
			if (old && old.cfg.key === cfg.key) {
				old.cfg = cfg;
				prev[i] = null;
				return old;
			}
			return {
				cfg,
				q: [
					0,
					0,
					0,
					1
				],
				w: [
					0,
					0,
					0
				],
				yaw: 0,
				pitch: 0,
				pop: 0,
				popV: 0,
				appear: 0,
				phase: Math.random() * 10,
				hits: []
			};
		});
		for (const old of prev) if (old && old.appear > 0) this.leaving.push({
			...old,
			cfg: {
				...old.cfg,
				reveal: 0
			}
		});
		for (const { key } of models) {
			if (!key.startsWith("shape:") || this.assets.has(key)) continue;
			const meshes = shape(key.slice(6));
			normalize(meshes);
			this.assets.set(key, {
				prims: meshes.map((mesh) => ({
					mesh,
					geo: null,
					wire: null
				})),
				images: [],
				textures: null,
				shape: key.slice(6),
				lowPoly: null
			});
		}
		this.warm();
	}
	/** the surface an instance shows: auto is chrome on built-in shapes */
	mode(inst, asset) {
		return inst.cfg.material === MODE.auto && asset.shape ? MODE.chrome : inst.cfg.material;
	}
	/** what gets drawn: the wireframe of a built-in shape uses its low-poly version */
	prims(asset, mode) {
		if (mode !== MODE.wire || !asset.shape) return asset.prims;
		if (!asset.lowPoly) {
			const low = shape(asset.shape, true);
			normalize(low);
			asset.lowPoly = low.map((mesh) => ({
				mesh,
				geo: null,
				wire: null
			}));
		}
		return asset.lowPoly;
	}
	/** GPU uploads ahead of time, so that the first frame of a model doesn't stall */
	warm() {
		if (!this.gl) return;
		if (!this.parallel) this.compiled();
		for (const inst of this.instances) {
			const asset = this.ready(inst.cfg.key);
			if (!asset) continue;
			this.textures(asset);
			const mode = this.mode(inst, asset);
			for (const prim of this.prims(asset, mode)) if (mode === MODE.wire) prim.wire ??= this.upload(unweld(prim.mesh));
			else prim.geo ??= this.upload(prim.mesh);
		}
	}
	load(key, asset) {
		if (this.assets.has(key)) return;
		this.assets.set(key, "loading");
		let meshes;
		try {
			meshes = parseGltf(asset);
		} catch (e) {
			const error = e instanceof Error ? e : new Error(String(e));
			this.assets.set(key, error);
			this.emit({
				type: "modelError",
				key,
				message: error.message
			});
			return;
		}
		Promise.all(asset.images.map((img) => img && typeof createImageBitmap === "function" ? createImageBitmap(new Blob([img.data], { type: img.type }), {
			premultiplyAlpha: "none",
			colorSpaceConversion: "none"
		}).catch(() => null) : null)).then((images) => {
			this.assets.set(key, {
				prims: meshes.map((mesh) => ({
					mesh,
					geo: null,
					wire: null
				})),
				images,
				textures: null,
				shape: null,
				lowPoly: null
			});
			this.warm();
			this.onChange?.();
		});
	}
	resize(w, h, dpr) {
		this.w = Math.max(1, w);
		this.h = Math.max(1, h);
		this.dpr = dpr;
	}
	backdrop(source) {
		const gl = this.gl;
		if (!gl || !this.active) return;
		gl.bindTexture(gl.TEXTURE_2D, this.sky);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	}
	destroy() {
		this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
		this.gl = null;
		this.failed = true;
	}
	upload(data) {
		const gl = this.gl;
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		const attr = (loc, arr, size) => {
			if (!arr) return;
			gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
			gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
		};
		attr(0, data.positions, 3);
		attr(1, data.normals, 3);
		attr(2, data.uvs, 2);
		attr(3, data.colors, 4);
		attr(4, data.bary, 3);
		if (data.indices) {
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
			gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
		}
		gl.bindVertexArray(null);
		return {
			vao,
			count: data.indices ? data.indices.length : data.positions.length / 3,
			indexed: !!data.indices
		};
	}
	textures(asset) {
		if (asset.textures) return asset.textures;
		const gl = this.gl;
		const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
		asset.textures = asset.images.map((img) => {
			if (!img) return null;
			const t = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, t);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
			gl.generateMipmap(gl.TEXTURE_2D);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
			if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
			return t;
		});
		return asset.textures;
	}
	renderTargets(w, h) {
		const gl = this.gl;
		const t = this.targets;
		if (t && t.w === w && t.h === h) return t;
		if (t) {
			gl.deleteFramebuffer(t.msaa);
			for (const b of t.buffers) gl.deleteRenderbuffer(b);
			for (const x of [
				t.scene,
				...t.bloom,
				...t.wide
			]) {
				gl.deleteTexture(x.tex);
				gl.deleteFramebuffer(x.fb);
			}
			this.targets = null;
		}
		const build = (hdr) => {
			const fmt = hdr ? gl.RGBA16F : gl.RGBA8;
			const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
			const msaa = gl.createFramebuffer();
			gl.bindFramebuffer(gl.FRAMEBUFFER, msaa);
			const color = gl.createRenderbuffer();
			gl.bindRenderbuffer(gl.RENDERBUFFER, color);
			gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h);
			gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
			const depth = gl.createRenderbuffer();
			gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
			gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
			gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
			let ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
			const target = (tw, th) => {
				const tex = gl.createTexture();
				gl.bindTexture(gl.TEXTURE_2D, tex);
				gl.texImage2D(gl.TEXTURE_2D, 0, fmt, tw, th, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
				const fb = gl.createFramebuffer();
				gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
				gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
				ok &&= gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
				return {
					tex,
					fb,
					w: tw,
					h: th
				};
			};
			const q = (d) => [Math.max(1, Math.round(w / d)), Math.max(1, Math.round(h / d))];
			const result = {
				w,
				h,
				msaa,
				buffers: [color, depth],
				scene: target(w, h),
				bloom: [target(...q(4)), target(...q(4))],
				wide: [target(...q(8)), target(...q(8))]
			};
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			return ok ? result : null;
		};
		this.targets = this.hdr && build(true) || build(false);
		if (!this.targets && this.hdr) this.hdr = false;
		return this.targets;
	}
	ready(key) {
		const a = this.assets.get(key);
		return a && typeof a === "object" && !(a instanceof Error) ? a : null;
	}
	/** new shockwaves: each model gets a kick when the ring reaches it */
	shockwaves(f, aspect) {
		const r = f.ripples;
		for (let i = 0; i < 4; i++) {
			const [x, y, start, strength] = [
				r[i * 4],
				r[i * 4 + 1],
				r[i * 4 + 2],
				r[i * 4 + 3]
			];
			if (strength <= 0 || this.seen.has(start)) continue;
			this.seen.set(start, f.clock);
			for (const inst of this.instances) {
				const dx = (inst.cfg.x - x) * aspect;
				const dy = 1 - inst.cfg.y - y;
				const d = Math.hypot(dx, dy) || .001;
				const force = inst.cfg.react * strength * Math.max(.15, 1 - d * .9);
				inst.hits.push({
					at: start + d / .85,
					axis: [
						-dy / d,
						dx / d,
						0
					],
					force
				});
			}
		}
		for (const [start, at] of this.seen) if (f.clock - at > 5) this.seen.delete(start);
	}
	step(inst, f, dt) {
		const c = inst.cfg;
		for (let i = inst.hits.length - 1; i >= 0; i--) {
			const hit = inst.hits[i];
			if (f.clock < hit.at) continue;
			inst.hits.splice(i, 1);
			for (let k = 0; k < 3; k++) inst.w[k] += hit.axis[k] * hit.force * 3.4;
			inst.popV += hit.force * 2.2;
		}
		inst.q = quatIntegrate(inst.q, [
			inst.w[0],
			inst.w[1] + c.spin,
			inst.w[2]
		], dt);
		const damp = Math.exp(-dt * 1.3);
		for (let k = 0; k < 3; k++) inst.w[k] *= damp;
		inst.popV += (-inst.pop * 70 - inst.popV * 6) * dt;
		inst.pop += inst.popV * dt;
		const ease = 1 - Math.exp(-dt * 3);
		inst.yaw += ((f.light[0] - c.x) * c.follow * 1.2 - inst.yaw) * ease;
		inst.pitch += ((1 - c.y - f.light[1]) * c.follow * .9 - inst.pitch) * ease;
	}
	render(f) {
		const gl = this.gl;
		if (!gl || this.failed) return;
		const W = Math.max(1, Math.round(this.w * this.dpr));
		const H = Math.max(1, Math.round(this.h * this.dpr));
		const surface = this.off ?? this.canvas;
		if (surface.width !== W || surface.height !== H) {
			surface.width = W;
			surface.height = H;
			if (this.off) {
				this.canvas.width = W;
				this.canvas.height = H;
			}
		}
		if (!this.compiled()) return;
		const aspect = this.w / this.h;
		const dt = Number.isNaN(this.last) ? 0 : Math.min(.1, Math.max(0, f.clock - this.last));
		this.last = f.clock;
		this.shockwaves(f, aspect);
		for (const inst of [...this.instances, ...this.leaving]) {
			if (!this.ready(inst.cfg.key)) continue;
			if (f.animated) this.step(inst, f, dt);
			const target = inst.cfg.reveal;
			const tick = Math.min(dt, 1 / 30);
			inst.appear = !f.animated ? target : inst.appear < target ? Math.min(target, inst.appear + tick / APPEAR) : Math.max(target, inst.appear - tick / VANISH);
		}
		this.leaving = this.leaving.filter((i) => i.appear > 0);
		const visible = [...this.instances, ...this.leaving].filter((i) => i.appear > .001 && i.cfg.size > 0 && this.ready(i.cfg.key));
		if (!visible.length) {
			if (this.drawn) {
				gl.bindFramebuffer(gl.FRAMEBUFFER, null);
				gl.viewport(0, 0, W, H);
				gl.clearColor(0, 0, 0, 0);
				gl.clear(gl.COLOR_BUFFER_BIT);
				this.present();
				this.drawn = false;
			}
			return;
		}
		const t = this.renderTargets(W, H);
		if (!t) {
			this.fail("the 3D layer has no usable render target");
			return;
		}
		const s = this.scene;
		const p = f.palette;
		gl.bindFramebuffer(gl.FRAMEBUFFER, t.msaa);
		gl.viewport(0, 0, W, H);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(gl.LEQUAL);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.useProgram(s.p);
		gl.uniformMatrix4fv(s.u("uProj"), false, perspective(FOV, aspect, .1, 50));
		gl.uniform4f(s.u("uScreen"), W, H, f.time, f.clock);
		gl.uniform4fv(s.u("uRipples"), f.ripples);
		gl.uniform4f(s.u("uLights"), f.sweepAt, f.dark, f.glow, 1);
		const lh = TAN * LIGHT_DEPTH;
		gl.uniform3f(s.u("uLightPos"), (f.light[0] * 2 - 1) * lh * aspect, (f.light[1] * 2 - 1) * lh, -5.4);
		gl.uniform3fv(s.u("uBg"), decode(p.background));
		p.nebula.forEach((c, i) => gl.uniform3fv(s.u(`uNeb${i}`), decode(c)));
		gl.uniform3fv(s.u("uAur0"), decode(p.aurora[0]));
		gl.uniform3fv(s.u("uAur1"), decode(p.aurora[1]));
		gl.uniform3fv(s.u("uGlow"), decode(p.glow));
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.sky);
		const halfH = TAN * DEPTH;
		let bloom = 0;
		let shafts = 0;
		const later = [];
		for (const inst of visible) {
			const asset = this.ready(inst.cfg.key);
			const c = inst.cfg;
			const appear = inst.appear;
			const size = c.size * 2 * halfH * (1 + inst.pop * .12);
			const bob = f.animated ? Math.sin(f.time * .9 + inst.phase) * .035 * c.float * size : 0;
			const roll = f.animated ? Math.sin(f.time * .6 + inst.phase) * .07 * c.float : 0;
			const model = compose(quatMultiply(quatEuler(inst.pitch, inst.yaw, roll), quatMultiply(inst.q, quatEuler(c.rotation[0], c.rotation[1], c.rotation[2]))), [
				(c.x * 2 - 1) * halfH * aspect,
				(1 - 2 * c.y) * halfH + bob,
				-8
			], [
				size,
				size,
				size
			]);
			bloom = Math.max(bloom, c.glow);
			shafts = Math.max(shafts, c.rays);
			const mode = this.mode(inst, asset);
			const textures = this.textures(asset);
			for (const prim of this.prims(asset, mode)) {
				const draw = () => this.drawPrim(prim, inst, mode, model, appear, textures, f);
				const m = prim.mesh.material;
				if (mode === MODE.hologram || mode === MODE.wire || c.opacity < 1 || mode === MODE.auto && m.alphaMode === 2) later.push(draw);
				else draw();
			}
		}
		gl.depthMask(false);
		for (const draw of later) draw();
		gl.depthMask(true);
		gl.bindVertexArray(null);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.BLEND);
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.msaa);
		gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.scene.fb);
		gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
		const pass = (prog, src, dst, set) => {
			gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fb : null);
			gl.viewport(0, 0, dst ? dst.w : W, dst ? dst.h : H);
			gl.useProgram(prog.p);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, src.tex);
			set();
			gl.bindVertexArray(this.empty);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};
		const [b0, b1] = t.bloom;
		const [w0, w1] = t.wide;
		pass(this.bright, t.scene, b0, () => gl.uniform2f(this.bright.u("uTexel"), 1 / W, 1 / H));
		const blur = (src, dst, x, y) => pass(this.blur, src, dst, () => gl.uniform2f(this.blur.u("uDir"), x / src.w, y / src.h));
		blur(b0, b1, 1, 0);
		blur(b1, b0, 0, 1);
		blur(b0, w1, 2, 0);
		blur(w1, w0, 0, 1);
		blur(w0, w1, 1.5, 0);
		blur(w1, w0, 0, 1.5);
		const glowScale = .35 + .65 * f.dark;
		pass(this.composite, t.scene, null, () => {
			const u = this.composite.u;
			gl.activeTexture(gl.TEXTURE1);
			gl.bindTexture(gl.TEXTURE_2D, b0.tex);
			gl.activeTexture(gl.TEXTURE2);
			gl.bindTexture(gl.TEXTURE_2D, w0.tex);
			gl.uniform4f(u("uPost"), bloom * glowScale, shafts * glowScale, 1, 0);
			gl.uniform2f(u("uLight"), f.light[0], f.light[1]);
		});
		this.present();
		this.drawn = true;
	}
	drawPrim(prim, inst, mode, model, appear, textures, f) {
		const gl = this.gl;
		const s = this.scene;
		const c = inst.cfg;
		const m = prim.mesh.material;
		let base = [...m.base];
		let metal = m.metallic;
		let rough = m.roughness;
		let emissive = [
			0,
			0,
			0,
			-1
		];
		const color = c.color && decode(c.color);
		let maps = [
			false,
			false,
			true,
			false
		];
		switch (mode) {
			case MODE.auto:
				if (color) base = [
					base[0] * color[0],
					base[1] * color[1],
					base[2] * color[2],
					base[3]
				];
				emissive = [...m.emissive, m.alphaMode === 1 ? m.alphaCutoff : -1];
				maps = [
					true,
					true,
					true,
					true
				];
				break;
			case MODE.chrome:
				base = [...color ?? [
					.92,
					.93,
					.96
				], 1];
				metal = 1;
				rough = .06;
				break;
			case MODE.iridescent:
				base = [...color ?? [
					.7,
					.7,
					.75
				], 1];
				metal = 1;
				rough = .16;
				break;
			case MODE.hologram:
				base = color ? [...color, 1] : [
					-1,
					-1,
					-1,
					1
				];
				maps = [
					false,
					false,
					false,
					false
				];
				break;
			case MODE.wire:
				base = [...color ?? decode(f.palette.grid), 1];
				maps = [
					false,
					false,
					false,
					false
				];
				break;
			default:
				base = [...color ?? [
					1,
					1,
					1
				], 1];
				maps = [
					false,
					false,
					mode !== MODE.glass,
					false
				];
		}
		const tex = (unit, index, use) => {
			const t = use && index >= 0 ? textures[index] : null;
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, t ?? this.white);
			return t ? 1 : 0;
		};
		const has = [
			tex(1, m.baseTex, maps[0]),
			tex(2, m.mrTex, maps[1]),
			tex(3, m.normalTex, maps[2]),
			tex(4, m.emissiveTex, maps[3])
		];
		const occ = tex(5, m.occlusionTex, mode === MODE.auto);
		gl.uniformMatrix4fv(s.u("uModel"), false, model);
		gl.uniformMatrix3fv(s.u("uNormalMat"), false, normalMatrix(model));
		gl.uniform4f(s.u("uMat"), mode, metal, rough, c.opacity);
		gl.uniform4fv(s.u("uBase"), base);
		gl.uniform4fv(s.u("uEmissive"), emissive);
		gl.uniform4f(s.u("uFx"), appear, c.morph, c.react, mode === MODE.hologram ? .5 : 0);
		gl.uniform4fv(s.u("uTex"), has);
		gl.uniform1f(s.u("uHasOcc"), occ);
		let geo;
		if (mode === MODE.wire) {
			prim.wire ??= this.upload(unweld(prim.mesh));
			geo = prim.wire;
		} else {
			prim.geo ??= this.upload(prim.mesh);
			geo = prim.geo;
			gl.vertexAttrib3f(4, 1, 1, 1);
		}
		gl.bindVertexArray(geo.vao);
		if (!prim.mesh.uvs) gl.vertexAttrib2f(2, 0, 0);
		if (!prim.mesh.colors) gl.vertexAttrib4f(3, 1, 1, 1, 1);
		if (geo.indexed) gl.drawElements(gl.TRIANGLES, geo.count, gl.UNSIGNED_INT, 0);
		else gl.drawArrays(gl.TRIANGLES, 0, geo.count);
	}
	present() {
		if (this.off && this.view) this.view.transferFromImageBitmap(this.off.transferToImageBitmap());
	}
};
export { ModelLayer };
