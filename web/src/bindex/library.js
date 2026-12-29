// The library as Bindex reads it: the words of every page, put in its index (in a worker) the first time,
// and the places to look (this document, this book, all books).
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
  if (kind === "doc" && inBook && f) return { kind: "doc", list: [{ ...b, files: [f] }], label: _t("Document: {0}", f.name) };
  if ((kind === "book" || kind === "doc" || kind === "auto") && inBook) return { kind: "book", list: [b], label: _t("Book: {0}", b.name) };
  const list = openBooks();
  return { kind: "all", list, label: list.length < books.value.length ? _t("All books (not the {0} locked)", books.value.length - list.length) : _t("All books") };
}

// put in the index what is not there yet; first what is already read (instant), then the rest one by one
export async function ensure(list, { progress = () => {}, signal, cachedOnly = false } = {}) {
  const files = list.flatMap(b => b.files.filter(readable).map(f => ({ b, f })));
  const have = new Set(await call("has", { keys: files.map(x => keyOf(x.f)) }));
  const todo = files.filter(x => !have.has(keyOf(x.f))).sort((a, c) => (a.f.size || 0) - (c.f.size || 0));
  const later = [];
  let batch = [];
  const flush = async () => { if (batch.length) { await call("add", { docs: batch }); batch = []; } };
  for (const x of todo) {
    const w = await textOf(x.f, true);
    if (w) batch.push(docOf(x, w)); else later.push(x);
    if (batch.length >= 8) await flush();
  }
  await flush();
  if (cachedOnly) return { files: files.length, read: 0 };
  let n = 0;
  for (const x of later) {
    if (signal?.aborted) break;
    progress(++n, later.length, x.f.name);
    try { const w = await textOf(x.f, false); if (w) await call("add", { docs: [docOf(x, w)] }); } catch (e) {}
  }
  return { files: files.length, read: later.length };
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
