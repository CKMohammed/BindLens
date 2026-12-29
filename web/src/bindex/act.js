// Bindex at work: it understands the request (plan.js), then does it - an answer from the passages of the documents,
// a report (the same reports as Reports, with the dates and words asked for), a summary, or a search.
// Every number, row and date is taken from the documents by BindLens; the AI only writes the words around them.
import { REPORTS, runReport } from "../reports/run.js";
import { summaryOf, countOf, docsOf } from "../reports/out.js";
import { parseDatesAt, RE, allMatches, amountValue } from "../reports/patterns.js";
import { currentFile, view } from "../state.js";
import { _t, _n, loc } from "../i18n.js";
import { makePlan, cleanQuery } from "./plan.js";
import { brain, streamText, room, summarizer } from "./ai.js";
import { placeOf, ensure, search, pagesOf } from "./library.js";
import { terms, fold } from "./text.js";
import { otherNames } from "./words.js";

const n0 = (v) => Number(v || 0).toLocaleString(loc);
const words = (s) => String(s || "").split(/\s+/).length;

export async function act(text, { scope = "auto", prev = null, signal, up, wantReport = false }) {
  up({ busy: _t("Thinking...") });
  const plan = await makePlan(text, { prev, signal, wantReport });
  const place = placeOf(plan.scope !== "auto" ? plan.scope : scope);
  const ctx = { text, plan, place, signal, up };
  try {
    if (plan.action === "help") return help(ctx);
    if (plan.action === "summary") return await summary(ctx);
    if (plan.action === "report" || plan.action === "find") return await report(ctx);
    return await answer(ctx);
  } finally {
    up({ busy: "", plan });
  }
}

// ---- an answer from the documents
async function answer(ctx) {
  const { text, plan, signal, up } = ctx;
  let place = ctx.place;
  up({ busy: _t("Looking in {0}...", place.label) });
  await ensure(place.list, { signal, progress: (n, of, name) => up({ busy: _t("Reading {0} of {1}: {2}", n, of, name) }) });
  const q = [{ t: text, w: 1 }, ...(plan.keywords || []).map(k => ({ t: k, w: 0.9 })), ...(plan.query ? [{ t: plan.query, w: 1.5 }] : []),
    ...otherNames(text + " " + (plan.keywords || []).join(" ")).map(t => ({ t, w: 0.6 }))];
  const phrases = [plan.query, ...(plan.keywords || []).filter(k => /\s/.test(k))].filter(Boolean);
  let res = await search(place.list, { q, phrases, k: 6 });
  let wider = false;
  if (!res.hits.length && place.kind !== "all") {
    const all = placeOf("all");
    await ensure(all.list, { signal, progress: (n, of, name) => up({ busy: _t("Reading {0} of {1}: {2}", n, of, name) }) });
    res = await search(all.list, { q, phrases, k: 6 });
    if (res.hits.length) { wider = true; place = all; }
  }
  if (signal?.aborted) return;
  const hits = res.hits;
  if (!hits.length) {
    up({ kind: "answer", hits: [], text: _t("I could not find anything about it in {0}. Try other words, or ask me for a report.", place.label) });
    return;
  }
  const lead = wider ? _t("It is not in this book; I found it in other books.") + " " : "";
  if (brain.value.state === "ready") {
    up({ kind: "answer", hits, terms: res.terms, text: lead, busy: _t("Writing...") });
    const budget = room() * 3.4;
    let ctxt = "", used = [];
    for (const [i, h] of hits.entries()) {
      const piece = `[${i + 1}] (${h.fn}, ${_t("page")} ${h.p + 1})\n${h.t}\n\n`;
      if (ctxt.length + piece.length > budget && used.length) break;
      ctxt += piece; used.push(h);
    }
    const prompt = `Passages from the person's documents:\n\n${ctxt}Question: ${text}\n\nAnswer using only these passages. Put [n] after each fact. If the passages do not answer it, say so and say what they do contain.`;
    const out = await streamText(prompt, { signal, onText: (s) => up({ text: lead + s }) });
    up({ kind: "answer", hits: used, terms: res.terms, text: lead + out });
    return;
  }
  // without AI: the sentences that answer best, each with its document and page - and honestly, what is not there
  const missing = missingWords(text, hits);
  const say = missing.length ? _t("I did not find \"{0}\"; this is the closest in your documents:", missing.join(", ")) : _t("This is what your documents say:");
  up({ kind: "answer", hits, terms: res.terms, text: lead + say, extract: bestSentences(hits, res.terms, 3, text) });
}

