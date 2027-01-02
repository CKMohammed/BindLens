// Between the words and the work: Bindex understands the request (nlu/understand.js) with what is open now, asks the AI
// when it is not sure (if there is one), offers the likely meanings as buttons when it still is not, and then runs it.
import { books, currentBook, currentFile, view } from "../state.js";
import { parse, INTENTS } from "./nlu/understand.js";
import { describe, intentName } from "./nlu/describe.js";
import { brain, askJSON } from "./ai.js";
import { S } from "./say.js";
import { fold } from "./text.js";

const SURE = 0.55, UNSURE = 0.2;

export function contextNow(prev = null) { return context(prev); }
function context(prev) {
  const files = [], names = [];
  for (const b of books.value) { names.push(b.name); for (const f of b.files) files.push(f.name); }
  return {
    docOpen: view.value === "book" && !!currentFile.value, bookOpen: view.value === "book" && !!currentBook.value,
    files, books: names, prev: prev ? { intent: prev.u ? prev.u.intent : "ask", slots: prev.u ? prev.u.slots : null, text: prev.text } : null,
  };
}

// a follow-up keeps what was said before, with what is new ("y en rojo": the same dates, now red)
function withBefore(u, prev) {
  const a = prev && prev.u && prev.u.slots;
  if (!a || !u.followUp || ["stats", "ask", "tasks", "recall"].includes(u.intent)) return u;
  const s = { ...u.slots };
  const hadKind = !!s.kind;
  for (const k of ["kind", "kinds", "docName", "bookName", "thisDoc", "thisBook", "all", "destBook", "title", "newName", "sortKey", "tool"]) if ((!s[k] || (Array.isArray(s[k]) && !s[k].length)) && a[k]) s[k] = a[k];
  if (!hadKind && a.only) s.only = a.only;
  if (!s.words?.length && !s.kind) { s.words = a.words; if (!s.words?.length) s.left = a.left; }
  if (!s.style || (u.concepts && ![...u.concepts].some(c => ["A_HL", "A_UL", "A_STRIKE", "A_MARK"].includes(c)))) s.style = a.style || s.style;
  if (!s.color && a.color) s.color = a.color;
  if (!s.pages && a.pages && u.intent !== "goto") s.pages = a.pages;
  return { ...u, slots: s };
}

const AI_LIST = "stats (how many documents, pages or books; the list of them; the biggest or newest), edit_text (change the words of a page), ask (a question or a search about the documents, a summary, a report, a translation), mark (highlight/underline words, dates, amounts), unmark (take marks away), remind (a reminder or task), tasks (show tasks), remember, recall (what do you remember), forget, compare (two documents), quiz (a test to study), cover (a cover page), contents (a contents page), blank (add blank pages), delete_page, extract (pages to a new PDF), rotate (turn pages), merge (a book in one PDF), split (one PDF per page), compress (make smaller), share (send), sort (the documents of a book), move (a document to another book), rename, color (of a book), newbook, open (a document or book), goto (a page), watermark, status (checked, signed, done...), note (a sticky note), stamp, print, sign, scan, write (a letter, an email...), undo, settings";

