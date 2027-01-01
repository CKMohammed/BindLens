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
import { uniqueName, cleanName, isPaged } from "../util.js";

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
function docFor(text) {
  if (THIS_DOC.test(fold(text))) return openDoc();
  return fileNamed(text) || openDoc();
}

// ---- running them
export async function runCommand(sk, ctx) {
  const { up } = ctx;
  const f = FN[sk.cmd];
  if (!f) return false;
  try { await f(sk, ctx); }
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
const isCover = (f) => /^(portada|cover|caratula)\b/i.test(f.name || "");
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

const FN = {
  async cover(sk, { text, up }) {
    const t = sk.t;
    const d0 = THIS_DOC.test(t) ? openDoc() : null;
    const book = d0 ? null : (bookNamed(text) || openBk() || (currentBook.value && view.value === "book" ? currentBook.value : null));
    if (!d0 && !book) return needBook(up);
    up({ busy: S("Making the cover...") });
    const title = titleOf(text, d0 ? base(d0.f.name) : book.name);
    const sub = d0 ? "" : SN(book.files.length, "{0} document", "{0} documents", book.files.length);
    const withList = /\b(indice|contenido|lista|documentos que tiene|contents|index|list)\b/.test(t) && !d0;
    let list = "";
    if (withList) {
      const { rows, more } = await contentsRows(book, false);
      list = `<p><br></p><h2 style="text-align:center;font-size:12pt;color:#6e6a82;font-weight:normal">${esc(S("Contents"))}</h2>` +
        `<p style="text-align:center;font-size:11pt;line-height:1.7">${rows.map(r => esc(r.name)).join("<br>")}${more ? "<br>" + esc(S("and {0} more", more)) : ""}</p>`;
    }
    const html = `<p><br><br><br><br><br><br><br></p><h1 style="font-size:32pt;text-align:center;margin-bottom:12pt">${esc(title)}</h1>` +
      (sub ? `<p style="text-align:center;font-size:14pt;color:#6e6a82">${esc(sub)}</p>` : "") +
      `<p style="text-align:center;font-size:12pt;color:#6e6a82">${esc(today())}</p>` + list;
    const bytes = await pdfOf(html);
    if (d0) {
      if (!(await editable(d0.f, up))) return;
      await pageOp(d0.f, "insertPages", 0, bytes);
      logChange(S("Bindex made a cover in"), d0.f.name);
      say(up, S("Done: the cover is the first page of \"{0}\". You can change its words with Write (Edit this written page), or undo it (Ctrl+Z).", d0.f.name), { hits: [{ f: d0.f.id, b: d0.b.id, fn: d0.f.name, p: 0, t: "" }] });
      return;
    }
    const f = await saveFirst(book, S("Cover") + " - " + title, bytes);
    logChange(S("Bindex made a cover in"), f.name, book.name);
    openBook(book.id, f.id, 0);
    say(up, S("Done: \"{0}\" is the first document of \"{1}\". You can change its words with Write (Edit this written page).", f.name, book.name), { hits: [{ f: f.id, b: book.id, fn: f.name, p: 0, t: "" }] });
  },

  async contents(sk, { text, up }) {
    const book = bookNamed(text) || openBk();
    if (!book) return needBook(up);
    up({ busy: S("Reading the documents of \"{0}\"...", book.name) });
    const { rows, more } = await contentsRows(book, true);
    const title = titleOf(text, book.name);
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
    const x = docFor(text);
    if (!x) return needDoc(up);
    const d = await editable(x.f, up);
    if (!d) return;
    const t = sk.t, n = d.pages.length;
    const many = Math.min(20, +((/\b(\d{1,2})\s+(?:paginas|hojas|pages|sheets)\b/.exec(t) || [])[1]) || 1);
    let at;
    const after = /\b(?:despues de|tras|detras de|after) (?:la )?(?:pagina |page )?(\d{1,4})\b/.exec(t), before = /\b(?:antes de|delante de|before) (?:la )?(?:pagina |page )?(\d{1,4})\b/.exec(t);
    if (after) at = Math.min(n, +after[1]);
    else if (before) at = Math.max(0, +before[1] - 1);
    else if (/\b(al principio|al inicio|delante|primera|at the (?:start|front|beginning)|first)\b/.test(t)) at = 0;
    else if (/\b(al final|detras|ultima|at the end|last)\b/.test(t)) at = n;
    else at = x.f.id === currentFile.value?.id ? Math.min(n, pageNo.value + 1) : n;
    const bytes = await pdfOf("<p> </p>");
    for (let i = 0; i < many; i++) await pageOp(x.f, "insertPages", at, bytes);
    logChange(S("Bindex added a blank page to"), x.f.name);
    say(up, SN(many, "Done: a blank page is now page {1} of \"{2}\". Undo (Ctrl+Z) takes it away.", "Done: {0} blank pages from page {1} of \"{2}\". Undo (Ctrl+Z) takes them away.", many, at + 1, x.f.name), { hits: [{ f: x.f.id, b: x.b.id, fn: x.f.name, p: at, t: "" }] });
  },

  async color(sk, { text, up }) {
    const book = bookNamed(text) || openBk();
    if (!book) return needBook(up);
    const C = [[/\b(rojo|roja|red)\b/, "#B84A4A"], [/\b(verde|green)\b/, "#4F8A5B"], [/\b(azul|blue)\b/, "#3F6FA8"], [/\b(amarillo|yellow|dorado|gold)\b/, "#C29A45"],
      [/\b(rosa|pink)\b/, "#B4587F"], [/\b(naranja|orange)\b/, "#C9733A"], [/\b(morado|lila|violeta|purple|violet)\b/, "#6E5A7E"], [/\b(gris|grey|gray)\b/, "#5B5F6B"],
      [/\b(negro|black)\b/, "#2B2C33"], [/\b(marron|brown)\b/, "#7A5A3E"]];
    const c = (C.find(([re]) => re.test(sk.t)) || [])[1];
    if (!c) { say(up, S("Which colour? For example: \"make this book green\".")); return; }
    const { setBookColor } = await import("../actions.js");
    setBookColor(book, c);
    say(up, S("Done: \"{0}\" has its new colour.", book.name));
  },

  async merge(sk, { text, up }) {
    const book = bookNamed(text) || openBk();
    if (!book) return needBook(up);
    const { wholeBookAsPdf } = await import("../filetools.js");
    say(up, S("Putting the documents of \"{0}\" together in one PDF. Choose whether to download it or keep it in the book.", book.name));
    await wholeBookAsPdf(book);
  },

  async rotate(sk, { text, up }) {
    const x = docFor(text);
    if (!x) return needDoc(up);
    const d = await editable(x.f, up);
    if (!d) return;
    const t = sk.t, n = d.pages.length;
    const by = /\b(izquierda|left|antihorario|anticlockwise|counterclockwise)\b/.test(t) ? -90 : /\b(180|al reves|boca abajo|upside down)\b/.test(t) ? 180 : 90;
    let pages;
    const one = /\b(?:pagina|page|hoja)\s+(\d{1,4})\b/.exec(t), range = /\b(?:paginas|pages)\s+(\d{1,4})\s*(?:-|a|to|hasta)\s*(\d{1,4})\b/.exec(t);
    if (/\b(todas|todo el documento|todo|all|every|whole)\b/.test(t)) pages = [...Array(n).keys()];
    else if (range) { const a = Math.max(1, +range[1]), b = Math.min(n, +range[2]); pages = []; for (let i = a; i <= b; i++) pages.push(i - 1); }
    else if (one) pages = [Math.min(n, Math.max(1, +one[1])) - 1];
    else pages = [x.f.id === currentFile.value?.id ? pageNo.value : 0];
    for (const p of pages) await pageOp(x.f, "rotatePage", p, by);
    say(up, SN(pages.length, "Done: I turned page {1} of \"{2}\". Undo (Ctrl+Z) turns it back.", "Done: I turned {0} pages of \"{2}\". Undo (Ctrl+Z) turns them back.", pages.length, pages[0] + 1, x.f.name), { hits: [{ f: x.f.id, b: x.b.id, fn: x.f.name, p: pages[0], t: "" }] });
  },

  async sort(sk, { text, up }) {
    const book = bookNamed(text) || openBk();
    if (!book) return needBook(up);
    const t = sk.t;
    const files = [...book.files];
    const L = sayLoc();
    let how;
    if (/\b(tamano|peso|size|bigger|largest|grandes)\b/.test(t)) { how = S("by size"); files.sort((a, b) => (b.size || 0) - (a.size || 0)); }
    else if (/\b(fecha|reciente|nuevo|antiguo|viejo|date|recent|newest|oldest|modif)\b/.test(t)) {
      const newest = /\b(reciente|recientes|nuevos? primero|mas nuevo|ultimo|newest|latest|recent)\b/.test(t);
      how = newest ? S("by date, newest first") : S("by date, oldest first");
      const at = (f) => Date.parse(f.modified || f.created || 0) || 0;
      files.sort((a, b) => newest ? at(b) - at(a) : at(a) - at(b));
    } else if (/\b(tipo|clase|type|kind|extension)\b/.test(t)) { how = S("by type"); files.sort((a, b) => String(a.kind || "").localeCompare(String(b.kind || "")) || a.name.localeCompare(b.name, L, { numeric: true })); }
    else { how = S("by name"); files.sort((a, b) => a.name.localeCompare(b.name, L, { numeric: true, sensitivity: "base" })); }
    if (/\b(inverso|al reves|descendente|reverse|descending|z a la a|z to a)\b/.test(t)) files.reverse();
    // the cover and the contents stay at the front
    const front = files.filter(f => FRONT.test(f.name || "")).sort((a, b) => (isCover(a) ? 0 : 1) - (isCover(b) ? 0 : 1));
    files.splice(0, files.length, ...front, ...files.filter(f => !FRONT.test(f.name || "")));
    books.value = books.value.map(b => b.id === book.id ? { ...b, files } : b);
    setBookMeta(book.id, { fileOrder: files.map(f => f.id) });
    say(up, S("Done: the documents of \"{0}\" are in order {1}. You can still move them by hand.", book.name, how));
  },

  async move(sk, { text, up }) {
    const t = sk.t;
    const x = THIS_DOC.test(t) || /\b(esto|this|it)\b/.test(t) ? (openDoc() || fileNamed(text)) : (fileNamed(text) || openDoc());
    if (!x) return needDoc(up);
    // the book it goes to: the words after "a / al / to" (not the book it is in)
    const tail = (/\b(?:al libro|a la carpeta|al archivador|to the book|into the book|to the folder|al|a|to|into|en el libro|en)\s+(.+)$/.exec(fold(text)) || [])[1] || text;
    const to = bookNamed(tail, { not: x.b.id }) || bookNamed(text, { not: x.b.id });
    if (!to) { say(up, S("To which book? Tell me its name, for example: \"move this document to «Invoices»\".")); return; }
    const { moveFileTo } = await import("../actions.js");
    up({ busy: S("Moving \"{0}\" to \"{1}\"...", x.f.name, to.name) });
    await moveFileTo(x.b, x.f, to);
    say(up, S("Done: \"{0}\" is now in \"{1}\".", x.f.name, to.name));
  },

  async newbook(sk, { text, up }) {
    const name = titleOf(text, (/\b(?:llamad[oa]|que se llame|de nombre|con el nombre|called|named)\s+(.{2,60})$/.exec(text) || [])[1] || "");
    const { newBook } = await import("../actions.js");
    const b = await newBook(name ? cleanName(name) : "", { quiet: true });
    if (!b) { say(up, S("I did not make the book.")); return; }
    say(up, S("Done: the book \"{0}\" is ready. Add files to it with Add.", b.name));
  },

  async rename(sk, { text, up }) {
    const t = sk.t;
    const wantBook = /\b(libro|carpeta|archivador|book|folder)\b/.test(t) && !/\b(documento|archivo|pdf|document|file)\b/.test(t);
    const name = titleOf(text, (/\b(?:a|como|por|to|as)\s+[«"“]?([^"”»]{2,80}?)[»"”]?\s*$/.exec(text) || [])[1] || "");
    if (wantBook) {
      const book = bookNamed(text) || openBk();
      if (!book) return needBook(up);
      if (!name) { const { renameBook } = await import("../actions.js"); await renameBook(book); say(up, S("Done.")); return; }
      await store.value.rename(book.id, cleanName(name));
      books.value = books.value.map(b => b.id === book.id ? { ...b, name: cleanName(name) } : b);
      logChange(S("Renamed the book"), `${book.name} → ${cleanName(name)}`);
      say(up, S("Done: the book is called \"{0}\" now.", cleanName(name)));
      return;
    }
    const x = THIS_DOC.test(t) ? openDoc() : (openDoc() || fileNamed(text));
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
    const x = fileNamed(text);
    if (x) { openBook(x.b.id, x.f.id, 0); say(up, S("Here it is: \"{0}\".", x.f.name), { hits: [{ f: x.f.id, b: x.b.id, fn: x.f.name, p: 0, t: "" }] }); return; }
    const b = bookNamed(text);
    if (b) { openBook(b.id); say(up, S("Here is the book \"{0}\".", b.name)); return; }
    say(up, S("I did not find a document or book with that name. Write its name as it is, for example: open «Contract 2026»."));
  },

  async tasks(sk, { up }) {
    const list = (settings.value.tasks || []).filter(x => !x.done).sort((a, b) => String(a.due || "9999").localeCompare(String(b.due || "9999")));
    panel.value = { type: "tasks" };
    if (!list.length) { say(up, S("You have no tasks to do. Ask me, for example: \"remind me to pay the rent on the 1st\".")); return; }
    const L = sayLoc();
    const line = (x) => "• " + x.text + (x.due ? " — " + new Date(x.due + "T12:00").toLocaleDateString(L, { weekday: "short", day: "numeric", month: "short" }) : "");
    say(up, SN(list.length, "You have {0} task to do:", "You have {0} tasks to do:", list.length) + "\n" + list.slice(0, 12).map(line).join("\n") + (list.length > 12 ? "\n" + S("and {0} more", list.length - 12) : ""));
  },

  async smaller(sk, { text, up }) {
    const x = docFor(text);
    if (!x) return needDoc(up);
    if (!isPdf(x.f)) { say(up, S("I can only make PDFs smaller, and \"{0}\" is not one.", x.f.name)); return; }
    const { makeSmaller } = await import("../filetools.js");
    say(up, S("Making \"{0}\" smaller...", x.f.name));
    await makeSmaller(x.f);
  },

  async split(sk, { text, up }) {
    const x = docFor(text);
    if (!x) return needDoc(up);
    if (!isPdf(x.f)) { say(up, S("I can only split PDFs, and \"{0}\" is not one.", x.f.name)); return; }
    const { splitFile } = await import("../filetools.js");
    say(up, S("Splitting \"{0}\" into one PDF per page. Choose where they go.", x.f.name));
    await splitFile(x.f);
  },

  async watermark(sk, { text, up }) {
    if (/\b(quita|borra|elimina|remove|delete|take (?:away|off))\b/.test(sk.t)) { say(up, S("A watermark is taken off with Undo (Ctrl+Z) right after it is put. Later, Google Drive or OneDrive keeps the version from before (Earlier versions).")); return; }
    const x = docFor(text);
    if (!x) return needDoc(up);
    if (!(await editable(x.f, up))) return;
    const words = quotedOf(text)[0];
    if (words) {
      const d = await getDoc(x.f);
      await call("watermark", d.key, words.slice(0, 60));
      afterEdit(x.f.id, "pages");
      logChange(S("Put a watermark on"), x.f.name);
      say(up, S("Done: \"{0}\" is written across every page of \"{1}\". Undo (Ctrl+Z) takes it off.", words, x.f.name));
      return;
    }
    const { watermark } = await import("../filetools.js");
    say(up, S("Write the words of the watermark for \"{0}\".", x.f.name));
    await watermark(x.f);
  },

  async share(sk, { text, up }) {
    const x = docFor(text);
    if (!x) return needDoc(up);
    const { sendFile } = await import("../filetools.js");
    say(up, S("Choose how to send \"{0}\".", x.f.name));
    await sendFile(x.f);
  },

  // the marks Bindex made (or all marks, when asked) in the open document or book
  async unmark(sk, { text, up, signal }) {
    const t = sk.t;
    const everything = /\b(todas las marcas|todas|all (?:the )?marks|every mark|all)\b/.test(t) && !/\b(bindex|tuyas|que has hecho|que hiciste|you made|yours)\b/.test(t);
    const x = THIS_DOC.test(t) ? openDoc() : null;
    const book = x ? null : (bookNamed(text) || openBk());
    const list = x ? [x] : book ? book.files.filter(isPdf).map(f => ({ b: book, f })) : [];
    if (!list.length) return needDoc(up);
    const kind = /\bsubray|underline/.test(t) ? "Underline" : /\bresalt|highlight/.test(t) ? "Highlight" : null;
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
      mine.sort((a, b) => b.page - a.page || (b.i ?? b.index ?? 0) - (a.i ?? a.index ?? 0));
      for (const m of mine) { try { await deleteMark(f, m.page, m.i ?? m.index); n++; } catch (e) {} }
      docs++;
    }
    say(up, n ? SN(n, "Done: I took away {0} mark, in {1} document. Undo (Ctrl+Z) brings it back.", "Done: I took away {0} marks, in {1} documents. Undo (Ctrl+Z) brings them back.", n, docs)
      : everything ? S("There are no marks to take away there.") : S("There are no marks made by Bindex there. To take away every mark, say \"take away all the marks of this document\"."));
  },

  async unknown(sk, { up }) {
    say(up, S("I cannot do that yet in the app. I can: make a cover or a contents page, change the colour of a book, add blank pages, turn pages, put a whole book in one PDF, sort, move or rename documents, make a book, mark words or dates, take marks away, set reminders, compare two documents, make a test, make a PDF smaller, split it, put a watermark, and answer anything about your documents."));
  },
};
