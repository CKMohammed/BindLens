// 1.0: Bindex does what you ask in the app, in your words: "crea una portada al principio de este libro",
// "añade una página en blanco al final", "une todo el libro en un PDF", "mueve este documento a Facturas",
// "ordena los documentos por fecha", "gira esta página", "quita las marcas"... - without any AI (rules and
// BindLens's own tools). What it cannot do yet, it says, with what it can do instead.
import { books, currentBook, currentFile, view, pageNo, settings, store, addFileToBook, setBookMeta, openBook, panel, logChange } from "../state.js";
import { getDoc, pageOp, allMarks, deleteMark, afterEdit } from "../docs.js";
import { call } from "../engine/client.js";
import { pagesOf } from "./library.js";
import { fold } from "./text.js";
import { S, SN, sayLoc } from "./say.js";
import { uniqueName, cleanName, isPaged, fmtSize } from "../util.js";

const clip = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const esc = (s) => String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const isPdf = (f) => /\.pdf$/i.test(f?.name || "") || f?.mime === "application/pdf" || f?.mimeType === "application/pdf";
const base = (n) => String(n || "").replace(/\.[^.]+$/, "");
const CSS = "body{font-family:sans-serif;font-size:11pt;line-height:1.4;color:#1d1d24} h1{font-size:20pt;margin:0 0 10pt} h2{font-size:15pt;margin:14pt 0 6pt} p{margin:0 0 7pt} table{border-collapse:collapse;width:100%;margin:4pt 0 10pt} td,th{border:0;border-bottom:0.6pt solid #d9d6e4;padding:4pt 5pt;vertical-align:top;text-align:left} th{color:#6e6a82;font-weight:normal}";

// ---- what is being asked (folded text: no accents, lower case)
const V_MAKE = String.raw`(?:crea(?:me|r)?|haz(?:me)?|hacer|pon(?:me|er)?|anade|agrega|inserta|genera(?:me)?|prepara(?:me)?|diseña|disena|make|create|add|insert|put|generate|build|design)`;
const CMDS = [
  ["color", /\b(?:cambia(?:le)?|pon(?:le)?|pinta|colorea|change|make|paint|set)\b.{0,30}\b(?:color|colour)\b.{0,40}\b(?:libro|carpeta|book|folder)\b|\b(?:cambia|pon|pinta|change|make|paint)\b.{0,20}\b(?:el |este |the |this )?(?:libro|book)\b.{0,20}\b(?:en |de |a |to )?(?:color |colour )?(?:rojo|roja|verde|azul|amarillo|rosa|naranja|morado|lila|gris|negro|marron|dorado|red|green|blue|yellow|pink|orange|purple|grey|gray|black|brown|gold)\b/],
  ["watermark", /\b(?:marca de agua|watermark)\b/],
  ["unmark", new RegExp(String.raw`\b(?:quita(?:me)?|borra(?:me)?|elimina|deshaz|limpia|remove|delete|clear|take (?:away|off)|undo)\b.{0,40}\b(?:marcas|subrayad\w*|resaltad\w*|destacad\w*|marcad\w*|highlights?|underlines?|marks|lo que (?:has )?marcad\w*)`)],
  ["cover", new RegExp(String.raw`\b${V_MAKE}\b.{0,40}\b(?:portada|caratula|pagina de titulo|pagina de portada|cover(?: page| sheet)?|title page|front page)\b|\b(?:portada|cover page)\b.{0,30}\b(?:al principio|al inicio|delante|primera|at the (?:start|front|beginning)|first)\b`)],
  ["contents", new RegExp(String.raw`\b${V_MAKE}\b.{0,40}\b(?:indice|tabla de contenidos?|sumario|contenidos|table of contents|contents page|index page|an index)\b`)],
  ["blank", new RegExp(String.raw`\b${V_MAKE}\b.{0,30}\b(?:una |otra |\d+ )?(?:paginas?|hojas?|pages?|sheets?)\b.{0,12}\b(?:en blanco|vacias?|blancas?|blank|empty|new|nuevas?)\b|\b${V_MAKE}\b.{0,12}\b(?:una |otra |a |an )?(?:pagina|hoja|page) (?:en blanco|vacia|blank|empty)`)],
  ["merge", /\b(?:une|unir|junta|juntar|combina|combinar|fusiona|agrupa|merge|combine|join|put together)\b.{0,50}\b(?:un (?:solo )?pdf|un (?:solo )?documento|un (?:solo )?archivo|one pdf|a single pdf|one document|one file|a pdf)\b|\b(?:todo el libro|el libro entero|the whole book)\b.{0,30}\b(?:pdf)\b/],
  ["rotate", /\b(?:gira(?:me)?|girar|rota(?:me)?|rotar|voltea|da la vuelta a|endereza|rotate|turn)\b.{0,30}\b(?:pagina|paginas|hoja|page|pages|documento|this|esta|todo|todas)\b/],
  ["sort", /\b(?:ordena(?:me)?|ordenar|organiza(?:me)?|sort|arrange|put in order|order (?:the|my|these|all))\b.{0,40}\b(?:documentos|archivos|ficheros|pdfs|libro|documents|files|book)\b/],
  ["move", /\b(?:mueve(?:me)?|mover|lleva|pasa|traslada|move|put)\b.{0,40}\b(?:documento|archivo|fichero|pdf|esto|este|document|file|it|this)\b.{0,20}\b(?:a|al|en el|en la|to|into|in)\b/],
  ["newbook", new RegExp(String.raw`\b(?:crea(?:me|r)?|haz(?:me)?|hacer|genera(?:me)?|anade|agrega|make|create|add|start)\b\s+(?:(?:un|una|otro|otra|a|an|another)\s+)(?:(?:nuevo|nueva|new)\s+)?(?:libro|carpeta|archivador|book|folder|binder)\b|\b${V_MAKE}\b.{0,12}\b(?:nuevo libro|nueva carpeta|new book|new folder)\b`)],
  ["rename", /\b(?:renombra(?:r)?|cambia(?:le)? el nombre|ponle (?:de )?nombre|llamalo|rename|call it|change the name)\b/],
  ["open", /^(?:por favor\s+|please\s+)?(?:abre(?:me)?|abrir|open|muestra(?:me)? el documento|ensename el documento|show me the document)\b\s+(.{2,})$/],
  ["tasks", /\b(?:mis tareas|que tareas|lista de tareas|tareas pendientes|que tengo pendiente|my tasks|what tasks|task list|to do list|todo list|what do i have to do)\b/],
  ["smaller", /\b(?:comprime|comprimir|reduce(?: el tamano)?|haz(?:lo)? mas pequeno|aligera|compress|make (?:it |this )?smaller|shrink|reduce (?:the )?size)\b/],
  ["split", /\b(?:divide|dividir|separa|separar|parte|trocea|split)\b.{0,30}\b(?:paginas|pdf|documento|document|pages|file)\b/],
  ["share", /\b(?:comparte|compartir|envia(?:lo|la)?|manda(?:lo|la)?|share|send)\b.{0,30}\b(?:documento|archivo|pdf|esto|este|document|file|it|this)\b/],
];
// an order to do something in the app (not a question): when no command fits, Bindex says so instead of searching
const ORDER = /^(?:por favor\s+|please\s+|bindex[,:]?\s+|no[,.]?\s+)?(?:crea|haz|pon|anade|agrega|inserta|genera|quita|borra|elimina|cambia|mueve|gira|rota|une|junta|combina|divide|separa|convierte|exporta|imprime|firma|envia|comparte|renombra|ordena|organiza|duplica|create|make|add|insert|remove|delete|change|move|rotate|merge|combine|split|convert|export|print|sign|send|share|rename|sort|duplicate)\b/;
const NOT_ORDERS = /\b(informe|report|resumen|resume|summary|sum up|lista|list|tabla|table|test|examen|quiz|preguntas|questions|carta|letter|email|correo|borrador|draft|texto|text|respuesta|answer|escribe|write|explica|explain|busca|find|search)\b/;

