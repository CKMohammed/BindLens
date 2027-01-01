// Bindex understands a request: whatever the words, with mistakes, in Spanish or English.
//  1. the words are read and put right ("subrallar" -> "subrayar", "portda" -> "portada")
//  2. each word or group of words gets its meaning (to add, to remove, a cover, a page, a colour, this book...)
//  3. a model learnt from many thousands of ways of asking weighs those meanings and says what is wanted, and how sure
//  4. the details are taken out: which document or book, which pages, where, which colour, which words, which name...
// It needs no AI and no network (it runs in a moment on a phone). Pure: no app state, so it is tested in Node.
import { fold } from "../text.js";
import { CONCEPTS, COMMON, NUMWORDS, ORDINALS, COLORS } from "./lex.js";
import { MODEL } from "./model.js";

export const INTENTS = ["ask", "mark", "unmark", "remind", "tasks", "remember", "recall", "forget", "compare", "quiz", "cover", "contents", "blank",
  "delete_page", "extract", "rotate", "merge", "split", "compress", "share", "sort", "move", "rename", "color", "newbook", "open", "goto", "watermark",
  "status", "note", "stamp", "print", "sign", "scan", "write", "undo", "settings", "edit_text"];

// ---------- 1. the words
const TOKEN = /[\p{L}\p{N}]+(?:[\/.:,\-][\p{L}\p{N}]+)*|[%€$]/gu;
function quotedOf(raw) {
  const out = [];
  let t = String(raw || "").replace(/["“”«»]([^"“”«»]{1,120})["“”«»]/g, (m, q) => { out.push(q.trim()); return " qq" + (out.length - 1) + " "; });
  t = t.replace(/(^|[\s(:])[‘'`]([^'‘’`]{2,80})[’'`](?=$|[\s.,;:!?)])/g, (m, pre, q) => { out.push(q.trim()); return pre + " qq" + (out.length - 1) + " "; });
  return { text: t, quoted: out };
}
export function tokensOf(raw) {
  const { text, quoted } = quotedOf(raw);
  const clean = text.replace(/['’]/g, "");
  const rawToks = clean.match(TOKEN) || [];
  return { toks: rawToks.map(r => ({ raw: r, n: fold(r) })), quoted };
}

// how a word sounds (Spanish spelling mistakes sound right: "subrallar", "bolver", "ojas")
const ph = (w) => w.replace(/h/g, "").replace(/ll/g, "y").replace(/v/g, "b").replace(/z/g, "s").replace(/c([ei])/g, "s$1").replace(/qu/g, "k").replace(/c/g, "k").replace(/x/g, "ks").replace(/(.)\1+/g, "$1");
function dist(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const m = a.length, n = b.length;
  let prev2 = null, prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= n; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v); if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[n];
}
function swapped(a, b) { const d = []; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d.push(i); return d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]; }
const FIX = [];
for (const [c, d] of Object.entries(CONCEPTS)) for (const w of d.words || []) FIX.push({ w, p: ph(w), c });
const FIXBY = new Map();
for (const x of FIX) { const k = x.p[0]; if (!FIXBY.has(k)) FIXBY.set(k, []); FIXBY.get(k).push(x); }
const known = (n) => COMMON.has(n) || /\d/.test(n) || Object.values(CONCEPTS).some(d => d.re && d.re.test(n));
function fixWord(n) {
  if (n.length < 4 || known(n)) return null;
  const p = ph(n), max = n.length >= 9 ? 2 : 1;
  let best = null, bd = max + 1;
  for (const k of new Set([p[0], n[0]])) for (const x of FIXBY.get(k) || []) {
    let d = x.p === p ? 0 : dist(p, x.p, max);
    // a short word with one letter changed is often another real word ("dale" is not "dame"): only letters missing,
    // added or swapped, or the same sound
    if (d === 1 && n.length <= 6 && p.length === x.p.length && !swapped(p, x.p)) d = max + 1;
    if (d < bd || (d === bd && best && Math.abs(x.w.length - n.length) < Math.abs(best.w.length - n.length))) { bd = d; best = x; }
  }
  return best && bd <= max ? best.w : null;
}

// ---------- 2. the meanings
const PHRASES = [];
for (const [c, d] of Object.entries(CONCEPTS)) for (const p of d.phrases || []) PHRASES.push({ c, t: p.split(" ") });
PHRASES.sort((a, b) => b.t.length - a.t.length);
// a word inside a phrase means what the phrase means ("marca de agua" is no "marca", "no me dejes olvidar" no "olvidar"),
// unless the phrase only says how or where ("por favor", "este documento")
const META = /^(POLITE|CAN|FOLLOW|S_|P_|Q_|NEG)/;
function conceptsOf(toks) {
  const tags = toks.map(() => new Set());
  const ns = toks.map(t => t.n);
  const inPhrase = toks.map(() => false);
  for (const { c, t } of PHRASES) {
    for (let i = 0; i + t.length <= ns.length; i++) {
      let ok = true;
      for (let j = 0; j < t.length; j++) if (ns[i + j] !== t[j]) { ok = false; break; }
      if (ok) for (let j = 0; j < t.length; j++) { tags[i + j].add(c); if (!META.test(c)) inPhrase[i + j] = true; }
    }
  }
  for (const [i, n] of ns.entries()) {
    if (!inPhrase[i]) for (const [c, d] of Object.entries(CONCEPTS)) if (d.re && d.re.test(n)) tags[i].add(c);
    // a verb with its little words on the end: "firmarlo", "subráyamelas", "quítaselo", "envíamelo"
    if (!inPhrase[i] && ![...tags[i]].some(c => c.startsWith("A_")) && n.length > 5) {
      const m = /^(.{3,}?)(melos|melas|mela|melo|selos|selas|selo|sela|noslo|nosla|nos|los|las|les|lo|la|le|me|te)$/.exec(n);
      if (m) for (const base of [m[1], m[1] + "r"]) for (const [c, d] of Object.entries(CONCEPTS)) if (c.startsWith("A_") && d.re && d.re.test(base)) { tags[i].add(c); tags[i].add(/(las|los|melas|melos|selas|selos)$/.test(m[2]) ? "PRON" : "PRON1"); }
    }
  }
  return tags;
}

// ---------- names of the person's books and documents in the words
const STOPN = new Set(["de", "del", "la", "el", "los", "las", "y", "the", "of", "and", "a", "en", "pdf", "doc", "docx", "xlsx", "-"]);
const GENERICN = new Set(["para", "with", "from", "this", "that", "mi", "mis", "nuevo", "nueva", "new", "copia", "copy", "final", "version", "draft", "borrador", "otro", "otra", "other", "todo", "todos", "all"]);
const nameWords = (s) => fold(String(s || "").replace(/\.[a-z0-9]{2,5}$/i, "")).split(/[^\p{L}\p{N}]+/u).filter(w => w && !STOPN.has(w));
function matchName(ns, name, unique) {
  const ws = nameWords(name);
  if (!ws.length) return { score: 0, at: [] };
  let got = 0; const at = [];
  for (const w of ws) {
    const i = ns.findIndex((n, k) => !at.includes(k) && (n === w || (w.length >= 5 && n.length >= 4 && dist(n, w, 1) <= 1) || (/^\d+$/.test(w) && n === w)));
    if (i >= 0) { got++; at.push(i); }
  }
  // all the words of a short name, or most of a long one; a lone common word does not name anything
  const need = ws.length <= 2 ? ws.length : Math.ceil(ws.length * 0.6);
  // fewer words, but words found in this name only ("the lease", "service agreement"): a weaker match, the more the better
  if (got < need) {
    const ok = unique && at.length && at.every(k => unique(ws.find(w => ns[k] === w || dist(ns[k], w, 1) <= 1)));
    return ok ? { score: 0.56 + 0.05 * got + Math.min(0.03, ns[at[0]].length / 300), at, weak: true } : { score: 0, at: [] };
  }
  if (ws.length === 1 && (COMMON.has(ws[0]) || ws[0].length < 3)) return { score: 0, at: [] };
  return { score: got / ws.length + got * 0.1 + (ws.join(" ").length / 100), at };
}
function bestName(ns, names, quoted, not) {
  let best = null;
  // a word found in one name only, long and not a usual word ("lease", "caldera"): enough to name it
  const count = new Map();
  for (const name of names || []) for (const w of new Set(nameWords(name))) count.set(w, (count.get(w) || 0) + 1);
  const unique = (w) => w && w.length >= 4 && !/^\d+$/.test(w) && !GENERICN.has(w) && count.get(w) === 1 && !Object.values(CONCEPTS).some(d => d.re && d.re.test(w));
  for (const name of names || []) {
    if (not && name === not) continue;
    const fq = quoted.map(fold), fn = fold(name.replace(/\.[a-z0-9]{2,5}$/i, ""));
    let r = fq.some(q => q === fn || q === fold(name)) ? { score: 9, at: [] } : fq.some(q => q.length > 2 && fn.includes(q)) ? { score: 5, at: [] } : matchName(ns, name, unique);
    if (r.score && (!best || r.score > best.score)) best = { name, ...r };
  }
  return best;
}

// ---------- 4. the details
const numOf = (n) => (/^\d{1,4}$/.test(n) ? +n : NUMWORDS[n] != null ? NUMWORDS[n] : null);
function pagesOf(ns, tags) {
  const s = ns.join(" ");
  let m;
  if (/\b(todas las (paginas|hojas)|todo el documento|documento entero|cada pagina|every page|all (the )?pages|whole document|each page|todas ellas|all of them)\b/.test(s)) return { type: "all" };
  if ((m = /\b(?:paginas?|pags?|hojas?|pages?|pp?|de la|from)\s*(\d{1,4})\s*(?:-|a|al|hasta|to|through|until|y la|a la)\s*(\d{1,4})\b/.exec(s)) || (m = /\b(\d{1,4})-(\d{1,4})\b/.exec(s))) {
    const a = +m[1], b = +m[2]; if (b >= a && b - a < 2000) return { type: "list", list: Array.from({ length: b - a + 1 }, (_, i) => a + i) };
  }
  if ((m = /\b(?:paginas|pages|hojas)\s+((?:\d{1,4}\s*(?:,|y|and|e)?\s*){2,})/.exec(s))) { const list = m[1].match(/\d{1,4}/g).map(Number); if (list.length > 1) return { type: "list", list }; }
  if ((m = /\b(?:pagina|pag|hoja|page|pg|p)\s*(?:numero|number|n|no|nº)?\s*(\d{1,4})\b/.exec(s)) || (m = /\b(?:la|the)\s+(\d{1,4})\b(?!\s*(?:de|of)\s+\p{L}+\s+de)/u.exec(s))) return { type: "list", list: [+m[1]] };
  if ((m = /\b(primera|primer|segunda|tercera|cuarta|quinta|sexta|septima|octava|novena|decima|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+(?:pagina|hoja|page|sheet)\b/.exec(s)) || (m = /\b(?:pagina|hoja|page)\s+(primera|segunda|tercera|first|second|third)\b/.exec(s))) return { type: "list", list: [ORDINALS[m[1]]] };
  if (/\b(penultima|second to last|next to last)\s*(pagina|hoja|page)?\b/.test(s)) return { type: "last", back: 1 };
  if (/\b(ultima|last)\s+(pagina|hoja|page|sheet)\b|\b(pagina|hoja|page) (final|ultima|last)\b/.test(s)) return { type: "last", back: 0 };
  if (/\b(esta pagina|esta hoja|pagina actual|la actual|this page|current page|the page i am on|la pagina en la que estoy)\b/.test(s)) return { type: "current" };
  if (/\b(pares|even)\s*(paginas|pages)?\b|\b(paginas|pages) (pares|even)\b/.test(s)) return { type: "even" };
  if (/\b(impares|odd)\s*(paginas|pages)?\b|\b(paginas|pages) (impares|odd)\b/.test(s)) return { type: "odd" };
  return null;
}
const ORD = "primera|primer|primero|segunda|segundo|tercera|tercero|cuarta|quinta|first|second|third|fourth|fifth";
function posOf(s) {
  let m;
  if ((m = new RegExp(String.raw`\b(?:despues de|tras|detras de|a continuacion de|after)\s+(?:la\s+|el\s+|the\s+)?(?:pagina\s+|page\s+|hoja\s+)?(${ORD})\b`).exec(s))) return { at: "after", page: ORDINALS[m[1]] || 1 };
  if ((m = new RegExp(String.raw`\b(?:antes de|delante de|before)\s+(?:la\s+|el\s+|the\s+)?(?:pagina\s+|page\s+|hoja\s+)?(${ORD})\b`).exec(s))) return { at: "before", page: ORDINALS[m[1]] || 1 };
  if (/\b(?:despues de|tras|detras de|after)\s+(?:la\s+|the\s+)?(?:ultima|last)\b/.test(s)) return { at: "end" };
  if ((m = /\b(?:despues de|tras|detras de|a continuacion de|after)\s+(?:la\s+|the\s+)?(?:pagina|page|hoja|pag)?\s*(\d{1,4})\b/.exec(s))) return { at: "after", page: +m[1] };
  if ((m = /\b(?:antes de|delante de|before)\s+(?:la\s+|the\s+)?(?:pagina|page|hoja|pag)?\s*(\d{1,4})\b/.exec(s))) return { at: "before", page: +m[1] };
  if (/\b(al principio|al inicio|al comienzo|delante|de primera|en primer lugar|como primera|at the (start|beginning|front|top)|in front|first page|primera pagina|la primera|first)\b/.test(s)) return { at: "start" };
  if (/\b(al final|detras|al fondo|ultima pagina|como ultima|at the (end|back|bottom)|last page|la ultima)\b/.test(s)) return { at: "end" };
  return null;
}
function countOf(s) {
  const m = /\b(\d{1,2}|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:paginas?|hojas?|pages?|sheets?|preguntas|questions)\b/.exec(s);
  return m ? numOf(m[1]) : null;
}
const KINDS = [["dates", "K_DATE"], ["money", "K_MONEY"], ["emails", "K_EMAIL"], ["phones", "K_PHONE"], ["iban", "K_IBAN"], ["percent", "K_PERCENT"]];
const STATUS = [[/\b(revisad|comprobad|verificad|checked|reviewed|verified|por revisar|to check)/, "Checked"], [/\b(firmad|signed)/, "Signed"],
  [/\b(hech|terminad|completad|acabad|done|finished|complete|leid\w|read\b)/, "Done"], [/\b(urgente|urgent)/, "Urgent"], [/\b(esperando|en espera|waiting|on hold)/, "Waiting"], [/\b(pendiente|pending)/, "Pending"]];
const PANELS = [[/\b(imprim|print)/, "print"], [/\b(firm|sign)/, "signature"], [/\b(escane|digitaliz|scan)/, "scan"], [/\b(plantilla|template)/, "templates"],
  [/\b(ajustes|configuracion|opciones|settings|preferences)/, "settings"], [/\b(versiones|historial|versions|history)/, "versions"], [/\b(contrasena|password|proteg|protect)/, "protect"],
  [/\b(escrib|redact|write|draft|compose)/, "write"]];

// the words that are left: what to mark or look for ("resalta presupuesto en amarillo" -> presupuesto)
const FILL = /^(no|vale|ok|bueno|pues|venga|oye|porfa|favor|por|please|todas?|todos?|ellas|ellos|las|los|el|la|lo|de|del|en|con|y|and|the|a|an|in|on|of|with|all|every|each|it|them|me|mis|my|tu|you|yourself|mismo|misma|ya|ahora|now|hazlo|do|aqui|here|donde|where|que|pone|dice|aparece|sale|says|appears|vez|veces|time|times|cada|palabra|palabras|word|words|texto|text|frase|phrase|color|colour|documento|pdf|archivo|libro|document|file|book|este|esta|this|these|estas|estos|para|for|to|al|un|una|otra|another|nuevo|nueva|new|de nuevo|also|tambien|too|quiero|necesito|want|need|puedes|podrias|can|could|would|will|mi|tus|su|sus|i|id|like|gustaria|seria|si|if|is|are|esta|hay|there|for|me)$/;
function leftWords(toks, tags, skip) {
  const out = [];
  let cur = [];
  const flush = () => { if (cur.length) out.push(cur.join(" ")); cur = []; };
  for (const [i, t] of toks.entries()) {
    // words that name a status or a kind of value are still words to find ("marca los Complete", "resalta Pagado")
    const busy = tags[i].size && ![...tags[i]].every(c => ["PRON", "PRON1", "FOLLOW", "S_ALL", "Q_WORD", "S_STATUSWORD", "O_STATUS", "O_NAME", "O_TEXT"].includes(c));
    if (skip.has(i) || busy || FILL.test(t.n) || /^qq\d+$/.test(t.n)) { flush(); continue; }
    cur.push(t.raw);
  }
  flush();
  return out.filter(w => w.length > 1);
}

// ---------- 3. what is wanted
function featuresOf(u, prev) {
  const f = new Set(["bias"]);
  const cs = u.concepts;
  const acts = [...cs].filter(c => c.startsWith("A_"));
  const objs = [...cs].filter(c => !c.startsWith("A_") && !["POLITE", "CAN", "Q_WORD"].includes(c));
  for (const c of cs) f.add("c:" + c);
  for (const a of acts) for (const o of objs) f.add("p:" + a + "|" + o);
  for (let i = 0; i < acts.length; i++) for (let j = i + 1; j < acts.length; j++) f.add("aa:" + [acts[i], acts[j]].sort().join("|"));
  f.add("fa:" + (u.firstAction || "none"));
  for (const k of ["question", "can", "polite", "quoted", "pagenum", "count", "namedDoc", "namedBook", "destBook", "follow", "pron", "neg", "short", "long", "lead", "thisDoc", "thisBook", "color", "left", "kind", "pos", "docOpen", "bookOpen", "asStatus", "past", "distinct", "date"])
    if (u.flags[k]) f.add("f:" + k);
  if (u.flags.question && u.firstAction) f.add("qa:" + u.firstAction);
  if (u.flags.can && u.firstAction) f.add("ca:" + u.firstAction);
  if (prev && prev.intent && (u.flags.follow || u.flags.pron || u.flags.short || u.flags.neg || !acts.length)) {
    f.add("prev:" + prev.intent);
    if (!acts.length || acts.every(a => a === "A_DO")) f.add("prevonly:" + prev.intent);
  }
  return [...f];
}
function scores(feats) {
  const out = {};
  let mx = -Infinity;
  for (const it of INTENTS) {
    const w = MODEL.w[it] || {};
    let s = 0;
    for (const x of feats) s += w[x] || 0;
    out[it] = s; if (s > mx) mx = s;
  }
  let sum = 0;
  for (const it of INTENTS) { out[it] = Math.exp(out[it] - mx); sum += out[it]; }
  for (const it of INTENTS) out[it] /= sum;
  return out;
}

// ---------- all of it
// ctx: { docOpen, bookOpen, docName, bookName, files: [names], books: [names], prev: {intent, slots, text} }
export function parse(text, ctx = {}) {
  const raw = String(text || "").trim();
  const { toks, quoted } = tokensOf(raw);
  // names of the person's things are not "put right"
  const mine = new Set([...(ctx.files || []), ...(ctx.books || [])].flatMap(nameWords));
  const fixes = [];
  for (const t of toks) {
    if (mine.has(t.n) || /^qq\d+$/.test(t.n)) continue;
    const w = fixWord(t.n);
    if (w && w !== t.n) { fixes.push([t.n, w]); t.n = w; }
  }
  const tags = conceptsOf(toks);
  const ns = toks.map(t => t.n), s = ns.join(" ");
  const concepts = new Set(tags.flatMap(x => [...x]));
  const firstAt = {};
  tags.forEach((x, i) => { for (const c of x) if (firstAt[c] == null) firstAt[c] = i; });
  const actOrder = [...concepts].filter(c => c.startsWith("A_")).sort((a, b) => firstAt[a] - firstAt[b]);
  let firstAction = actOrder.find(a => a !== "A_WANT" && a !== "A_DO") || actOrder[0] || null;

  // which of their documents and books are named
  let doc = bestName(ns, ctx.files, quoted); const book = bestName(ns, ctx.books, quoted);
  const sEnd = s.replace(/(\s+(por favor|porfa|please|gracias|thanks|ya|ahora|now))+$/, "");
  const tm = /\b(?:al libro|a la carpeta|al archivador|to the book|into the book|to the folder|into the folder|al|a|to|into|en el libro|en la carpeta|en|in|hacia|dentro de)\s+((?:\S+\s+){0,3}\S+)$/.exec(sEnd);
  const tail = tm ? tm[1] : null;
  let dest = null;
  if (tail) {
    const tn = tail.split(" "); dest = bestName(tn, ctx.books, quoted.filter(q => tail.includes("qq")));
    // "mueve Service agreement a Clients": the document is named before, the book after
    if (dest && dest.score >= 0.6) { const head = s.slice(0, tm.index).split(" ").filter(Boolean); const d2 = bestName(head, ctx.files, []); if (d2 && d2.score >= 0.6) doc = d2; }
  }
  const nameAt = new Set([...(doc && !doc.weak ? doc.at : []), ...(book && !book.weak ? book.at : [])]);

  const slots = { quoted };
  slots.thisDoc = concepts.has("S_THISDOC") && /\b(este documento|este pdf|este archivo|este fichero|este doc|esta pagina|esta hoja|el documento abierto|el que tengo abierto|documento actual|this document|this pdf|this file|this page|this doc|open document|current document|this one|aqui|here|esto)\b/.test(s);
  slots.thisBook = concepts.has("S_THISBOOK");
  slots.all = concepts.has("S_ALL") && /\b(todos los documentos|toda la biblioteca|todos los libros|todos mis documentos|all (my )?documents|all books|every document|whole library|todo|everything)\b/.test(s) && !concepts.has("S_ALLPAGES");
  slots.docName = doc && doc.score >= 0.6 ? doc.name : null;
  slots.bookName = book && book.score >= 0.6 ? book.name : null;
  slots.destBook = dest && dest.score >= 0.6 ? dest.name : null;
  slots.pages = pagesOf(ns, tags);
  slots.pos = posOf(s);
  slots.count = countOf(s);
  const col = ns.find(n => CONCEPTS.C_COLOR.re.test(n));
  if (col) { const c = COLORS.find(([re]) => re.test(col)); if (c) slots.color = { name: c[1], rgb: c[2] }; }
  slots.style = concepts.has("A_UL") ? "Underline" : concepts.has("A_STRIKE") ? "StrikeOut" : (concepts.has("A_HL") || concepts.has("A_MARK")) ? "Highlight" : null;
  const kinds = KINDS.filter(([, c]) => concepts.has(c)).map(([k]) => k);
  slots.kind = kinds[0] || null;
  slots.kinds = kinds;
  slots.blank = concepts.has("O_BLANK");
  slots.only = slots.kind === "dates" && /\b(vencimiento|vencimientos|caducidad|vence|vencen|caduca|caducan|expir\w*|deadline\w*|due|renovacion|renewal|plazo\w*)\b/.test(s) ? "expiry" : null;
  // the words to mark / find: quoted, else after "la palabra", "donde pone", else the words left
  let words = [...quoted];
  if (!words.length) {
    const m = /\b(?:la palabra|las palabras|el texto|la frase|el nombre|word|words|phrase|the text|donde (?:pone|dice|aparece|sale)|cada vez que (?:aparece|sale|pone)|where it says|wherever it says|every time it says)\s+(.+?)(?:\s+(?:en|con|de|in|with|on)\s+(?:color\s+)?(?:amarill\w*|verde|azul|roj\w*|rosa|naranja|morad\w*|lila|yellow|green|blue|red|pink|orange|purple|este|esta|todo|todos|this|all|every)\b.*)?$/.exec(s);
    if (m) {
      const a = ns.indexOf(m[1].split(" ")[0]);
      words = [toks.slice(a, a + m[1].split(" ").length).map(t => t.raw).join(" ")];
    }
  }
  slots.left = leftWords(toks, tags, nameAt);
  slots.words = words;
  // a title or a new name: quoted, else the words after "titulada / llamado / a"
  const after = (re) => { const m = re.exec(s); if (!m) return null; const k = s.slice(0, m.index + m[0].length).split(" ").filter(Boolean).length;
    let w = toks.slice(k).map(t => t.raw).join(" ").replace(/\s*\b(por favor|please|gracias|thanks)\b.*$/i, "");
    // what is said after the name is not the name: "…Obras 2026, ¿puedes?", "… please"
    w = w.replace(/(\s+(puedes|podrias|podrías|puede|vale|ok|okay|ya|ahora|now|porfa|pls|si puedes|can you|could you|thanks))+\s*$/i, "").trim();
    return w && !/^qq\d+$/.test(w) ? w : null; };
  const q0 = quoted[0] || null;
  slots.title = q0 || after(/\b(?:titulad[oa]|con (?:el )?titulo|de titulo|que (?:se llame|ponga|diga)|titled|called|named|saying|that says|with the title)\s*/);
  slots.newName = q0 || after(/\b(?:renombra\w*|rename\w*|llamalo|llamala|nombre|name)\b.*?\b(?:a|como|por|to|as|en)\s+/) || after(/\b(?:que se llame|llamado|llamada|called|named)\s+/);
  slots.note = q0 || after(/\b(?:que (?:diga|ponga)|diciendo|con el texto|que dice|saying|that says|with the text|with the words)\s*:?\s*/) || ((/:\s*(.{2,300})$/.exec(raw) || [])[1] || "").trim() || null;
  slots.sortKey = /\b(tamano|peso|size|bigger|largest|grandes|pesan)\b/.test(s) ? "size" : /\b(fecha|reciente|recientes|nuevo|nuevos|antiguo|antiguos|viejo|date|recent|newest|oldest|latest|modif\w*|cronologic\w*|chronolog\w*)\b/.test(s) ? "date" : /\b(tipo|clase|type|kind|extension|formato|format)\b/.test(s) ? "type" : "name";
  slots.newest = /\b(recientes?|nuevos? primero|mas nuevo|mas recientes?|ultimos? primero|newest|latest|most recent|recent first)\b/.test(s);
  slots.reverse = /\b(inverso|al reves|descendente|reverse|descending|z a la a|z to a|de la z)\b/.test(s);
  slots.dir = /\b(izquierda|left|antihorario|anticlockwise|counterclockwise|counter clockwise)\b/.test(s) ? -90 : /\b(180|al reves|boca abajo|upside down|media vuelta|vuelta entera)\b/.test(s) ? 180 : 90;
  const st = STATUS.find(([re]) => re.test(s));
  slots.status = /\b(quita|borra|elimina|remove|clear|sin estado|no status)\b/.test(s) && concepts.has("O_STATUS") ? "" : st ? st[1] : null;
  const pn = PANELS.find(([re]) => re.test(s));
  slots.tool = pn ? pn[1] : null;
  slots.everything = /\b(todas las (marcas|anotaciones)|todos los (subrayados|resaltados)|todo lo (marcado|subrayado|resaltado)|todas las que hay|all (the )?(marks|highlights|underlines|annotations)|every (mark|highlight)|all of them)\b/.test(s) && !/\b(bindex|tuyas|que has hecho|que hiciste|que has puesto|que pusiste|you made|you added|yours)\b/.test(s);
  slots.stampText = q0 || (/\b(aprobado|approved|pagado|paid|rechazado|rejected|revisado|reviewed|urgente|urgent|copia|copy|confidencial|confidential|recibido|received|borrador|draft)\b/.exec(s) || [])[1] || null;

  const lead = toks.length && tags[0].size && [...tags[0]].some(c => c.startsWith("A_"));
  const flags = {
    question: /\?/.test(raw) || (tags[0] && tags[0].has("Q_WORD")) || (tags[1] && tags[0].has("POLITE") && tags[1].has("Q_WORD")),
    can: concepts.has("CAN"), polite: concepts.has("POLITE"), quoted: quoted.length > 0,
    pagenum: !!(slots.pages && slots.pages.type === "list"), count: slots.count != null, namedDoc: !!slots.docName, namedBook: !!slots.bookName, destBook: !!slots.destBook,
    distinct: !!((doc && doc.weak) || (book && book.weak)),
    follow: concepts.has("FOLLOW"), pron: concepts.has("PRON"), neg: !!(tags[0] && tags[0].has("NEG")), short: toks.length <= 3, long: toks.length > 14, lead,
    thisDoc: slots.thisDoc, thisBook: slots.thisBook, color: !!slots.color, left: slots.left.length > 0, kind: !!slots.kind, pos: !!slots.pos,
    docOpen: !!ctx.docOpen, bookOpen: !!ctx.bookOpen,
    date: /\b(manana|pasado manana|hoy|esta tarde|esta noche|lunes|martes|miercoles|jueves|viernes|sabado|domingo|tomorrow|today|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|semana que viene|proxima semana|next week|next month|mes que viene|(?:en|dentro de|in) \d{1,3} (?:dias?|semanas?|meses|days?|weeks?|months?)|\d{1,2} de (?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)|(?:el )?dia \d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|on the \d{1,2}(?:st|nd|rd|th)?|(?:january|february|march|april|june|july|august|september|october|november|december) \d{1,2}|\d{1,2} (?:january|february|march|april|june|july|august|september|october|november|december))\b/.test(s),
    asStatus: /\b(como|as)\s+(revisad\w*|firmad\w*|hech\w*|terminad\w*|pendiente\w*|urgente\w*|complet\w*|acabad\w*|leid\w*|aprobad\w*|checked|reviewed|signed|done|finished|pending|urgent|complete\w*|read|waiting|approved|en espera)\b/.test(s),
    past: /\b(he|has|hemos|hice|hiciste|did|have i|i have|i did)\s+\w+(ado|ido|ed)\b|\b(he|has|hemos)\s+(subrayado|resaltado|marcado|hecho|puesto)\b/.test(s),
  };
  const u = { text: raw, toks, tags, concepts, firstAction, flags, slots, fixes };
  u.features = featuresOf(u, ctx.prev);
  const p = scores(u.features);
  const ranked = INTENTS.map(it => [it, p[it]]).sort((a, b) => b[1] - a[1]);
  u.intent = ranked[0][0]; u.conf = ranked[0][1]; u.alt = ranked.slice(1, 4).map(([intent, conf]) => ({ intent, conf }));
  // a follow-up ("hazlo tú", "y en azul", "ahora la página 3"): what was asked before, with what is new now
  if (ctx.prev && ctx.prev.intent && ctx.prev.intent !== "ask" && u.intent === ctx.prev.intent && (flags.follow || flags.pron || flags.neg || !firstAction || firstAction === "A_DO" || concepts.has("A_DO"))) u.followUp = true;
  return u;
}

// the features, for training (scripts/nlu)
export { featuresOf };
