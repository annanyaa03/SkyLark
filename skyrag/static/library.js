import { $, esc, demo, api, plural, searchGuide } from "./data.js";
const SAMPLES = ["What does the code 7700 mean?", "Why are flights west slower?", "What is a go-around?", "How much luggage can I take?"]; let docs = [], at = { name: "flight-guide.pdf", page: 1 }, marks = [], turn = 0, guide = null;
const best = (text, q) => { const w = q.toLowerCase().match(/[a-z0-9]{4,}/g) || []; return text.split(/(?<=\.) /).map(s => [w.filter(x => s.toLowerCase().includes(x)).length, s]).sort((a, b) => b[0] - a[0])[0][1]; };
const nice = n => n.replace(/\.pdf$/, "").replace(/-/g, " ").replace(/^./, c => c.toUpperCase());
$("samples").innerHTML = SAMPLES.map(s => `<button class="block w-full py-1.5 text-left text-base text-chart transition-colors duration-200 hover:text-deep">${esc(s)}</button>`).join("");

async function text(name, page) { if (!demo) return api(`library/${encodeURIComponent(name)}/${page}`); guide ||= await searchGuide("x"); const p = guide.filter(x => x.page === page).sort((a, b) => a.order - b.order); return { text: p.map(x => `${x.title} ${x.text}`).join(" "), pages: 8 }; }
// The text of a PDF has no headings. For the built-in guide they are known, so they are put back.
async function titles(name, page, text) { if (name !== "flight-guide.pdf") return []; try { guide ||= await searchGuide("x"); } catch { return []; } return [{ title: "Flight Guide", page: 1 }, ...guide].filter(x => x.page === page).map(x => [text.indexOf(x.title), x.title.length]).filter(x => x[0] >= 0).sort((a, b) => a[0] - b[0]); }
function layout(text, marks, heads) {
  const cuts = [...new Set([0, text.length, ...marks.flatMap(([s, n]) => [s, s + n]), ...heads.flatMap(([s, n]) => [s, s + n])])].sort((a, b) => a - b), inside = (list, p) => list.some(([s, n]) => p >= s && p < s + n); let out = "", para = "";
  const close = () => { if (para.trim()) out += `<p class="mt-3">${para}</p>`; para = ""; };
  for (let i = 0; i + 1 < cuts.length; i++) { const s = text.slice(cuts[i], cuts[i + 1]); if (inside(heads, cuts[i])) { close(); out += `<h2 class="mt-8 text-2xl">${esc(s)}</h2>`; } else para += inside(marks, cuts[i]) && s.trim() ? `<mark class="bg-course/30 px-0.5 text-ink">${esc(s)}</mark>` : esc(s); }
  close(); return out;
}
async function read(name, page, highlight = []) {
  at = { name, page }; marks = highlight; try {
    const d = await text(name, page), m = marks.map(q => [d.text.indexOf(q), q.length]).filter(x => x[0] >= 0).sort((a, b) => a[0] - b[0]); const heads = await titles(name, page, d.text);
    $("where").textContent = `${nice(name)}, page ${page} of ${d.pages}`; $("text").innerHTML = layout(d.text, m, heads) || "This page has no text."; if (innerWidth >= 1024) $("text").querySelector("mark")?.scrollIntoView({ block: "nearest" }); $("prev").disabled = page < 2; $("next").disabled = page >= d.pages; $("open").hidden = demo; $("open").href = `documents/${encodeURIComponent(name)}#page=${page}`; list();
  } catch (e) { $("where").textContent = nice(name); $("text").textContent = e.message; }
}
function list() { $("docs").innerHTML = docs.map(d => `<li class="flex items-center gap-2"><button data-doc="${esc(d.name)}" class="flex min-h-9 flex-1 items-center justify-between gap-3 text-left text-base transition-colors duration-200 hover:text-chart ${d.name === at.name ? "font-semibold text-chart" : ""}">${esc(nice(d.name))}<span class="text-[15px] font-normal text-muted">${plural(d.pages, "page")}</span></button>${d.fixed ? "" : `<button data-drop="${esc(d.name)}" class="link min-h-9 text-sm font-normal!">Remove</button>`}</li>`).join(""); }
function results(r) { $("tests").hidden = !r; $("results").innerHTML = r ? `<table class="w-full text-left"><thead><tr class="text-muted"><th class="label py-2">Measure</th><th class="label">With the library</th><th class="label">Without</th></tr></thead><tbody>${r.map(x => `<tr><td class="py-2">${esc(x[0])}</td><td class="font-bold">${esc(x[1])}</td><td>${esc(x[2])}</td></tr>`).join("")}</tbody></table>` : ""; }
async function load() { const d = demo ? { documents: [{ name: "flight-guide.pdf", pages: 8, fixed: true }], results: null } : await api("library"); docs = d.documents; list(); results(d.results); }

