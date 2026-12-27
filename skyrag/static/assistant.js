// Asks the server. In the preview, or if the AI is not available, a simple matcher answers common questions instead.
import { demo, api, findAirport, findFlight, near, arriving, leaving, unusual, traffic, airline, details, now, plural, feet, kmh, mins, searchGuide, AIRLINES, CODES } from "./data.js";

const ids = l => l.slice(0, 60).map(f => f.id), names = l => l.slice(0, 5).map(f => f.cs).join(", ");
async function simple(q, { here, selected }) {
  const s = q.toLowerCase(), steps = [], out = (answer, scene = {}, sources = []) => ({ answer, scene, sources, steps, simple: true });
  const code = q.match(/\b([A-Z]{3}|[A-Z0-9]{2})\s?\d{2,4}[A-Z]?\b/i), f = (code && findFlight(code[0])) || (/this (plane|flight|aircraft)|\bit\b/.test(s) && selected && traffic.byId.get(selected));
  const place = (() => { const w = q.replace(/[?.,!]/g, "").split(/\s+/); for (let n = 3; n; n--) for (let i = 0; i + n <= w.length; i++) { const t = w.slice(i, i + n).join(" "); if (n === 1 && (t.length < 3 || /^(show|the|are|any|now|for|and|over|from|with|that|this|plane|planes|flight|flights|land|near|above|what|why|which|how|does|map|air|india|tell|about|going|circles|city|big|old|san|new|los)$/i.test(t) || (t.length <= 4 && t === t.toLowerCase() && !/goa|pune|nyc/i.test(t)))) continue; const a = findAirport(t, true); if (a) return a; } return null; })();
  if (f) {
    const d = await details(f.id), n = d.flight; steps.push({ tool: "flight_details", input: { flight: f.cs } });
    const scene = { select: f.id, flights: [f.id], view: { lat: n.lat, lon: n.lon, km: 700 } };
    if (/why|circl|round/.test(s) && d.path_shape.startsWith("circling")) { const [p] = await searchGuide("why planes fly in circles holding"); steps.push({ tool: "search_library", input: { question: "why planes fly in circles" } }); return out(`${f.cs} has made about 6 full turns in the last 30 minutes, so it is likely waiting its turn to land. Controllers use holding patterns when more planes arrive than the runway can take, or when the weather is bad [1].`, scene, [{ ...p, number: 1 }]); }
    return out(`${f.cs}${airline(f) ? ` is an ${airline(f)} flight`.replace("an ", /^[AEIOU]/.test(airline(f)) ? "an " : "a ") : ""}${d.route ? ` from ${d.route.from.city} to ${d.route.to.city}` : ""}. It is at ${feet(n.alt)}, flying at ${kmh(n.speed)}${d.minutes_left && d.route ? `, with about ${mins(d.minutes_left)} to go` : ""}.`, scene);
  }
  if (/unusual|emergency|strange|problem/.test(s) && !/what (does|is)|mean/.test(s)) { const l = unusual(); steps.push({ tool: "unusual_flights", input: {} }); return out(l.length ? `${plural(l.length, "plane")} stand out: ${l.slice(0, 4).map(x => `${x.cs} (${x.why.toLowerCase()})`).join(", ")}. A code does not say what happened, and it can be a mistake.` : "Nothing unusual is showing right now.", { flights: ids(l), view: l[0] && { lat: l[0].lat, lon: l[0].lon, km: 6000 } }); }
  if (/above me|near me|over me|around me/.test(s)) { if (!here) return out("Press “Use my location” first, or name a city."); const l = near({ lat: here[0], lon: here[1] }, 150); steps.push({ tool: "find_flights", input: { place: "me" }, count: l.length }); return out(l.length ? `${plural(l.length, "plane")} within 150 km of you. The closest is ${l[0].cs}, ${Math.round(l[0].km)} km away at ${feet(l[0].alt)}.` : "No planes are showing within 150 km of you.", { flights: ids(l), view: { lat: here[0], lon: here[1], km: 600 } }); }
  const line = Object.entries(AIRLINES).sort((a, b) => b[1].length - a[1].length).find(([, n]) => s.includes(n.toLowerCase()));
  if (line && !place) { const l = traffic.flights.filter(x => x.cs.startsWith(line[0])).map(now); steps.push({ tool: "find_flights", input: { airline: line[1] }, count: l.length }); return out(`${plural(l.length, line[1] + " plane")} in the air on this map.`, { flights: ids(l), view: l[0] && { lat: l[0].lat, lon: l[0].lon, km: 6000 } }); }
  if (place && !/^(why|how)/.test(s)) {
    const way = /leav|depart|tak(e|ing) off/.test(s) ? "leaving" : /land|arriv|coming|going to/.test(s) ? "arriving" : "near"; let l = way === "leaving" ? leaving(place) : way === "arriving" ? arriving(place) : near(place, 150); if (line) l = l.filter(x => x.cs.startsWith(line[0]));
    steps.push({ tool: "find_flights", input: { place: place.city, direction: way }, count: l.length }); const scene = { flights: ids(l), airport: place.iata, view: { lat: place.lat, lon: place.lon, km: way === "near" ? 600 : 900 } };
    if (!l.length) return out(`No planes seem to be ${way === "near" ? "near" : way} ${place.city} right now.`, scene);
    return out(way === "arriving" ? `${plural(l.length, "plane")} ${l.length > 1 ? "are" : "is"} likely coming in to land at ${place.city}. ${l[0].cs} is first, in about ${l[0].eta} minutes.` : way === "leaving" ? `${plural(l.length, "plane")} ${l.length > 1 ? "have" : "has"} likely just left ${place.city}: ${names(l)}.` : `${plural(l.length, "plane")} within 150 km of ${place.city}, including ${names(l)}.`, scene);
  }
  const [p] = await searchGuide(q); steps.push({ tool: "search_library", input: { question: q } });
  if (p.score > .5) return out(p.text.split(". ").slice(0, 3).join(". ").replace(/\.?$/, " [1]."), {}, [{ ...p, number: 1 }]);
  return out("I could not work that out without the AI. Try a city, a flight number, or “anything unusual?”");
}
export async function ask(q, context) {
  if (demo) return simple(q, context);
  try { return await api("ask", { question: q, lat: context.here?.[0], lon: context.here?.[1], selected: (context.selected && traffic.byId.get(context.selected)?.cs) || null }); }
  catch (e) { const r = await simple(q, context); r.warning = e.message; return r; }
}
export const answerHTML = (text, esc) => esc(text).replace(/\[(\d+)\]/g, '<button data-n="$1" class="mx-0.5 inline-flex size-5 items-center justify-center rounded-full bg-chart align-text-top text-xs font-bold text-ground hover:bg-deep" aria-label="Show source $1">$1</button>');