// the words of the question that no passage has (in any of their names)
const GENERIC = /^(cuest|cuestan|val|vale|valen|cost|costs|dic|dice|say|said|sobre|about|tien|have|has|hay|there|puedo|can|cual|which|cuand|when|quien|who|cuant|how|much|many|dond|where|habl|speak|mencion|mention|pon|put|escrib|writ|segun|according|cosa|thing|algo|something|tod|all|nad|nothing)$/;
function missingWords(text, hits) {
  const have = new Set(hits.flatMap(h => terms(h.t)));
  const out = [];
  for (const raw of cleanQuery(text).split(/\s+/)) {
    const ws = terms(raw);
    if (!ws.length) continue;
    const w = ws[0];
    if (w.length < 4 || GENERIC.test(w) || /^\d+$/.test(w)) continue;
    const names = [w, ...otherNames(raw).flatMap(x => terms(x))];
    if (!names.some(x => have.has(x) || [...have].some(h => h.length > 4 && x.length > 4 && (h.startsWith(x) || x.startsWith(h))))) out.push(raw.replace(/[^\p{L}\p{N} '-]/gu, ""));
  }
  return [...new Set(out)].slice(0, 3);
}

function bestSentences(hits, qterms, n, question = "") {
  const want = new Set(qterms || []);
  const fq = fold(question);
  const money = /\b(cuanto|cuanta|cuantos|how much|importe|precio|price|cost|coste|total|pagar|pay)\b/.test(fq);
  const when = /\b(cuando|when|fecha|date|plazo|deadline|vence|expir|until|hasta)\b/.test(fq);
  const out = [];
  hits.slice(0, 4).forEach((h, i) => {
    for (const s of h.t.replace(/\n+/g, " ").split(/(?<=[.!?;])\s+(?=[A-ZÁÉÍÓÚÑ0-9«"“(])/)) {
      const ws = terms(s);
      if (!ws.length || s.length < 12) continue;
      let hit = ws.filter(w => want.has(w)).length;
      if (!hit && ((money && allMatches(RE.Amounts, s).length) || (when && parseDatesAt(s).length))) hit = 0.6;
      if (!hit) continue;
      let score = (hit / Math.sqrt(ws.length)) * (1 - i * 0.12);
      if (money && allMatches(RE.Amounts, s).length) score *= 1.9;
      if (when && parseDatesAt(s).length) score *= 1.7;
      out.push({ s: s.trim().slice(0, 320), i, score });
    }
  });
  out.sort((a, b) => b.score - a.score);
  const seen = new Set();
  return out.filter(x => { const k = fold(x.s).slice(0, 60); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, n);
}

// ---- a report
const KEEP_WORDS = /^(informe|reporte|report|lista|list|listado|tabla|table|todos|todas|all|haz|hazme|dame|saca|crea|genera|make|give|show|list|de|del|los|las|el|la|y|and|con|with|por|of|the|in|en|este|esta|libro|book|documento|document|biblioteca|library)$/;

// "everything that speaks of pets": the sentences of the library about it (with its other names), as a report
const MENTIONS = { id: "mentions", icon: "search", ask: true };
async function mentions(list, q, plan, { signal, up }) {
  await ensure(list, { signal, progress: (n, of, name) => up({ busy: _t("Reading {0} of {1}: {2}", n, of, name) }) });
  const want = [{ t: q, w: 1.4 }, ...(plan.keywords || []).map(k => ({ t: k, w: 0.9 })), ...otherNames(q + " " + (plan.keywords || []).join(" ")).map(t => ({ t, w: 0.6 }))];
  const res = await search(list, { q: want, phrases: [q], k: 60, perFile: 12 });
  const keep = new Set(res.terms);
  const rows = [], seen = new Set();
  for (const h of res.hits) {
    for (const sx of h.t.replace(/\n+/g, " ").split(/(?<=[.!?;])\s+/)) {
      const ws = terms(sx);
      if (!ws.some(w => keep.has(w))) continue;
      const k = h.f + "|" + fold(sx).slice(0, 80);
      if (seen.has(k)) continue;
      seen.add(k);
      rows.push({ cells: [sx.trim().slice(0, 400), h.fn.replace(/\.[^.]+$/, ""), String(h.p + 1)], go: { bookId: h.b, fileId: h.f, page: h.p, q: q.split(/\s+/)[0] } });
    }
  }
  return { columns: [_t("The line"), _t("Document"), _t("Page")], rows };
}

async function report(ctx) {
  const { plan, signal, up } = ctx;
  let place = ctx.place;
  let def = plan.report === "mentions" ? { ...MENTIONS, title: _t("What your documents say about it") } : REPORTS.find(r => r.id === plan.report) || REPORTS.find(r => r.id === "find");
  const q = def.ask ? (plan.query || cleanQuery(ctx.text)) : "";
  up({ busy: _t("Making the report: {0}...", def.title) });
  const progress = (n, of, name) => up({ busy: _t("Reading {0} of {1}: {2}", n + 1, of, name) });
  const make = (list) => def.id === "mentions" ? mentions(list, q, plan, ctx) : runReport(def.id, list, { q, progress });
  let rep = await make(place.list);
  if (signal?.aborted) return;
  const notes = [];
  if (!countOf(rep) && def.id === "find" && q) {
    const m = await mentions(place.list, q, plan, ctx);
    if (m.rows.length) { rep = m; def = { ...MENTIONS, title: _t("What your documents say about it") }; notes.push(_t("\"{0}\" is not written as such; these are the lines about it.", q)); }
  }
  // nothing in the open book (and no book was named): the whole library
  if (!countOf(rep) && plan.scope === "auto" && place.kind !== "all") {
    const all = placeOf("all");
    const again = await make(all.list);
    if (signal?.aborted) return;
    if (countOf(again)) { rep = again; notes.push(_t("There was nothing in {0}, so I looked in all books.", place.label)); place = all; }
  }
  const title = plan.title && plan.title.length < 70 ? plan.title : def.id === "mentions" ? _t("What your documents say about \"{0}\"", q) : (def.title || "") + (def.ask && q ? `: ${q}` : "");
  rep = { ...rep, id: def.id, title, where: place.label, by: "bindex" };
  if ((plan.from || plan.to) && rep.rows && rep.rows.length) {
    const f = byDates(rep, plan.from, plan.to);
    if (f) { rep = f.rep; notes.push(f.note); }
  }
  if (!def.ask && rep.rows && rep.rows.length) {
    const nar = narrow(rep, ctx.text, def.id, plan);
    if (nar) { rep = nar.rep; notes.push(nar.note); }
  }
  const figures = summaryOf(rep);
  up({ kind: "report", rep, figures, notes, text: "" });
  const n = countOf(rep);
  if (!n) { up({ text: _t("There is nothing for this report in {0}.", place.label) }); return; }
  const facts = factsFor(rep, figures, notes);
  if (brain.value.state === "ready") {
    up({ busy: _t("Writing...") });
    const prompt = `Facts of a report that BindLens made from the person's documents (counted exactly):\n${facts}\n\nWrite two or three short sentences for the top of the report: what it shows, the figures that matter, and anything that needs attention soon. Use only these facts; no [n].`;
    await streamText(prompt, { signal, onText: (s) => up({ text: s }), maxTokens: 220 });
  } else up({ text: templateNote(rep, figures) });
}

// the rows with a date in the range (the dates of the row, or the ones written in its cells)
function byDates(rep, from, to) {
  const a = from ? new Date(from + "T00:00:00") : new Date(1900, 0, 1), b = to ? new Date(to + "T23:59:59") : new Date(2200, 0, 1);
  let dated = 0;
  const rows = rep.rows.filter(r => {
    const ds = r.date ? [r.date] : r.cells.flatMap(c => parseDatesAt(String(c ?? "")).map(d => d.date));
    if (ds.length) dated++;
    return ds.some(d => d >= a && d <= b);
  });
  const span = (from ? new Date(from).toLocaleDateString(loc) : "…") + " – " + (to ? new Date(to).toLocaleDateString(loc) : "…");
  if (!dated) return { rep, note: _t("These rows have no dates, so all of them are here (you asked for {0}).", span) };
  return { rep: { ...rep, rows, title: rep.title + ` (${span})` }, note: _t("Only the rows with a date between {0}.", span) };
}

// "vencimientos de los seguros": the rows that speak of seguros (in the row, its document or its book)
const KIND_PREFIX = /^(vencim|caduc|deadlin|expir|renov|contact|correo|email|telef|phone|movil|mobil|direcc|addres|import|diner|money|factur|invoic|paym|expens|referenc|duplic|resalt|subray|highlight|status|estad|formulari|missing|numer|number|cuant|seman|month|trimestr|quarter|pendient|pending|proxim|ultim|person|peopl|empres|compan|enlac|tabla|table)/;
const KIND_EXACT = new Set(["end", "ends", "ending", "termin", "terminan", "acab", "acaban", "finaliz", "finalizan", "expir", "vence", "vencen", "plazo", "due", "pago", "gast", "preci", "pric", "total", "fech", "date", "dat", "nombr", "name", "link", "not", "nota", "note", "marc", "mark", "form", "falt", "id", "ids", "mes", "ano", "year", "hoy", "today", "week", "next", "last", "tabl"]);
const isKindWord = (w) => KIND_EXACT.has(w) || KIND_PREFIX.test(w);
function narrow(rep, text, id, plan) {
  const def = REPORTS.find(r => r.id === id);
  const own = new Set(terms((def?.title || "") + " " + (def?.desc || "")));
  const shown = new Map();
  for (const raw of cleanQuery(text).split(/\s+/)) {
    for (const w of terms(raw)) {
      if (w.length > 2 && !own.has(w) && !isKindWord(w) && !KEEP_WORDS.test(fold(raw)) && !/^\d+$/.test(w)) shown.set(w, raw);
    }
  }
  if (!shown.size) return null;
  const want = new Set(shown.keys());
  for (const raw of shown.values()) for (const x of otherNames(raw)) for (const w of terms(x)) if (w.length > 2) want.add(w);
  for (const k of plan.keywords || []) for (const w of terms(k)) if (w.length > 2 && !isKindWord(w) && !own.has(w)) want.add(w);
  const list = [...want];
  const rows = rep.rows.filter(r => {
    const hay = terms(r.cells.join(" "));
    return hay.some(h => list.some(w => h === w || (w.length > 3 && h.startsWith(w))));
  });
  const say = [...shown.values()].join(" ");
  if (!rows.length) return { rep, note: _t("No row speaks of \"{0}\", so all of them are here.", say) };
  if (rows.length === rep.rows.length) return null;
  return { rep: { ...rep, rows }, note: _t("Only the rows that speak of \"{0}\".", say) };
}

function factsFor(rep, figures, notes) {
  const lines = [`Report: ${rep.title}`, `Where: ${rep.where}`, `Rows: ${countOf(rep)} in ${docsOf(rep)} documents`];
  for (const f of figures) lines.push(`${f.l}: ${f.v}`);
  for (const n of notes) lines.push(`Note: ${n}`);
  if (rep.rows) {
    const cols = rep.columns || [];
    const sample = rep.id === "deadlines" ? [...rep.rows].filter(r => r.date).sort((a, b) => a.date - b.date).filter(r => r.date >= new Date(Date.now() - 864e5 * 60)).slice(0, 8) : rep.rows.slice(0, 8);
    lines.push(`Columns: ${cols.join(" | ")}`);
    for (const r of sample) lines.push("- " + r.cells.map(c => String(c ?? "").replace(/\s+/g, " ").slice(0, 70)).join(" | "));
  }
  return lines.join("\n");
}

function templateNote(rep, figures) {
  const n = countOf(rep), d = docsOf(rep);
  const docs = _n(d, "{0} document", "{0} documents", n0(d));
  let s = _t("{0} from {1}.", _n(n, "{0} row", "{0} rows", n0(n)), docs);
  if (rep.id === "deadlines") {
    const bad = rep.rows.filter(r => r.st === "bad").length, warn = rep.rows.filter(r => r.st === "warn").length;
    s += " " + _t("{0} already past or today, {1} in the next 30 days.", n0(bad), n0(warn));
    const next = rep.rows.filter(r => r.date && r.date >= new Date(new Date().toDateString())).sort((a, b) => a.date - b.date)[0];
    if (next) s += " " + _t("The next one: {0}, {1} ({2}).", String(next.cells[4] || "").slice(0, 60), String(next.cells[2] || "").toLowerCase(), next.date.toLocaleDateString(loc));
  } else if (rep.id === "money") {
    const big = figures.find(f => f.l === _t("The largest"));
    if (big) s += " " + _t("The largest amount: {0}.", big.v);
  } else if (rep.id === "contacts") {
    s = _t("{0} people and contacts from {1}.", n0(n), docs);
  }
  return s;
}

// ---- a summary of the open document (or the first documents of the book)
async function summary(ctx) {
  const { place, signal, up } = ctx;
  const f = view.value === "book" && currentFile.value ? currentFile.value : null;
  if (!f) { up({ kind: "answer", text: _t("Open a document first, then ask me to summarise it.") }); return; }
  up({ busy: _t("Reading \"{0}\"...", f.name) });
  const pages = await pagesOf(f);
  const all = pages.join("\n").trim();
  if (!all) { up({ kind: "answer", text: _t("\"{0}\" has no words to read (a scan? Scan it with words first).", f.name) }); return; }
  const doc = { f, pages: pages.length, words: words(all) };
  if (brain.value.state === "ready") {
    up({ kind: "summary", doc, text: "", busy: _t("Writing...") });
    const budget = Math.floor(room() * 3.2);
    let source = all;
    if (all.length > budget) {
      // long: a few points of each part, then the summary of those points
      const parts = [], size = Math.max(2500, budget - 400);
      for (let i = 0; i < all.length && parts.length < 10; i += size) parts.push(all.slice(i, i + size));
      const sm = await summarizer();
      const notes = [];
      for (const [i, p] of parts.entries()) {
        if (signal?.aborted) return;
        up({ busy: _t("Reading part {0} of {1}...", i + 1, parts.length) });
        try {
          notes.push(sm ? await sm.summarize(p, { context: f.name }) : await streamText(`Write the 3 most important points of this part of "${f.name}", as short bullet points, only from the text:\n\n${p}`, { signal, maxTokens: 160 }));
        } catch (e) { if (signal?.aborted) return; }
      }
      source = notes.join("\n");
      up({ busy: _t("Writing...") });
    }
    const prompt = `Text of the document "${f.name}" (${pages.length} pages):\n\n${source}\n\nSummarise it for the person: one sentence saying what it is, then the 3 to 6 points that matter most (dates, amounts, people, obligations) as bullet points. Use only the text.`;
    const out = await streamText(prompt, { signal, onText: (s) => up({ text: s }), maxTokens: 380 });
    up({ text: out });
    return;
  }
  // without AI: the sentences that say most, and the dates, amounts and emails of the document
  up({ kind: "summary", doc, text: "", extract: centralSentences(all, 4).map(s => ({ s })), keyFacts: keyFactsOf(all) });
}

function centralSentences(text, n) {
  const sents = text.replace(/\n+/g, " ").split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ0-9«"“(])/).map(s => s.trim()).filter(s => s.length > 30 && s.length < 400);
  if (!sents.length) return [];
  const df = new Map();
  const ts = sents.map(s => { const t = new Set(terms(s)); for (const w of t) df.set(w, (df.get(w) || 0) + 1); return t; });
  const N = sents.length;
  const scored = sents.map((s, i) => {
    let sc = 0;
    for (const w of ts[i]) { const d = df.get(w); if (d > 1) sc += Math.log(N / d) * Math.min(d, 6); }
    return { s, i, sc: sc / Math.sqrt(ts[i].size + 4) * (i < 3 ? 1.25 : 1) };
  });
  return scored.sort((a, b) => b.sc - a.sc).slice(0, n).sort((a, b) => a.i - b.i).map(x => x.s);
}

function keyFactsOf(text) {
  const dates = [...new Map(parseDatesAt(text).map(d => [d.text, d])).values()].slice(0, 6).map(d => d.text);
  const amounts = [...new Set(allMatches(RE.Amounts, text).map(m => m.v.trim()))].map(v => ({ v, n: amountValue(v) || 0 })).sort((a, b) => b.n - a.n).slice(0, 5).map(x => x.v);
  const emails = [...new Set(allMatches(RE.Emails, text).map(m => m.v))].slice(0, 4);
  return [
    dates.length && { l: _t("Dates"), v: dates.join(" · ") },
    amounts.length && { l: _t("Amounts"), v: amounts.join(" · ") },
    emails.length && { l: _t("Emails"), v: emails.join(" · ") },
  ].filter(Boolean);
}

function help({ up }) {
  up({ kind: "help", text: _t("I am Bindex. I read the documents of your books here, on this computer, and I can:") });
}