// a question is not an order ("¿qué pasa con el contrato?", "¿cuándo se envía la factura?"), except "¿qué tareas tengo?"
const QUESTION = /^(?:y\s+|and\s+)?(?:que|cual|cuales|cuando|como|donde|quien|quienes|cuanto|cuantos|cuantas|por que|hay|what|which|when|how|where|who|why|is|are|does|do|did|can|could|has|have)\b/;
export function commandOf(text) {
  const raw = String(text || "");
  const t = fold(raw).replace(/[¿?¡!]/g, " ").replace(/\s+/g, " ").trim();
  const asks = /\?/.test(raw) || QUESTION.test(t);
  if (asks && !/^(?:por favor\s+|please\s+)?(?:puedes|podrias|me puedes|can you|could you|would you)\b/.test(t)) {
    const m = CMDS.find(([n]) => n === "tasks")[1].exec(t);
    return m ? { skill: "command", cmd: "tasks", m, t } : null;
  }
  const u = t.replace(/^(?:por favor\s+|please\s+)?(?:puedes|podrias|me puedes|can you|could you|would you)\s+(?:please\s+)?/, "");
  for (const [name, re] of CMDS) {
    if (name === "color" && /\b(portada|caratula|cover|indice|contents|pagina|page|texto|text|letra|font|marca|mark|subray|resalt|highlight|underline)/.test(u)) continue;
    const m = re.exec(u); if (m) return { skill: "command", cmd: name, m, t: u };
  }
  if (ORDER.test(u) && !NOT_ORDERS.test(u)) return { skill: "command", cmd: "unknown", t: u };
  return null;
}

// ---- which book / document the words name ("este libro", «Facturas», "al libro Clientes")
function quotedOf(text) { return [...String(text).matchAll(/["“«']([^"”»']{2,80})["”»']/g)].map(m => m[1].trim()); }
function bookNamed(text, { not = null } = {}) {
  const t = fold(text), q = quotedOf(text).map(fold);
  let best = null, bl = 0;
  for (const b of books.value) {
    if (not && b.id === not) continue;
    const n = fold(b.name).trim();
    if (n.length < 2) continue;
    const hit = q.includes(n) || new RegExp(String.raw`(?:^|[^\p{L}\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|[^\p{L}\p{N}])`, "u").test(t);
    if (hit && n.length > bl) { best = b; bl = n.length; }
  }
  return best;
}
function fileNamed(text) {
  const t = fold(text), q = quotedOf(text).map(fold);
  let best = null, bs = 0;
  for (const b of books.value) for (const f of b.files) {
    const n = fold(base(f.name)).trim();
    if (n.length < 3) continue;
    let s = 0;
    if (q.some(x => n === x)) s = 100;
    else if (q.some(x => x.length > 2 && n.includes(x))) s = 50 + q.find(x => n.includes(x)).length / 10;
    else if (t.includes(n)) s = 30 + n.length / 10;
    else {
      const ws = n.split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2);
      const got = ws.filter(w => new RegExp(String.raw`\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\b`).test(t)).length;
      if (ws.length && got >= Math.max(1, Math.ceil(ws.length * 0.6))) s = 10 + got;
    }
    if (s > bs) { bs = s; best = { b, f }; }
  }
  return best;
}
const THIS_DOC = /\b(este documento|este pdf|este archivo|este fichero|esta pagina|esta hoja|el documento abierto|this document|this pdf|this file|this page)\b/;
const THIS_BOOK = /\b(este libro|esta carpeta|este archivador|el libro|this book|this folder|the book)\b/;
const openDoc = () => (view.value === "book" && currentFile.value && currentBook.value ? { b: currentBook.value, f: currentFile.value } : null);
const openBk = () => (view.value === "book" && currentBook.value ? currentBook.value : null);
// the document or book a request is about: what Bindex understood (sk.slots), else the words, else what is open
function fileByName(name) { for (const b of books.value) { const f = b.files.find(x => x.name === name); if (f) return { b, f }; } return null; }
function docFor(text, sl) {
  if (sl && sl.docName) { const x = fileByName(sl.docName); if (x) return x; }
  if ((sl && sl.thisDoc) || THIS_DOC.test(fold(text))) return openDoc() || (sl ? null : fileNamed(text));
  return (sl ? null : fileNamed(text)) || openDoc();
}
function bookFor(text, sl) {
  if (sl && sl.bookName) { const b = books.value.find(x => x.name === sl.bookName); if (b) return b; }
  if (sl && sl.docName) { const x = fileByName(sl.docName); if (x && !sl.thisBook) return x.b; }
  return (sl ? null : bookNamed(text)) || openBk() || (currentBook.value && view.value === "book" ? currentBook.value : null);
}
// pages of a request, numbered from 0: [{...}] -> [0, 3, 4]
function pageList(p, n, fallback) {
  if (!p) return [fallback];
  if (p.type === "all") return [...Array(n).keys()];
  if (p.type === "current") return [fallback];
  if (p.type === "last") return [Math.max(0, n - 1 - (p.back || 0))];
  if (p.type === "even") return [...Array(n).keys()].filter(i => i % 2 === 1);
  if (p.type === "odd") return [...Array(n).keys()].filter(i => i % 2 === 0);
  if (p.type === "list") return [...new Set(p.list.map(x => x - 1).filter(x => x >= 0 && x < n))];
  return [fallback];
}
const here = (x) => (x && x.f.id === currentFile.value?.id ? pageNo.value : 0);