async function ask(q) {
  q = q.trim(); if (!q) return; const id = ++turn, box = $("answer"); box.innerHTML = `<p class="text-[15px] text-muted">${esc(q)}</p><p class="waiting mt-2 text-lg">Searching the documents…</p>`; box.scrollIntoView({ block: "nearest" }); let d;
  try {
    if (demo) { const [p] = await searchGuide(q); d = p.score > .5 ? { found: true, answer: best(p.text, q), sources: [{ ...p, quote: best(p.text, q) }], searched: [] } : { found: false, answer: "The documents do not cover that.", sources: [], searched: [] }; }
    else d = await api("library/ask", { question: q });
  } catch (e) { if (id === turn) box.innerHTML = `<p class="text-lg font-bold text-emergency">No answer this time.</p><p class="mt-1">${esc(e.message)}</p>`; return; }
  if (id !== turn) return;
  box.innerHTML = `<p class="text-[15px] text-muted">${esc(q)}</p><p class="settle mt-2 text-xl leading-relaxed">${esc(d.answer)}</p>${d.sources.length ? `<p class="mt-3">Source: ${d.sources.map((s, i) => `<button data-s="${i}" class="link">${esc(nice(s.document))}, page ${s.page}</button>`).join(", ")}</p>` : ""}${demo ? `<p class="mt-3 text-sm text-muted">Preview: this matches words. The live version searches by meaning and uses AI.</p>` : ""}
    ${d.searched.length ? `<details class="mt-4"><summary class="text-muted">How this was found</summary><ol class="mt-2">${d.searched.map(s => `<li class="grid grid-cols-[4rem_minmax(0,1fr)] gap-3 py-2.5 text-[15px] leading-relaxed"><span class="font-mono">${s.score.toFixed(2)}</span><span>${esc(s.text)} <span class="text-muted">Page ${s.page}</span></span></li>`).join("")}</ol></details>` : ""}`;
  const go = s => read(s.document, s.page, d.sources.filter(x => x.document === s.document && x.page === s.page).map(x => x.quote || x.text)); box.onclick = e => { if (e.target.dataset.s) { go(d.sources[+e.target.dataset.s]); $("where").scrollIntoView({ block: "center" }); } }; if (d.sources[0] && innerWidth >= 1024) $("stage").scrollTop = 0; if (d.sources[0]) go(d.sources[0]);
}
$("ask").addEventListener("submit", e => { e.preventDefault(); ask($("q").value || $("q").placeholder); });
$("samples").addEventListener("click", e => { if (e.target.tagName === "BUTTON") { $("q").value = e.target.textContent; ask($("q").value); } });
$("prev").onclick = () => read(at.name, at.page - 1); $("next").onclick = () => read(at.name, at.page + 1);
$("docs").addEventListener("click", async e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.doc) read(b.dataset.doc, 1); if (b.dataset.drop) { b.disabled = true; try { docs = (await api(`library/${encodeURIComponent(b.dataset.drop)}/remove`, {})).documents; if (at.name === b.dataset.drop) read("flight-guide.pdf", 1); else list(); } catch (x) { $("added").textContent = x.message; b.disabled = false; } } });
$("pdf").addEventListener("change", async () => {
  const f = $("pdf").files[0]; if (!f) return; $("added").textContent = demo ? "Adding documents works in the live version." : `Reading ${f.name}. A long document can take a minute.`; if (demo) return;
  const form = new FormData(); form.append("file", f); try { const { name } = await api("library/upload", form); await load(); await read(name, 1); $("added").textContent = "Added. You can ask about it now."; } catch (e) { $("added").textContent = e.message; } $("pdf").value = "";
});
$("added").textContent = "Up to 15 MB. Only the first 150 pages are used. The text is sent to Gemini, so do not add private documents.";
load().catch(e => $("results").textContent = e.message);
const h = location.hash.match(/^#(.+)-(\d+)$/); read(h ? decodeURIComponent(h[1]) + ".pdf" : "flight-guide.pdf", h ? +h[2] : 1);
