// The library as Bindex reads it: the words of every page, put in its index (in a worker) the first time,
// and the places to look (this document, this book, all books).
import { S } from "./say.js";
import { wordsOf, onDocChange } from "../docs.js";
import { books, currentBook, currentFile, view, openBooks } from "../state.js";
import { isPaged } from "../util.js";
import { isSheet, sheetLines } from "../reports/run.js";
import { _t } from "../i18n.js";

let worker = null, seq = 0;
const waiting = new Map();
function call(t, data = {}) {
  if (!worker) {
    worker = new Worker(new URL("./index.worker.js", import.meta.url), { type: "module" });
    worker.onmessage = (e) => { const w = waiting.get(e.data.id); if (!w) return; waiting.delete(e.data.id); e.data.ok ? w.ok(e.data.v) : w.bad(new Error(e.data.v)); };
  }
  const id = ++seq;
  return new Promise((ok, bad) => { waiting.set(id, { ok, bad }); worker.postMessage({ id, t, ...data }); });
}

export const keyOf = (f) => f.id + ":" + (f.md5 || f.modified || "");
// a document changed here (its words read from a scan, its text edited): read again next time
try { onDocChange((fileId, what) => { if (worker && fileId && what !== "marks") call("dropFiles", { files: [fileId] }); }); } catch (e) {}
const wordless = new Set();   // documents without any words (scans not read yet)
export function noWords(list) { const ids = new Set(list.flatMap(b => b.files.map(f => f.id))); return [...wordless].filter(x => ids.has(x.split("|")[0])).map(x => x.split("|").slice(1).join("|")); }
const readable = (f) => isPaged(f.kind) && f.kind !== "image" && (!f.size || f.size < 40e6);

// where to look: "doc" (the open document), "book" (the open book), "all", or "auto" (the open book, else all)
export function placeOf(kind = "auto") {
  const b = currentBook.value, f = currentFile.value;
  const inBook = view.value === "book" && b;
  if (kind === "doc" && inBook && f) return { kind: "doc", list: [{ ...b, files: [f] }], label: S("Document: {0}", f.name) };
  if ((kind === "book" || kind === "doc" || kind === "auto") && inBook) return { kind: "book", list: [b], label: S("Book: {0}", b.name) };
  const list = openBooks();
  return { kind: "all", list, label: list.length < books.value.length ? S("All books (not the {0} locked)", books.value.length - list.length) : S("All books") };
}

// put in the index what is not there yet; first what is already read (instant), then the rest one by one
// several files at once (downloads overlap), the small ones first
async function pool(items, n, fn, signal) {
  let i = 0;
  const run = async () => { while (i < items.length && !signal?.aborted) { const x = items[i++]; try { await fn(x); } catch (e) {} } };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, run));
}
const reading = new Map();   // file id -> the reading in progress (never twice the same file)
const cannot = new Set();    // files that could not be read (broken): not waited for again
function readOne(x) {
  if (!reading.has(x.f.id)) reading.set(x.f.id, (async () => {
    try { const w = await textOf(x.f, false); if (w) await call("add", { docs: [docOf(x, w)] }); else cannot.add(keyOf(x.f)); }
    catch (e) { cannot.add(keyOf(x.f)); throw e; }
    finally { reading.delete(x.f.id); }
  })());
  return reading.get(x.f.id);
}

// put in the index what is already read (instant); say what is still to read
export async function ensure(list, { progress = () => {}, signal, cachedOnly = false } = {}) {
  const files = list.flatMap(b => b.files.filter(readable).map(f => ({ b, f })));
  const have = new Set(await call("has", { keys: files.map(x => keyOf(x.f)) }));
  const todo = files.filter(x => !have.has(keyOf(x.f)) && !cannot.has(keyOf(x.f))).sort((a, c) => (a.f.size || 0) - (c.f.size || 0));
  const later = [];
  let batch = [];
  const flush = async () => { if (batch.length) { await call("add", { docs: batch }); batch = []; } };
  for (const x of todo) {
    const w = await textOf(x.f, true);
    if (w) batch.push(docOf(x, w)); else later.push(x);
    if (batch.length >= 8) await flush();
  }
  await flush();
  if (cachedOnly) return { files: files.length, read: 0, unread: later };
  await readRest(later, { progress, signal });
  return { files: files.length, read: later.length, unread: [] };
}

// read what is left, three at a time
export async function readRest(later, { progress = () => {}, signal, n = 3 } = {}) {
  let done = 0;
  await pool(later, n, async (x) => { await readOne(x); progress(++done, later.length, x.f.name); }, signal);
}

// when Bindex opens: what is not read yet starts being read, quietly, two at a time
let warming = null;
export function warmUp(list) {
  if (warming) return warming;
  warming = (async () => { try { const r = await ensure(list, { cachedOnly: true }); await readRest(r.unread, { n: 2 }); } catch (e) {} finally { warming = null; } })();
  return warming;
}

// the words of a file: a spreadsheet row by row with its column titles; anything else page by page
async function textOf(f, cachedOnly) {
  if (isSheet(f)) { const pages = await sheetLines(f, { cachedOnly }); return pages ? { pages } : null; }
  return wordsOf(f, { cachedOnly });
}

function docOf({ b, f }, w) {
  if (!(w.pages || []).some(t => (t || "").trim())) wordless.add(f.id + "|" + f.name); else wordless.delete(f.id + "|" + f.name);
  return { k: keyOf(f), f: f.id, b: b.id, fn: f.name, bn: b.name, pages: (w.pages || []).map((text, p) => ({ p, text: text || "" })) };
}

export async function search(list, { q, phrases = [], k = 8, perFile = 3 }) {
  const files = list.flatMap(b => b.files.map(f => f.id));
  return call("search", { q: { q, phrases, files, k, perFile } });
}

// every value of these books that fits a question about numbers (see numbers.js)
export async function numbersIn(list, q) {
  return call("numbers", { files: list.flatMap(b => b.files.map(f => f.id)), q });
}

// the text of one document, page by page (for a summary)
export async function pagesOf(f) {
  if (!readable(f)) return [];
  const w = await wordsOf(f);
  return (w?.pages || []).map(t => t || "");
}

export function fileById(id) {
  for (const b of books.value) { const f = b.files.find(x => x.id === id); if (f) return { b, f }; }
  return null;
}
