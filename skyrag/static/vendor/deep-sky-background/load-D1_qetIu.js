// src/models/load.ts
/**
* Fetches a glTF model on the main thread (relative URLs resolve against the page): a .glb, or
* a .gltf with its buffers and images, external or embedded. The result is transferable, the
* render engine parses it where it runs.
*/
const GLB = 1179937895;
const JSON_CHUNK = 1313821514;
const BIN_CHUNK = 5130562;
async function get(url) {
	let res;
	try {
		res = await fetch(url);
	} catch {
		throw new Error(`could not download ${url} (network error, or the server does not allow CORS)`);
	}
	if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
	return res;
}
async function loadAsset(src, base) {
	let url = base;
	let data;
	if (src instanceof ArrayBuffer) data = src.slice(0);
	else {
		url = new URL(String(src), base).href;
		data = await (await get(url)).arrayBuffer();
	}
	let gltf;
	let bin = null;
	const view = new DataView(data);
	const text = (buf) => new TextDecoder().decode(buf);
	if (data.byteLength >= 12 && view.getUint32(0, true) === GLB) for (let at = 12; at + 8 <= data.byteLength;) {
		const length = view.getUint32(at, true);
		const type = view.getUint32(at + 4, true);
		const chunk = data.slice(at + 8, at + 8 + length);
		if (type === JSON_CHUNK) gltf = JSON.parse(text(chunk));
		else if (type === BIN_CHUNK && !bin) bin = chunk;
		at += 8 + length;
	}
	else try {
		gltf = JSON.parse(text(data));
	} catch {}
	if (!gltf || typeof gltf.asset !== "object") throw new Error("not a glTF or GLB file");
	const json = gltf;
	const buffers = await Promise.all((json.buffers ?? []).map(async (b) => b.uri === void 0 ? bin ?? new ArrayBuffer(b.byteLength ?? 0) : (await get(new URL(b.uri, url).href)).arrayBuffer()));
	const images = await Promise.all((json.images ?? []).map(async (img) => {
		try {
			if (img.uri !== void 0) {
				const blob = await (await get(new URL(img.uri, url).href)).blob();
				return {
					data: await blob.arrayBuffer(),
					type: img.mimeType ?? blob.type ?? "image/png"
				};
			}
			const v = json.bufferViews[img.bufferView];
			const start = v.byteOffset ?? 0;
			return {
				data: buffers[v.buffer].slice(start, start + v.byteLength),
				type: img.mimeType ?? "image/png"
			};
		} catch {
			return null;
		}
	}));
	const transfer = [.../* @__PURE__ */ new Set([...buffers, ...images.flatMap((i) => i ? [i.data] : [])])];
	return {
		asset: {
			gltf,
			buffers,
			images
		},
		transfer
	};
}
export { loadAsset };