// ---- running them
export async function runCommand(sk, ctx) {
  const { up } = ctx;
  const f = FN[sk.cmd];
  if (!f) return false;
  try { const r = await f(sk, ctx); if (r === false) return false; }
  catch (e) { up({ kind: "answer", text: S("I could not do it: {0}", String(e && e.message || e)) }); }
  return true;
}
const say = (up, text, extra = {}) => up({ kind: "answer", hits: [], extract: [], text, ...extra });
const needDoc = (up) => say(up, S("Which document? Open it, or tell me its name, for example: \"rotate page 2 of «Contract 2026»\"."));
const needBook = (up) => say(up, S("Which book? Open it, or tell me its name, for example: \"make a cover for the book «Invoices»\"."));
async function editable(f, up) {
  if (!isPdf(f)) { say(up, S("\"{0}\" is not a PDF, so I cannot change its pages. Make a PDF copy of it first (in its menu).", f.name)); return null; }
  const d = await getDoc(f);
  if (!d.isPDF || d.readOnly) { say(up, S("I cannot change \"{0}\": it is read-only.", f.name)); return null; }
  return d;
}

async function pdfOf(html) {
  const u8 = await call("htmlToPdf", html, CSS, 595, 842, 54, true);
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
}
function titleOf(text, fallback) {
  const q = quotedOf(text);
  if (q.length) return q[0];
  const m = /\b(?:titulad[oa]|con (?:el )?titulo|que (?:se llame|ponga|diga)|title[d]?|called|saying|that says)\s*[:"“«]?\s*([^"”».,;]{2,80})/i.exec(text);
  return m ? m[1].trim() : fallback;
}
const today = () => { try { return new Date().toLocaleDateString(sayLoc(), { day: "numeric", month: "long", year: "numeric" }); } catch (e) { return new Date().toISOString().slice(0, 10); } };

// a new PDF in a book, put first (or where asked)
const FRONT = /^(portada|cover|caratula|indice|índice|contents|sumario)\b/i;
const isCover = (f) => /^(portada|cover|caratula|car[aá]tula|couverture|deckblatt|titelblatt|copertina|capa)\b/i.test(f.name || "");
async function saveFirst(book, name, bytes, { afterCover = false } = {}) {
  const taken = book.files.map(x => x.name);
  const nm = uniqueName(cleanName(name) + ".pdf", taken);
  const f = await store.value.create(book.id, nm, bytes, "application/pdf");
  addFileToBook(book.id, f);
  const now = books.value.find(x => x.id === book.id);
  if (now) {
    const files = [...now.files];
    const i = files.findIndex(x => x.id === f.id);
    if (i >= 0) { const [x] = files.splice(i, 1); const at = afterCover ? files.findIndex(y => !isCover(y)) : 0; files.splice(at < 0 ? files.length : at, 0, x); }
    books.value = books.value.map(b => b.id === book.id ? { ...b, files } : b);
    setBookMeta(book.id, { fileOrder: files.map(x => x.id) });
  }
  return f;
}

async function contentsRows(book, withPages) {
  const list = book.files.filter(f => isPaged(f.kind) || isPdf(f)).slice(0, 60);
  const rows = [];
  let at = 1;
  for (const f of list) {
    let n = null;
    if (withPages) { try { const p = await pagesOf(f); n = p.length || null; } catch (e) {} }
    rows.push({ name: base(f.name), at: n ? at : null, n });
    if (n) at += n;
  }
  return { rows, more: Math.max(0, book.files.length - list.length) };
}
const BOOK_HEX = { yellow: "#C29A45", green: "#4F8A5B", blue: "#3F6FA8", pink: "#B4587F", orange: "#C9733A", red: "#B84A4A", purple: "#6E5A7E", grey: "#5B5F6B", black: "#2B2C33", brown: "#7A5A3E" };
const STAMP_COLOR = (t) => /rechaz|reject|urgent|no valid|denied/i.test(t) ? [0.75, 0.15, 0.15] : /aprob|approv|pagad|paid|recib|receiv|ok|revis|check/i.test(t) ? [0.1, 0.5, 0.25] : [0.2, 0.3, 0.65];

