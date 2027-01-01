// Bindex's index: every page of the library cut in passages, with the words of each (BM25, as search engines do).
// It lives in its own worker, so building it and searching it never stops the page.
// Messages: {id, t: "add" | "drop" | "search" | "stats" | "has", ...} -> {id, ok, v}
import { fold, terms, passagesOf, near } from "./text.js";
import { valuesOfPage, test, figuresOf, fitsFilters } from "./numbers.js";

const P = [];                 // passages: {k, f, b, fn, bn, p, t, n} (null when dropped)
const post = new Map();       // term -> [pid, tf, pid, tf, ...]
const df = new Map();         // term -> passages that have it
const byKey = new Map();      // file key -> [pid...]
const keyOfFile = new Map();  // file id -> its key now (a changed file gets a new key: the old passages go)
const nameOf = new Map();     // file id -> the words of its name (a question that names the document finds it first)
const pagesOfKey = new Map(); // file key -> {f, b, fn, pages: [text]} (for questions about numbers: every value, exactly)
let live = 0, totalLen = 0;

function add(docs) {
  for (const d of docs) {
    if (byKey.has(d.k)) drop([d.k]);
    const was = keyOfFile.get(d.f);
    if (was && was !== d.k) drop([was]);
    keyOfFile.set(d.f, d.k);
    nameOf.set(d.f, new Set(terms(String(d.fn || "").replace(/\.[^.]+$/, ""))));
    pagesOfKey.set(d.k, { f: d.f, b: d.b, fn: d.fn, pages: d.pages.map(x => x.text || "") });
    const ids = [];
    // 1.0: the words of the document's name and of its book count as words of its first passage, so a word that is only
    // in the name ("Invoice 4502 - Cleaning") still finds the document
    const title = terms(String(d.fn || "").replace(/\.[^.]+$/, "") + " " + (d.bn || ""));
    for (const page of d.pages) {
      for (const t of passagesOf(page.text)) {
        const ws = ids.length ? terms(t) : [...title, ...terms(t)];
        if (!ws.length) continue;
        const pid = P.length;
        P.push({ k: d.k, f: d.f, b: d.b, fn: d.fn, bn: d.bn, p: page.p, t, n: ws.length });
        ids.push(pid);
        live++; totalLen += ws.length;
        const tf = new Map();
        for (const w of ws) tf.set(w, (tf.get(w) || 0) + 1);
        for (const [w, c] of tf) {
          let a = post.get(w);
          if (!a) post.set(w, a = []);
          a.push(pid, c);
          df.set(w, (df.get(w) || 0) + 1);
        }
      }
    }
    byKey.set(d.k, ids);
  }
}

function drop(keys) {
  for (const k of keys) {
    const ids = byKey.get(k);
    if (!ids) continue;
    for (const pid of ids) {
      const x = P[pid];
      if (!x) continue;
      for (const w of new Set(terms(x.t))) df.set(w, Math.max(0, (df.get(w) || 1) - 1));
      live--; totalLen -= x.n;
      P[pid] = null;
    }
    byKey.delete(k);
    pagesOfKey.delete(k);
  }
}

// a question about numbers: every value of these files that fits it, checked one by one
function numbers({ files = [], q }) {
  const want = new Set(files), all = [], hits = [], docs = new Map();
  for (const [k, d] of pagesOfKey) {
    if (!want.has(d.f) || keyOfFile.get(d.f) !== k) continue;
    const st = {}, vals = [];
    d.pages.forEach((text, p) => {
      const head = text.slice(0, 400) + " " + d.fn;
      for (const x of valuesOfPage(text, q, st)) vals.push({ x, p, head });
    });
    // "del aula 2.3": when the rows themselves say which room, the row decides (not the top of the page)
    const fl = q.filters || [];
    const inRows = fl.filter(t => /\d/.test(t) && vals.some(v => fitsFilters(v.x.line, [t])));
    const others = fl.filter(t => !inRows.includes(t));
    for (const { x, p, head } of vals) {
      if (!fitsFilters(x.line, inRows) || !fitsFilters(x.line + " " + head, others)) continue;
      const it = { v: x.v, raw: x.raw, line: x.line.slice(0, 220), f: d.f, b: d.b, fn: d.fn, p };
      all.push(it);
      if (test(q, x.v)) { hits.push(it); docs.set(d.f, (docs.get(d.f) || 0) + 1); }
    }
  }
  const pick = q.op ? hits : all;
  const fig = figuresOf(pick);
  const ext = (cmp) => pick.reduce((m, x) => (m == null || cmp(x.v, m.v) ? x : m), null);
  const top = (cmp) => all.reduce((m, x) => (m == null || cmp(x.v, m.v) ? x : m), null);
  return { considered: all.length, n: hits.length, figures: fig, max: fig && ext((a, b) => a > b), min: fig && ext((a, b) => a < b),
    allMax: top((a, b) => a > b), allMin: top((a, b) => a < b),
    docs: docs.size, list: (q.op ? hits : all).slice(0, 400) };
}

