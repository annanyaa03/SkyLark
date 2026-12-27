import { $, esc, demo, api, plural, searchGuide } from "./data.js";
const SAMPLES = ["What does the code 7700 mean?", "Why are flights west slower?", "What is a go-around?", "How much luggage can I take?"]; let docs = [], at = { name: "flight-guide.pdf", page: 1 }, marks = [], turn = 0, guide = null;
const best = (text, q) => { const w = q.toLowerCase().match(/[a-z0-9]{4,}/g) || []; return text.split(/(?<=\.) /).map(s => [w.filter(x => s.toLowerCase().includes(x)).length, s]).sort((a, b) => b[0] - a[0])[0][1]; };
const nice = n => n.replace(/\.pdf$/, "").replace(/-/g, " ").replace(/^./, c => c.toUpperCase());
$("samples").innerHTML = SAMPLES.map(s => `<button class="link min-h-9 text-left font-normal!">${esc(s)}</button>`).join("");

async function text(name, page) { if (!demo) return api(`library/${encodeURIComponent(name)}/${page}`); guide ||= await searchGuide("x"); const p = guide.filter(x => x.page === page).sort((a, b) => a.order - b.order); return { text: p.map(x => `${x.title} ${x.text}`).join(" "), pages: 8 }; }
async function read(name, page, highlight = []) {
  at = { name, page }; marks = highlight; try {
    const d = await text(name, page), m = marks.map(q => [d.text.indexOf(q), q.length]).filter(x => x[0] >= 0).sort((a, b) => a[0] - b[0]); let out = "", i = 0; for (const [s, n] of m) { if (s < i) continue; out += esc(d.text.slice(i, s)) + `<mark class="bg-course/30 px-0.5 text-ink">${esc(d.text.slice(s, s + n))}</mark>`; i = s + n; }
    $("where").textContent = `${nice(name)}, page ${page}`; $("text").innerHTML = (out + esc(d.text.slice(i))) || "This page has no text."; $("prev").disabled = page < 2; $("next").disabled = page >= d.pages; $("open").hidden = demo; $("open").href = `documents/${encodeURIComponent(name)}#page=${page}`; list();
  } catch (e) { $("where").textContent = nice(name); $("text").textContent = e.message; }
}
function list() { $("docs").innerHTML = docs.map(d => `<li class="flex items-center gap-2 border-b pt-2 border-line"><button data-doc="${esc(d.name)}" class="min-h-12 flex-1 text-left ${d.name === at.name ? "font-bold text-chart" : "hover:underline"}">${esc(nice(d.name))}<span class="block pb-2 text-sm font-normal text-muted">${plural(d.pages, "page")}</span></button>${d.fixed ? "" : `<button data-drop="${esc(d.name)}" class="link min-h-9 text-sm font-normal!">Remove</button>`}</li>`).join(""); }
function results(r) { $("results").innerHTML = r ? `<table class="w-full text-left"><thead><tr class="border-b border-line text-muted"><th class="py-2 font-normal">Measure</th><th class="font-normal">With the library</th><th class="font-normal">Without</th></tr></thead><tbody>${r.map(x => `<tr class="border-b border-line"><td class="py-2">${esc(x[0])}</td><td class="font-bold">${esc(x[1])}</td><td>${esc(x[2])}</td></tr>`).join("")}</tbody></table>` : "No results yet. Run evaluate to test 20 questions with and without the library. The scores will appear here."; }
async function load() { const d = demo ? { documents: [{ name: "flight-guide.pdf", pages: 8, fixed: true }], results: null } : await api("library"); docs = d.documents; list(); results(d.results); }

async function ask(q) {
  q = q.trim(); if (!q) return; const id = ++turn, box = $("answer"); box.hidden = false; box.innerHTML = `<p class="waiting text-lg">Searching the documents…</p>`; let d;
  try {
    if (demo) { const [p] = await searchGuide(q); d = p.score > .5 ? { found: true, answer: best(p.text, q), sources: [{ ...p, quote: best(p.text, q) }], searched: [] } : { found: false, answer: "The documents do not cover that.", sources: [], searched: [] }; }
    else d = await api("library/ask", { question: q });
  } catch (e) { if (id === turn) box.innerHTML = `<p class="text-lg font-bold text-emergency">No answer this time.</p><p class="mt-1">${esc(e.message)}</p>`; return; }
  if (id !== turn) return;
  box.innerHTML = `<p class="settle text-xl leading-relaxed md:text-2xl">${esc(d.answer)}</p>${d.sources.length ? `<p class="mt-3">Source: ${d.sources.map((s, i) => `<button data-s="${i}" class="link">${esc(nice(s.document))}, page ${s.page}</button>`).join(", ")}</p>` : ""}${demo ? `<p class="mt-3 text-sm text-muted">Preview: this matches words. The live version searches by meaning and uses AI.</p>` : ""}
    ${d.searched.length ? `<details class="mt-4"><summary class="text-muted">How this was found</summary><ol class="mt-2">${d.searched.map(s => `<li class="grid grid-cols-[4rem_minmax(0,1fr)] gap-3 border-t border-chart/30 py-3 text-[15px] leading-relaxed"><span class="font-mono">${s.score.toFixed(2)}</span><span>${esc(s.text)} <span class="text-muted">Page ${s.page}</span></span></li>`).join("")}</ol></details>` : ""}`;
  const go = s => read(s.document, s.page, d.sources.filter(x => x.document === s.document && x.page === s.page).map(x => x.quote || x.text)); box.onclick = e => { if (e.target.dataset.s) { go(d.sources[+e.target.dataset.s]); $("where").scrollIntoView({ block: "center" }); } }; if (d.sources[0]) go(d.sources[0]);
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