const FN = {
  async cover(sk, { text, up }) {
    const sl = sk.slots, t = sk.t;
    // a cover of one document only when a document is said ("a este pdf", «Contrato»); "esto" with a book open is the book
    const t2 = t.replace(/\b(?:en |como |in |as |au |im |in |em )?(?:formato|format|format de|formato de)\s+pdf\b|\b(?:en|como|as a|as|in|au|im|em)\s+pdf\b/g, " ");
    const docCover = sl ? !!(sl.docName || /\b(documento|pdf|archivo|fichero|document|file)\b/.test(t2)) : THIS_DOC.test(t2);
    const d0 = docCover ? docFor(text, sl) : null;
    const book = d0 ? null : bookFor(text, sl);
    if (!d0 && !book) return needBook(up);
    up({ busy: S("Making the cover...") });
    const { coverSpec, styleFor, wantsRestyle, STYLE_NAMES } = await import("./coverart.js");
    // "hazla más llamativa", "otro diseño", "en azul": the cover there is already is made again, in another style
    const coverFile = d0 ? d0 : book && book.files.find(isCover) ? { b: book, f: book.files.find(isCover) } : null;
    let before = null;
    if (coverFile && (sl?.restyle || wantsRestyle(text))) {
      try { const dc = await getDoc(coverFile.f); before = (await call("coverAt", dc.key, 0)) || { style: "band", palette: "vivid", old: true }; } catch (e) { before = null; }
    }
    if (before) {
      const ORDER = ["band", "gradient", "geometric", "classic", "minimal"];
      const look = styleFor(text, before.old ? null : before);
      if (!before.old && look.style === before.style && look.palette === before.palette) look.style = ORDER[(ORDER.indexOf(look.style) + 1) % ORDER.length];
      if (before.old && look.style === "band") look.style = "gradient";
      const title2 = (sl && sl.title) || before.title || titleOf(text, d0 ? base(d0.f.name) : book.name);
      const meta = { ...look, title: title2, sub: before.sub ?? (d0 ? "" : SN(book.files.length - 1, "{0} document", "{0} documents", book.files.length - 1)), list: before.list || [] };
      const u8 = await call("designPdf", coverSpec({ ...meta, date: today() }), meta);
      const bytes2 = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
      if (!(await editable(coverFile.f, up))) return;
      await pageOp(coverFile.f, "insertPages", 0, bytes2);
      await pageOp(coverFile.f, "deletePage", 1);
      logChange(S("Bindex made a cover in"), coverFile.f.name);
      openBook(coverFile.b.id, coverFile.f.id, 0);
      say(up, S("Done: a new design for the cover, {0}. Ask for «more elegant», «simpler», «in blue» or «another design» and I change it again.", S(STYLE_NAMES[look.style])), { hits: [{ f: coverFile.f.id, b: coverFile.b.id, fn: coverFile.f.name, p: 0, t: "" }] });
      return;
    }
    const title = (sl && sl.title) || titleOf(text, d0 ? base(d0.f.name) : book.name);
    const sub = d0 ? "" : SN(book.files.length, "{0} document", "{0} documents", book.files.length);
    const withList = /\b(indice|contenido|lista|documentos que tiene|contents|index|list)\b/.test(t) && !d0;
    let names = [];
    if (withList) {
      const { rows, more } = await contentsRows(book, false);
      names = rows.map(r => r.name.replace(/\.[^.]{1,5}$/, "")).slice(0, 11);
      if (more || rows.length > 11) names.push(S("and {0} more", more + Math.max(0, rows.length - 11)));
    }
    // a designed cover: colours and shapes, the title big; its words can still be found and copied
    const look = styleFor(text, null);
    const meta = { ...look, title, sub, list: names };
    const u8 = await call("designPdf", coverSpec({ ...meta, date: today() }), meta);
    const bytes = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
    if (d0) {
      if (!(await editable(d0.f, up))) return;
      await pageOp(d0.f, "insertPages", 0, bytes);
      logChange(S("Bindex made a cover in"), d0.f.name);
      say(up, S("Done: the cover is the first page of \"{0}\", with {1}. Ask for «more striking», «more elegant», «in blue» or «another design» and I change it; Ctrl+Z undoes it.", d0.f.name, S(STYLE_NAMES[look.style])), { hits: [{ f: d0.f.id, b: d0.b.id, fn: d0.f.name, p: 0, t: "" }] });
      return;
    }
    const f = await saveFirst(book, S("Cover") + " - " + title, bytes);
    logChange(S("Bindex made a cover in"), f.name, book.name);
    openBook(book.id, f.id, 0);
    say(up, S("Done: \"{0}\" is the first document of \"{1}\", with {2}. Ask for «more striking», «more elegant», «in blue» or «another design» and I change it.", f.name, book.name, S(STYLE_NAMES[look.style])), { hits: [{ f: f.id, b: book.id, fn: f.name, p: 0, t: "" }] });
  },

  async contents(sk, { text, up }) {
    const book = bookFor(text, sk.slots);
    if (!book) return needBook(up);
    up({ busy: S("Reading the documents of \"{0}\"...", book.name) });
    const { rows, more } = await contentsRows(book, true);
    const title = (sk.slots && sk.slots.title) || titleOf(text, book.name);
    const html = `<h1>${esc(S("Contents"))}</h1><p style="color:#6e6a82">${esc(title)} · ${esc(today())}</p>` +
      `<table><tr><th>${esc(S("Document"))}</th><th style="width:70pt;text-align:right">${esc(S("Page"))}</th></tr>` +
      rows.map(r => `<tr><td>${esc(r.name)}</td><td style="text-align:right">${r.at ? r.at + 1 : ""}</td></tr>`).join("") + "</table>" +
      (more ? `<p style="color:#6e6a82">${esc(S("and {0} more", more))}</p>` : "");
    const bytes = await pdfOf(html);
    const f = await saveFirst(book, S("Contents") + " - " + book.name, bytes, { afterCover: true });
    logChange(S("Bindex made the contents of"), book.name);
    openBook(book.id, f.id, 0);
    say(up, S("Done: the contents of \"{0}\" are its first document, \"{1}\", with the page where each document starts in the book.", book.name, f.name), { hits: [{ f: f.id, b: book.id, fn: f.name, p: 0, t: "" }] });
  },

  async blank(sk, { text, up }) {
    const sl = sk.slots || {};
    const x = docFor(text, sk.slots);
    if (!x) return needDoc(up);
    const d = await editable(x.f, up);
    if (!d) return;
    const n = d.pages.length, t = sk.t;
    let many = sl.count || +((/\b(\d{1,2})\s+(?:paginas|hojas|pages|sheets)\b/.exec(t) || [])[1]) || 1;
    many = Math.min(20, Math.max(1, many));
    let at;
    const pos = sl.pos;
    // "entre la 4 y la 5": after the 4
    const between = /\bentre (?:la |las paginas |la pagina |page )?(\d{1,4}) y (?:la )?(\d{1,4})\b|\bbetween (?:page )?(\d{1,4}) and (\d{1,4})\b/.exec(t);
    if (between) at = Math.min(n, +(between[1] || between[3]));
    else if (pos && pos.at === "after") at = Math.min(n, pos.page);
    else if (pos && pos.at === "before") at = Math.max(0, pos.page - 1);
    else if (pos && pos.at === "start") at = 0;
    else if (pos && pos.at === "end") at = n;
    else if (sl.pages && sl.pages.type === "list") at = Math.min(n, sl.pages.list[0]);
    else at = x.f.id === currentFile.value?.id ? Math.min(n, pageNo.value + 1) : n;
    const bytes = await pdfOf("<p> </p>");
    for (let i = 0; i < many; i++) await pageOp(x.f, "insertPages", at, bytes.slice(0));
    logChange(S("Bindex added a blank page to"), x.f.name);
    say(up, SN(many, "Done: a blank page is now page {1} of \"{2}\". Undo (Ctrl+Z) takes it away.", "Done: {0} blank pages from page {1} of \"{2}\". Undo (Ctrl+Z) takes them away.", many, at + 1, x.f.name), { hits: [{ f: x.f.id, b: x.b.id, fn: x.f.name, p: at, t: "" }] });
  },

  async delete_page(sk, { text, up }) {
    const x = docFor(text, sk.slots);
    if (!x) return needDoc(up);
    const d = await editable(x.f, up);
    if (!d) return;
    const n = d.pages.length;
    let list = pageList(sk.slots && sk.slots.pages, n, here(x));
    // "las páginas en blanco": the pages without a word
    if (/\b(en blanco|vacias|blancas|blank|empty)\b/.test(sk.t) && !(sk.slots && sk.slots.pages && sk.slots.pages.type === "list")) {
      const pt = await pagesOf(x.f).catch(() => []);
      list = pt.map((p, i) => (String(p || "").trim().length < 3 ? i : -1)).filter(i => i >= 0);
      if (!list.length) { say(up, S("\"{0}\" has no blank pages.", x.f.name)); return; }
    }
    if (!list.length) { say(up, SN(n, "\"{0}\" has {1} page. Which one?", "\"{0}\" has {1} pages. Which one?", x.f.name, n)); return; }
    if (list.length >= n) { say(up, S("I will not take out every page of \"{0}\": the document would be empty. Say which pages.", x.f.name)); return; }
    const { takePageOut } = await import("../filetools.js");
    for (const p of list.toSorted((a, b) => b - a)) await takePageOut(x.f, p);
    say(up, SN(list.length, "Done: I took out page {1} of \"{2}\". Undo (Ctrl+Z) puts it back, and it is kept in Pages taken out.", "Done: I took out {0} pages of \"{2}\" ({1}). Undo (Ctrl+Z) puts them back, and they are kept in Pages taken out.", list.length, list.map(p => p + 1).join(", "), x.f.name), { hits: [{ f: x.f.id, b: x.b.id, fn: x.f.name, p: Math.max(0, Math.min(list[0], n - 2)), t: "" }] });
  },

  async extract(sk, { text, up }) {
    const x = docFor(text, sk.slots);
    if (!x) return needDoc(up);
    if (!isPdf(x.f)) { say(up, S("\"{0}\" is not a PDF, so I cannot change its pages. Make a PDF copy of it first (in its menu).", x.f.name)); return; }
    const d = await getDoc(x.f);
    const list = pageList(sk.slots && sk.slots.pages, d.pages.length, here(x)).sort((a, b) => a - b);
    if (!list.length) { say(up, S("Which pages? For example: \"save pages 2 to 5 as a new PDF\".")); return; }
    const u8 = await call("extractPages", d.key, list);
    const { keepNew } = await import("../filetools.js");
    const span = list.length > 1 && list[list.length - 1] - list[0] === list.length - 1 ? `${list[0] + 1}-${list[list.length - 1] + 1}` : list.map(p => p + 1).join(",");
    const f = await keepNew(x.b, x.f, S("{0} (pages {1}).pdf", base(x.f.name), span), u8, S("Saved pages as a new PDF"), { askWhere: false });
    say(up, S("Done: \"{0}\" has pages {1} of \"{2}\".", f ? f.name : "", span, x.f.name), f ? { hits: [{ f: f.id, b: x.b.id, fn: f.name, p: 0, t: "" }] } : {});
  },

  async color(sk, { text, up }) {
    const book = bookFor(text, sk.slots);
    if (!book) return needBook(up);
    const name = sk.slots && sk.slots.color && sk.slots.color.name;
    const c = name ? BOOK_HEX[name] : null;
    if (!c) { say(up, S("Which colour? For example: \"make this book green\".")); return; }
    const { setBookColor } = await import("../actions.js");
    setBookColor(book, c);
    say(up, S("Done: \"{0}\" has its new colour.", book.name));
  },

  async merge(sk, { text, up }) {
    const book = bookFor(text, sk.slots);
    if (!book) return needBook(up);
    const { wholeBookAsPdf } = await import("../filetools.js");
    say(up, S("Putting the documents of \"{0}\" together in one PDF. Choose whether to download it or keep it in the book.", book.name));
    await wholeBookAsPdf(book);
  },

  async rotate(sk, { text, up }) {
    const x = docFor(text, sk.slots);
    if (!x) return needDoc(up);
    const d = await editable(x.f, up);
    if (!d) return;
    const sl = sk.slots || {};
    const by = sl.dir || 90;
    const pages = pageList(sl.pages || (/\b(todas|todo el documento|all|every|whole|everything)\b/.test(sk.t) ? { type: "all" } : null), d.pages.length, here(x));
    if (!pages.length) { say(up, SN(d.pages.length, "\"{0}\" has {1} page. Which one?", "\"{0}\" has {1} pages. Which one?", x.f.name, d.pages.length)); return; }
    for (const p of pages) await pageOp(x.f, "rotatePage", p, by);
    say(up, SN(pages.length, "Done: I turned page {1} of \"{2}\". Undo (Ctrl+Z) turns it back.", "Done: I turned {0} pages of \"{2}\". Undo (Ctrl+Z) turns them back.", pages.length, pages[0] + 1, x.f.name), { hits: [{ f: x.f.id, b: x.b.id, fn: x.f.name, p: pages[0], t: "" }] });
  },

  async sort(sk, { text, up }) {
    const book = bookFor(text, sk.slots);
    if (!book) return needBook(up);
    const sl = sk.slots || {};
    const t = sk.t;
    const files = [...book.files];
    const L = sayLoc();
    const key = sl.sortKey || (/\b(tamano|size)\b/.test(t) ? "size" : /\b(fecha|date)\b/.test(t) ? "date" : "name");
    let how;
    if (key === "size") { how = S("by size"); files.sort((a, b) => (b.size || 0) - (a.size || 0)); }
    else if (key === "date") {
      const newest = !!sl.newest;
      how = newest ? S("by date, newest first") : S("by date, oldest first");
      const at = (f) => Date.parse(f.modified || f.created || 0) || 0;
      files.sort((a, b) => newest ? at(b) - at(a) : at(a) - at(b));
    } else if (key === "type") { how = S("by type"); files.sort((a, b) => String(a.kind || "").localeCompare(String(b.kind || "")) || a.name.localeCompare(b.name, L, { numeric: true })); }
    else { how = S("by name"); files.sort((a, b) => a.name.localeCompare(b.name, L, { numeric: true, sensitivity: "base" })); }
    if (sl.reverse) files.reverse();
    // the cover and the contents stay at the front
    const front = files.filter(f => FRONT.test(f.name || "")).sort((a, b) => (isCover(a) ? 0 : 1) - (isCover(b) ? 0 : 1));
    files.splice(0, files.length, ...front, ...files.filter(f => !FRONT.test(f.name || "")));
    books.value = books.value.map(b => b.id === book.id ? { ...b, files } : b);
    setBookMeta(book.id, { fileOrder: files.map(f => f.id) });
    say(up, S("Done: the documents of \"{0}\" are in order {1}. You can still move them by hand.", book.name, how));
  },

  async move(sk, { text, up }) {
    const sl = sk.slots || {};
    const x = sl.docName ? fileByName(sl.docName) : (openDoc() || fileNamed(text));
    if (!x) return needDoc(up);
    let to = sl.destBook ? books.value.find(b => b.name === sl.destBook) : null;
    if (!to || to.id === x.b.id) {
      const tail = (/\b(?:al libro|a la carpeta|al archivador|to the book|into the book|to the folder|al|a|to|into|en el libro|en)\s+(.+)$/.exec(fold(text)) || [])[1] || text;
      to = bookNamed(tail, { not: x.b.id }) || (sl.bookName && sl.bookName !== x.b.name ? books.value.find(b => b.name === sl.bookName) : null);
    }
    if (!to) { say(up, S("To which book? Tell me its name, for example: \"move this document to «Invoices»\".")); return; }
    const { moveFileTo } = await import("../actions.js");
    up({ busy: S("Moving \"{0}\" to \"{1}\"...", x.f.name, to.name) });
    await moveFileTo(x.b, x.f, to);
    say(up, S("Done: \"{0}\" is now in \"{1}\".", x.f.name, to.name));
  },

  async newbook(sk, { text, up }) {
    const sl = sk.slots || {};
    let name = sl.quoted && sl.quoted[0] || (/\b(?:llamad[oa]|que se llame|de nombre|con el nombre|called|named)\s+(.{2,60})$/i.exec(text) || [])[1] || (/:\s*(.{2,60})$/.exec(text) || [])[1] || "";
    if (!name) { const m = /\b(?:para|for)\s+(?:el |la |los |las |the |my |mi |mis )?(.{2,40})$/i.exec(text); if (m) name = m[1].charAt(0).toUpperCase() + m[1].slice(1); }
    const { newBook } = await import("../actions.js");
    const b = await newBook(name ? cleanName(name.replace(/[.!?]+$/, "")) : "", { quiet: true });
    if (!b) { say(up, S("I did not make the book.")); return; }
    say(up, S("Done: the book \"{0}\" is ready. Add files to it with Add.", b.name));
  },

  async rename(sk, { text, up }) {
    const sl = sk.slots || {}, t = sk.t;
    const wantBook = (/\b(libro|carpeta|archivador|book|folder)\b/.test(t) && !/\b(documento|archivo|pdf|document|file)\b/.test(t)) || (sl.bookName && !sl.docName && !sl.thisDoc);
    let name = sl.newName || titleOf(text, (/\b(?:a|como|por|to|as)\s+[«"“]?([^"”»]{2,80}?)[»"”]?\s*$/.exec(text) || [])[1] || "");
    name = String(name || "").replace(/[.!?]+$/, "").trim();
    if (wantBook) {
      const book = bookFor(text, sl);
      if (!book) return needBook(up);
      if (!name) { const { renameBook } = await import("../actions.js"); await renameBook(book); say(up, S("Done.")); return; }
      await store.value.rename(book.id, cleanName(name));
      books.value = books.value.map(b => b.id === book.id ? { ...b, name: cleanName(name) } : b);
      logChange(S("Renamed the book"), `${book.name} → ${cleanName(name)}`);
      say(up, S("Done: the book is called \"{0}\" now.", cleanName(name)));
      return;
    }
    const x = docFor(text, sl);
    if (!x) return needDoc(up);
    if (!name) { const { renameFile } = await import("../actions.js"); await renameFile(x.b, x.f); say(up, S("Done.")); return; }
    const ext = /\.[^.]+$/.exec(x.f.name)?.[0] || "";
    let nm = cleanName(name);
    if (ext && !nm.toLowerCase().endsWith(ext.toLowerCase())) nm += ext;
    await store.value.rename(x.f.id, nm);
    books.value = books.value.map(b => b.id === x.b.id ? { ...b, files: b.files.map(f => f.id === x.f.id ? { ...f, name: nm } : f) } : b);
    logChange(S("Renamed"), `${x.f.name} → ${nm}`, x.b.name);
    say(up, S("Done: \"{0}\" is called \"{1}\" now.", x.f.name, nm));
  },

  async open(sk, { text, up }) {
    const sl = sk.slots || {};
    const x = sl.docName ? fileByName(sl.docName) : fileNamed(text);
    if (x) { openBook(x.b.id, x.f.id, 0); say(up, S("Here it is: \"{0}\".", x.f.name), { hits: [{ f: x.f.id, b: x.b.id, fn: x.f.name, p: 0, t: "" }] }); return; }
    const b = sl.bookName ? books.value.find(y => y.name === sl.bookName) : bookNamed(text);
    if (b) { openBook(b.id); say(up, S("Here is the book \"{0}\".", b.name)); return; }
    // "abre los ajustes", "abre el escáner": a part of the app
    if (sl.tool) return FN.settings(sk, { text, up });
    say(up, S("I did not find a document or book with that name. Write its name as it is, for example: open «Contract 2026»."));
  },

  async goto(sk, { text, up }) {
    const sl = sk.slots || {};
    const x = (sl.docName && fileByName(sl.docName)) || openDoc();
    if (!x) return needDoc(up);
    const d = await getDoc(x.f);
    const n = d.pages.length;
    const p = sl.pages ? pageList(sl.pages, n, here(x))[0] : /\b(final|end|ultima|last)\b/.test(sk.t) ? n - 1 : /\b(principio|inicio|start|beginning|primera|first)\b/.test(sk.t) ? 0 : null;
    if (p == null || p < 0 || p >= n) { say(up, SN(n, "\"{0}\" has {1} page. Which one?", "\"{0}\" has {1} pages. Which one?", x.f.name, n)); return; }
    const { scrollTo } = await import("../ui/Viewer.jsx");
    if (x.f.id !== currentFile.value?.id) openBook(x.b.id, x.f.id, p);
    scrollTo.value = { fileId: x.f.id, page: p };
    say(up, S("Page {0} of \"{1}\".", p + 1, x.f.name), { hits: [{ f: x.f.id, b: x.b.id, fn: x.f.name, p, t: "" }] });
  },

  async tasks(sk, { up }) {
    const list = (settings.value.tasks || []).filter(x => !x.done).sort((a, b) => String(a.due || "9999").localeCompare(String(b.due || "9999")));
    panel.value = { type: "tasks" };
    if (!list.length) { say(up, S("You have no tasks to do. Ask me, for example: \"remind me to pay the rent on the 1st\".")); return; }
    const L = sayLoc();
    const line = (x) => "• " + x.text + (x.due ? " — " + new Date(x.due + "T12:00").toLocaleDateString(L, { weekday: "short", day: "numeric", month: "short" }) : "");
    say(up, SN(list.length, "You have {0} task to do:", "You have {0} tasks to do:", list.length) + "\n" + list.slice(0, 12).map(line).join("\n") + (list.length > 12 ? "\n" + S("and {0} more", list.length - 12) : ""));
  },

  async compress(sk, { text, up }) {
    const x = docFor(text, sk.slots);
    if (!x) return needDoc(up);
    if (!isPdf(x.f)) { say(up, S("I can only make PDFs smaller, and \"{0}\" is not one.", x.f.name)); return; }
    const { makeSmaller } = await import("../filetools.js");
    say(up, S("Making \"{0}\" smaller...", x.f.name));
    await makeSmaller(x.f);
  },

  async split(sk, { text, up }) {
    const x = docFor(text, sk.slots);
    if (!x) return needDoc(up);
    if (!isPdf(x.f)) { say(up, S("I can only split PDFs, and \"{0}\" is not one.", x.f.name)); return; }
    const { splitFile } = await import("../filetools.js");
    say(up, S("Splitting \"{0}\" into one PDF per page. Choose where they go.", x.f.name));
    await splitFile(x.f);
  },

  async watermark(sk, { text, up }) {
    if (/\b(quita|borra|elimina|remove|delete|take (?:away|off))\b/.test(sk.t)) { say(up, S("A watermark is taken off with Undo (Ctrl+Z) right after it is put. Later, Google Drive or OneDrive keeps the version from before (Earlier versions).")); return; }
    const x = docFor(text, sk.slots);
    if (!x) return needDoc(up);
    if (!(await editable(x.f, up))) return;
    const sl = sk.slots || {};
    const words = quotedOf(text)[0] || (/\b(?:que (?:diga|ponga)|diciendo|con el texto|saying|that says|with the text|de)\s+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ ]{2,40})\b/.exec(text) || [])[1] || (/\b([A-ZÁÉÍÓÚÑ]{4,}(?: [A-ZÁÉÍÓÚÑ]{2,})*)\b/.exec(text) || [])[1];
    if (words) {
      const d = await getDoc(x.f);
      await call("watermark", d.key, words.trim().slice(0, 60));
      afterEdit(x.f.id, "pages");
      logChange(S("Put a watermark on"), x.f.name);
      say(up, S("Done: \"{0}\" is written across every page of \"{1}\". Undo (Ctrl+Z) takes it off.", words.trim(), x.f.name));
      return;
    }
    const { watermark } = await import("../filetools.js");
    say(up, S("Write the words of the watermark for \"{0}\".", x.f.name));
    await watermark(x.f);
  },

  async share(sk, { text, up }) {
    const x = docFor(text, sk.slots);
    if (!x) return needDoc(up);
    const { sendFile } = await import("../filetools.js");
    say(up, S("Choose how to send \"{0}\".", x.f.name));
    await sendFile(x.f);
  },

  async status(sk, { text, up }) {
    const x = docFor(text, sk.slots);
    if (!x) return needDoc(up);
    const tag = sk.slots && sk.slots.status != null ? sk.slots.status : "Checked";
    const { setStatus } = await import("../state.js");
    setStatus(x.f.id, tag);
    const names = { Checked: S("checked"), Signed: S("signed"), Done: S("done"), Urgent: S("urgent"), Waiting: S("waiting"), Pending: S("pending") };
    say(up, tag ? S("Done: \"{0}\" is marked as {1}.", x.f.name, names[tag] || tag) : S("Done: \"{0}\" has no status now.", x.f.name));
  },

  async note(sk, { text, up }) {
    const x = docFor(text, sk.slots);
    if (!x) return needDoc(up);
    const d = await editable(x.f, up);
    if (!d) return;
    let words = sk.slots && sk.slots.note;
    if (!words) { const { ask } = await import("../ui/dialogs.jsx"); words = await ask(S("Sticky note"), { label: S("What shall the note say?"), ok: S("Add the note") }); if (!words) { say(up, S("I did not add the note.")); return; } }
    const p = pageList(sk.slots && sk.slots.pages, d.pages.length, here(x))[0] || 0;
    const { w = 595 } = d.pages[p] || {};
    const lines = Math.max(1, Math.ceil(String(words).length / 28));
    const { addMark } = await import("../docs.js");
    await addMark(x.f, p, { type: "FreeText", rect: [w - 230, 40, w - 36, 40 + lines * 16 + 18], text: String(words).slice(0, 400), size: 12, color: [0.15, 0.13, 0.3], fill: [1, 0.93, 0.55], subject: "Sticky note" });
    say(up, S("Done: the note is on page {0} of \"{1}\".", p + 1, x.f.name), { hits: [{ f: x.f.id, b: x.b.id, fn: x.f.name, p, t: "" }] });
  },

  async stamp(sk, { text, up }) {
    const x = docFor(text, sk.slots);
    if (!x) return needDoc(up);
    const d = await editable(x.f, up);
    if (!d) return;
    const raw = (sk.slots && sk.slots.stampText) || quotedOf(text)[0] || S("CHECKED");
    const words = String(raw).toUpperCase().slice(0, 30);
    const p = pageList(sk.slots && sk.slots.pages, d.pages.length, here(x))[0] || 0;
    const { w = 595 } = d.pages[p] || {};
    const { addMark } = await import("../docs.js");
    await addMark(x.f, p, { type: "Stamp", rect: [w - 210, 50, w - 50, 96], text: words, sub: today(), color: STAMP_COLOR(words), subject: "Stamp" });
    say(up, S("Done: the stamp «{0}» is on page {1} of \"{2}\". You can move it with the arrow.", words, p + 1, x.f.name), { hits: [{ f: x.f.id, b: x.b.id, fn: x.f.name, p, t: "" }] });
  },

  // parts of the app: print, sign, scan, write, settings...
  async settings(sk, { up }) {
    const tool = (sk.slots && sk.slots.tool) || (sk.cmd === "sign" ? "signature" : sk.cmd);
    const type = { print: "print", signature: "signature", sign: "signature", scan: "scan", templates: "templates", settings: "settings", versions: "versions", protect: "protect", write: "write" }[tool] || "settings";
    if ((type === "print" || type === "signature" || type === "versions" || type === "protect") && !openDoc() && !openBk()) return needDoc(up);
    const { openPanel } = await import("../actions.js");
    openPanel(type);
    const names = { print: S("Print"), signature: S("Sign"), scan: S("Scan"), templates: S("Templates"), settings: S("Settings"), versions: S("Earlier versions"), protect: S("Protect with a password"), write: S("Write") };
    say(up, S("Here is {0}.", names[type]));
  },
  async print(sk, c) { return FN.settings({ ...sk, slots: { ...(sk.slots || {}), tool: "print" } }, c); },
  async sign(sk, c) { return FN.settings({ ...sk, slots: { ...(sk.slots || {}), tool: "signature" } }, c); },
  async scan(sk, c) { return FN.settings({ ...sk, slots: { ...(sk.slots || {}), tool: "scan" } }, c); },
  // a letter or an email: the AI writes it, when there is one; else the page to write it
  async write(sk, c) {
    const { brain } = await import("./ai.js");
    if (brain.value.state === "ready") return false;
    return FN.settings({ ...sk, slots: { ...(sk.slots || {}), tool: "write" } }, c);
  },

  async edit_text(sk, { text, up }) {
    const x = docFor(text, sk.slots);
    if (!x) return needDoc(up);
    if (!(await editable(x.f, up))) return;
    const { tool } = await import("../state.js");
    if (x.f.id !== currentFile.value?.id) openBook(x.b.id, x.f.id, 0);
    tool.value = "edit";
    say(up, S("Ready: tap the paragraph you want to change in \"{0}\" and write the new words. Undo (Ctrl+Z) brings the old ones back.", x.f.name));
  },

  // questions about the library itself: how many documents, pages or books; the list of them; the biggest, the newest
  async stats(sk, { text, up }) {
    const t = sk.t, sl = sk.slots || {};
    const count = /\b(cuantos|cuantas|how many|combien|wie viele|wieviele|quanti|quante|quantos|quantas|numero de|number of|anzahl)\b/.test(t);
    const pagesQ = /\b(paginas|hojas|pages|seiten|pagine|folhas)\b/.test(t);
    const booksQ = /\b(libros|carpetas|archivadores|books|folders|livres|dossiers|bucher|buecher|ordner|libri|cartelle|livros|pastas)\b/.test(t);
    const big = /\b(mas grande|mas pesado|biggest|largest|plus gros|plus lourd|grosste|groesste|piu grande|piu pesante|maior|mais pesado)\b/.test(t);
    const newest = /\b(mas reciente|mas nuevo|newest|latest|plus recent|neueste|piu recente|mais recente)\b/.test(t);
    const oldest = /\b(mas antiguo|mas viejo|oldest|plus ancien|alteste|aelteste|piu vecchio|mais antigo)\b/.test(t);
    const L = sayLoc();
    if (pagesQ && !booksQ) {
      const x = docFor(text, sl);
      if (x) {
        const d = await getDoc(x.f).catch(() => null);
        const n = d ? d.pages.length : (await pagesOf(x.f).catch(() => [])).length;
        say(up, SN(n, "\"{0}\" has {1} page.", "\"{0}\" has {1} pages.", base(x.f.name), n), { hits: [{ f: x.f.id, b: x.b.id, fn: x.f.name, p: 0, t: "" }] });
        return;
      }
    }
    const wholeLib = /\b(biblioteca|library|bibliotheque|bibliothek|en total|in total|au total|insgesamt|in tutto|no total|tengo|tienes|do i have|i have|j ai|ai je|habe ich|ho|tenho)\b/.test(t) && !sl.thisBook && !sl.bookName;
    if (booksQ && (wholeLib || !sl.thisBook)) {
      const list = books.value;
      const docs = list.reduce((a, b) => a + b.files.length, 0);
      const lead = SN(list.length, "You have {0} book, with {1} documents in all.", "You have {0} books, with {1} documents in all.", list.length, docs);
      say(up, count ? lead : lead + "\n" + list.slice(0, 40).map(b => "• " + b.name + " (" + b.files.length + ")").join("\n") + (list.length > 40 ? "\n" + S("and {0} more", list.length - 40) : ""));
      return;
    }
    const book = wholeLib ? null : bookFor(text, sl);
    const files = book ? book.files : books.value.flatMap(b => b.files);
    const where = book ? book.name : S("All books");
    if (big || newest || oldest) {
      const at = (f) => Date.parse(f.modified || f.created || 0) || 0;
      const f = files.toSorted((a, b) => big ? (b.size || 0) - (a.size || 0) : newest ? at(b) - at(a) : at(a) - at(b))[0];
      if (!f) { say(up, S("There is nothing for this report in {0}.", where)); return; }
      const bk = books.value.find(b => b.files.some(y => y.id === f.id));
      const what = big ? fmtSize(f.size || 0) : (at(f) ? new Date(at(f)).toLocaleDateString(L) : "");
      say(up, S(big ? "The biggest document: \"{0}\" ({1})." : newest ? "The newest document: \"{0}\" ({1})." : "The oldest document: \"{0}\" ({1}).", f.name, what), bk ? { hits: [{ f: f.id, b: bk.id, fn: f.name, p: 0, t: "" }] } : {});
      return;
    }
    const lead = SN(files.length, "\"{0}\" has {1} document.", "\"{0}\" has {1} documents.", where, files.length);
    say(up, count ? lead : lead + "\n" + files.slice(0, 40).map(f => "• " + f.name).join("\n") + (files.length > 40 ? "\n" + S("and {0} more", files.length - 40) : ""));
  },

  async undo(sk, { up }) {
    const { undo } = await import("../docs.js");
    const { undoStack } = await import("../state.js");
    if (!undoStack.value.length) { say(up, S("There is nothing to undo.")); return; }
    await undo();
    say(up, S("Done: the last change is undone. Redo (Ctrl+Y) brings it back."));
  },

  // the marks Bindex made (or all marks, when asked) in the open document or book
  async unmark(sk, { text, up, signal }) {
    const t = sk.t, sl = sk.slots;
    const everything = sl ? !!sl.everything : /\b(todas las marcas|all (?:the )?marks|every mark)\b/.test(t) && !/\b(bindex|tuyas|que has hecho|que hiciste|you made|yours)\b/.test(t);
    const x = (sl ? (sl.thisDoc || sl.docName) : THIS_DOC.test(t)) ? docFor(text, sl) : null;
    const book = x ? null : (sl ? bookFor(text, sl) : (bookNamed(text) || openBk()));
    const list = x ? [x] : book ? book.files.filter(isPdf).map(f => ({ b: book, f })) : [];
    if (!list.length) return needDoc(up);
    const kind = sl && sl.style && /subray|underline|resalt|highlight|tach|strike/.test(t) ? sl.style : /\bsubray|underline/.test(t) ? "Underline" : /\bresalt|highlight/.test(t) ? "Highlight" : null;
    let n = 0, docs = 0;
    for (const { f } of list) {
      if (signal?.aborted) break;
      let marks = [];
      try { marks = await allMarks(f); } catch (e) { continue; }
      const mine = marks.filter(m => (everything || m.subject === "Bindex") && (!kind || m.type === kind));
      if (!mine.length) continue;
      const d = await getDoc(f).catch(() => null);
      if (!d || d.readOnly) continue;
      // the last of a page first, so the numbers of the others stay right
      mine.sort((a, b) => b.page - a.page || (b.i ?? 0) - (a.i ?? 0));
      for (const m of mine) { try { await deleteMark(f, m.page, m.i); n++; } catch (e) {} }
      docs++;
    }
    say(up, n ? SN(n, "Done: I took away {0} mark, in {1} document. Undo (Ctrl+Z) brings it back.", "Done: I took away {0} marks, in {1} documents. Undo (Ctrl+Z) brings them back.", n, docs)
      : everything ? S("There are no marks to take away there.") : S("There are no marks made by Bindex there. To take away every mark, say \"take away all the marks of this document\"."));
  },

  async unknown(sk, { up }) {
    say(up, S("I cannot do that yet in the app. I can: make a cover or a contents page, change the colour of a book, add blank pages, turn pages, put a whole book in one PDF, sort, move or rename documents, make a book, mark words or dates, take marks away, set reminders, compare two documents, make a test, make a PDF smaller, split it, put a watermark, and answer anything about your documents."));
  },
};
FN.smaller = FN.compress;