// the words of the question, and the words of the library that are almost the same (a typo, a longer form)
function expand(list) {
  const out = new Map();
  const vocab = [...post.keys()];
  for (const { t, w = 1 } of list) {
    for (const s of terms(t)) {
      if (post.has(s)) out.set(s, Math.max(out.get(s) || 0, w));
      if (s.length < 4 || w < 0.85) continue;
      let extra = 0;
      for (const v of vocab) {
        if (v === s || extra > 24) continue;
        if (v.startsWith(s) && v.length - s.length <= 6) { out.set(v, Math.max(out.get(v) || 0, w * 0.55)); extra++; }
        else if (near(v, s)) { out.set(v, Math.max(out.get(v) || 0, w * 0.7)); extra++; }
      }
    }
  }
  return out;
}

function search({ q = [], phrases = [], files = null, books = null, k = 8, perFile = 3 }) {
  if (!live) return { hits: [], terms: [] };
  const want = expand(q);
  const avg = totalLen / Math.max(1, live);
  const score = new Map(), hitsOf = new Map();
  const k1 = 1.2, b = 0.75;
  const fOk = files && new Set(files), bOk = books && new Set(books);
  for (const [w, weight] of want) {
    const a = post.get(w);
    const n = df.get(w) || 0;
    if (!a || !n) continue;
    const idf = Math.log(1 + (live - n + 0.5) / (n + 0.5));
    for (let i = 0; i < a.length; i += 2) {
      const pid = a[i], x = P[pid];
      if (!x || (fOk && !fOk.has(x.f)) || (bOk && !bOk.has(x.b))) continue;
      const tf = a[i + 1];
      const s = weight * idf * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * x.n / avg));
      score.set(pid, (score.get(pid) || 0) + s);
      hitsOf.set(pid, (hitsOf.get(pid) || 0) + 1);
    }
  }
  const ph = phrases.map(fold).filter(s => s.length > 2);
  const qwords = new Set(q.filter(x => (x.w || 1) >= 0.85).flatMap(x => terms(x.t)));
  const nameHit = new Map();
  for (const [f, ws] of nameOf) { let n = 0; for (const w of ws) if (qwords.has(w)) n++; if (n) nameHit.set(f, n); }
  const ranked = [];
  for (const [pid, s0] of score) {
    const x = P[pid];
    let s = s0 * (1 + 0.35 * ((hitsOf.get(pid) || 1) - 1));
    const nh = nameHit.get(x.f);
    if (nh) s *= 1 + 0.45 * Math.min(nh, 3);
    if (ph.length) { const ft = fold(x.t); for (const p of ph) if (ft.includes(p)) s *= 1.6; }
    ranked.push([pid, s]);
  }
  ranked.sort((a, c) => c[1] - a[1]);
  // not all from one file: a few from each, the best first
  const per = new Map(), hits = [];
  for (const [pid, s] of ranked) {
    const x = P[pid];
    const c = per.get(x.f) || 0;
    if (c >= perFile) continue;
    per.set(x.f, c + 1);
    // the start of the next passage of the same page: a sentence cut at the end can be read whole
    const nx = P[pid + 1];
    const after = nx && nx.k === x.k && nx.p === x.p ? nx.t.split(/\s+/).slice(0, 60).join(" ") : "";
    hits.push({ f: x.f, b: x.b, fn: x.fn, bn: x.bn, p: x.p, t: x.t, c: after, s: Math.round(s * 100) / 100 });
    if (hits.length >= k) break;
  }
  // each word with its weight: how much it was asked for, times how rare it is (a rare word says more)
  const idfOf = (w) => { const n = df.get(w) || 0; return Math.log(1 + (live - n + 0.5) / (n + 0.5)); };
  let top = 0; for (const w of want.keys()) top = Math.max(top, idfOf(w));
  return { hits, terms: [...want.entries()].map(([t, w]) => { const r = idfOf(t) / (top || 1); return [t, Math.round(w * (0.35 + 0.65 * r) * 100) / 100, Math.round(r * 100) / 100]; }) };
}

self.onmessage = (e) => {
  const { id, t } = e.data || {};
  try {
    let v = null;
    if (t === "add") { add(e.data.docs || []); v = live; }
    else if (t === "drop") { drop(e.data.keys || []); v = live; }
    else if (t === "dropFiles") { drop((e.data.files || []).map(f => keyOfFile.get(f)).filter(Boolean)); v = live; }
    else if (t === "has") v = (e.data.keys || []).filter(k => byKey.has(k));
    else if (t === "search") v = search(e.data.q || {});
    else if (t === "numbers") v = numbers(e.data);
    else if (t === "stats") v = { passages: live, files: byKey.size };
    self.postMessage({ id, ok: true, v });
  } catch (err) {
    self.postMessage({ id, ok: false, v: String(err && err.message || err) });
  }
};