export async function understand(text, { prev = null, force = null, signal, ai = true } = {}) {
  let u = parse(text, context(prev));
  if (force) u = { ...u, intent: force, conf: 1, alt: [] };
  // not sure, and there is an AI: it reads the request too (a few words back, in a moment)
  if (ai && !force && u.conf < SURE && brain.value.state === "ready") {
    try {
      const r = await askJSON(`A person wrote to the assistant of a documents app: "${String(text).slice(0, 400)}"\n${prev && prev.text ? `Their request before: "${String(prev.text).slice(0, 200)}"\n` : ""}What do they want? One of: ${AI_LIST}.`,
        { type: "object", properties: { intent: { type: "string" }, sure: { type: "number" } }, required: ["intent"] }, { signal, timeout: 6000 });
      const it = String(r && r.intent || "").trim().toLowerCase();
      if (it && INTENTS.includes(it) && (it === u.intent || u.alt.some(a => a.intent === it) || it === "ask" || r.sure >= 0.7)) u = { ...u, intent: it, conf: Math.max(u.conf, 0.6), byAI: true };
    } catch (e) {}
  }
  // to change something, Bindex wants to have heard an action ("quita", "gira", "pon"...) - or a follow-up of one;
  // the ones that take things away or move them want to be surer
  // (something to make - a cover, a blank page, a stamp - can be asked without a verb: "portada para este libro", "sello de recibido")
  const MAKE = ["cover", "contents", "blank", "newbook", "note", "stamp", "watermark", "extract", "merge", "split", "compress", "color", "sort"];
  const RISKY = ["delete_page", "unmark", "move", "rename", "undo"];
  const acted = [...(u.concepts || [])].some(c => c.startsWith("A_") && !["A_WANT", "A_SEE", "A_EXPLAIN", "A_GIVE"].includes(c)) || u.followUp
    || (MAKE.includes(u.intent) && u.conf >= 0.7) || (!RISKY.includes(u.intent) && u.conf >= 0.9);
  const CHANGE = ["edit_text", "unmark", "cover", "contents", "blank", "delete_page", "extract", "rotate", "merge", "split", "compress", "share", "sort", "move", "rename", "color", "newbook", "watermark", "status", "note", "stamp", "undo"];
  if (!force && !u.byAI && CHANGE.includes(u.intent) && (!acted || (RISKY.includes(u.intent) && u.conf < 0.72))) u = { ...u, conf: Math.min(u.conf, SURE - 0.01), unsure: true };
  // a question ("¿tiene firma este documento?") is answered, unless Bindex is quite sure it asks for something to be done
  const QOK = ["ask", "tasks", "recall", "settings", "compare", "stats"];
  if (!force && !u.byAI && u.flags && u.flags.question && !u.flags.can && !QOK.includes(u.intent) && u.conf < 0.8) u = { ...u, conf: Math.min(u.conf, SURE - 0.01), unsure: true };
  // what some need to be done at all: a page to go to, a colour, a book to move to
  const NEEDS = { goto: (s) => s.pages || /\b(final|end|principio|inicio|start|beginning)\b/.test(fold(text)), color: (s) => s.color, move: (s) => s.destBook || s.bookName };
  if (!force && !u.byAI && NEEDS[u.intent] && !NEEDS[u.intent](u.slots) && !u.followUp) u = { ...u, conf: Math.min(u.conf, SURE - 0.01), unsure: true };
  u = withBefore(u, prev);
  u.explain = u.intent !== "ask" ? S("I understand: {0}.", describe(u)) : "";
  // still not sure what is wanted: the likely meanings, as buttons
  if (!force && u.intent !== "ask" && (u.conf < SURE || u.unsure) && !u.byAI) {
    const opts = [u.intent, ...u.alt.filter(a => a.conf >= UNSURE * 0.5).map(a => a.intent)].filter((x, i, a) => a.indexOf(x) === i).slice(0, 3);
    if (!opts.includes("ask")) opts.push("ask");
    if (u.conf < UNSURE || opts.length > 1 || u.unsure) u.choose = opts.map(it => ({ intent: it, label: intentName(it) }));
  }
  return u;
}

// the request in Bindex's skill shapes
export function skillFor(u, text) {
  const t = fold(text).replace(/[¿?¡!]/g, " ").replace(/\s+/g, " ").trim();
  const base = { slots: u.slots, u, t };
  switch (u.intent) {
    case "mark": return { ...base, skill: "mark", verb: u.slots.style === "Underline" ? "subraya" : "resalta", rest: t };
    case "remind": return { ...base, skill: "remind" };
    case "compare": return { ...base, skill: "compare" };
    case "quiz": return { ...base, skill: "quiz" };
    case "remember": case "recall": case "forget": return { ...base, skill: "memory", op: u.intent === "remember" ? "add" : u.intent === "recall" ? "list" : "forget" };
    case "ask": return null;
    default: return { ...base, skill: "command", cmd: u.intent };
  }
}
