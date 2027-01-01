// What the person wants, as a plan Bindex can carry out: an answer from the documents, a report, a summary or a search.
// The rules below understand most requests on their own (Spanish and English), instantly and without any AI.
// When the browser has an AI model, it reads the requests the rules are not sure of, and can only answer with
// a plan of this same shape - the numbers and rows of a report are always counted by BindLens, never written by the AI.
import { REPORTS } from "../reports/run.js";
import { fold } from "./text.js";
import { brain, askJSON } from "./ai.js";
import { isEs } from "../i18n.js";

const ACTIONS = ["answer", "report", "summary", "find", "help"];
const IDS = REPORTS.map(r => r.id);

// ---- dates the person names: "en marzo", "this month", "next 30 days", "2026", "el último trimestre"
const MON = { enero: 0, january: 0, jan: 0, febrero: 1, february: 1, feb: 1, marzo: 2, march: 2, mar: 2, abril: 3, april: 3, apr: 3,
  mayo: 4, may: 4, junio: 5, june: 5, jun: 5, julio: 6, july: 6, jul: 6, agosto: 7, august: 7, aug: 7, septiembre: 8, setiembre: 8,
  september: 8, sep: 8, sept: 8, octubre: 9, october: 9, oct: 9, noviembre: 10, november: 10, nov: 10, diciembre: 11, december: 11, dec: 11 };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const day = (y, m, d) => new Date(y, m, d);

export function datesIn(text, now = new Date()) {
  const t = " " + fold(text) + " ";
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const range = (a, b, label) => ({ from: iso(a), to: iso(b), label });
  let x;
  if ((x = /\b(?:proximos|siguientes|next|coming)\s+(\d{1,3})\s+(dias|days|semanas|weeks|meses|months)\b/.exec(t))) {
    const n = +x[1], k = /sem|week/.test(x[2]) ? 7 : /mes|month/.test(x[2]) ? 30 : 1;
    return range(day(y, m, d), day(y, m, d + n * k), x[0].trim());
  }
  if ((x = /\b(?:ultimos|pasados|last|past)\s+(\d{1,3})\s+(dias|days|semanas|weeks|meses|months)\b/.exec(t))) {
    const n = +x[1], k = /sem|week/.test(x[2]) ? 7 : /mes|month/.test(x[2]) ? 30 : 1;
    return range(day(y, m, d - n * k), day(y, m, d), x[0].trim());
  }
  if (/\b(hoy|today)\b/.test(t)) return range(day(y, m, d), day(y, m, d), "today");
  if (/\b(manana|tomorrow)\b/.test(t) && !/\bpor la manana\b/.test(t)) return range(day(y, m, d + 1), day(y, m, d + 1), "tomorrow");
  if (/\b(esta semana|this week)\b/.test(t)) { const w = (now.getDay() + 6) % 7; return range(day(y, m, d - w), day(y, m, d - w + 6), "week"); }
  if (/\b(la semana que viene|la proxima semana|next week)\b/.test(t)) { const w = (now.getDay() + 6) % 7; return range(day(y, m, d - w + 7), day(y, m, d - w + 13), "next week"); }
  if (/\b(este mes|this month|mes actual)\b/.test(t)) return range(day(y, m, 1), day(y, m + 1, 0), "month");
  if (/\b(el mes que viene|el proximo mes|el mes siguiente|next month)\b/.test(t)) return range(day(y, m + 1, 1), day(y, m + 2, 0), "next month");
  if (/\b(el mes pasado|last month|el mes anterior)\b/.test(t)) return range(day(y, m - 1, 1), day(y, m, 0), "last month");
  if (/\b(este ano|this year|ano actual|en lo que va de ano)\b/.test(t)) return range(day(y, 0, 1), day(y, 11, 31), "year");
  if (/\b(el ano que viene|el proximo ano|next year)\b/.test(t)) return range(day(y + 1, 0, 1), day(y + 1, 11, 31), "next year");
  if (/\b(el ano pasado|last year|el ano anterior)\b/.test(t)) return range(day(y - 1, 0, 1), day(y - 1, 11, 31), "last year");
  const q = /\b(?:(primer|1er|segundo|2o|tercer|3er|cuarto|4o)\s+trimestre|q([1-4])|(first|second|third|fourth)\s+quarter|(este|this)\s+(?:trimestre|quarter)|(el ultimo|del ultimo|ultimo|last|previous)\s+(?:trimestre|quarter))\b(?:\s+(?:de|of)?\s*(\d{4}))?/.exec(t);
  if (q) {
    const ORD = { primer: 0, "1er": 0, segundo: 1, "2o": 1, tercer: 2, "3er": 2, cuarto: 3, "4o": 3, first: 0, second: 1, third: 2, fourth: 3 };
    let qi = q[1] ? ORD[q[1]] : q[2] ? +q[2] - 1 : q[3] ? ORD[q[3]] : Math.floor(m / 3);
    let yy = q[6] ? +q[6] : y;
    if (q[5]) { qi = Math.floor(m / 3) - 1; if (qi < 0) { qi = 3; yy = y - 1; } }
    return range(day(yy, qi * 3, 1), day(yy, qi * 3 + 3, 0), "quarter");
  }
  const mons = Object.keys(MON).sort((a, b) => b.length - a.length).join("|");
  if ((x = new RegExp(String.raw`\b(?:en|de|in|for|del?|durante|during)?\s*(${mons})\b(?:\s+(?:de|of)?\s*(\d{4}))?`).exec(t))) {
    // a month word alone is not enough for the short ones ("mar", "may" are also words)
    if (x[1].length > 3 || x[2] || /\b(en|in)\s+(mar|may|jun|jul)\b/.test(t)) {
      const mi = MON[x[1]];
      let yy = x[2] ? +x[2] : y;
      return range(day(yy, mi, 1), day(yy, mi + 1, 0), x[0].trim());
    }
  }
  if ((x = /\b(?:antes del?|before|hasta el?|until)\s+(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/.exec(t))) return range(day(1900, 0, 1), day(+x[3], +x[2] - 1, +x[1]), x[0].trim());
  if ((x = /\b(?:despues del?|after|desde el?|since|from)\s+(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/.exec(t))) return range(day(+x[3], +x[2] - 1, +x[1]), day(2200, 0, 1), x[0].trim());
  if ((x = /\b(?:en|de|del|in|for|of|ano|year)\s+((?:19|20)\d{2})\b/.exec(t)) || (x = /(?:^|\s)((?:19|20)\d{2})(?:\s|$)/.exec(t))) return range(day(+x[1], 0, 1), day(+x[1], 11, 31), x[1]);
  return null;
}

// ---- the rules
const R = (s) => new RegExp(s, "i");
const KIND = [
  ["deadlines", R(String.raw`\b(vencim\w*|vence\w*|vencen|caduc\w*|plazos?|deadlines?|due dates?|expir\w*|renov\w*|renewals?|fechas? limite|valid[oa]? hasta|valid until|cuando (acaba|termina)n?|fin de contrato|terminan|acaban|finalizan|that end|which end|ending|end this|end next|end in|ends? (?:on|by|before))\b`)],
  ["privacy", R(String.raw`\b(datos personales|personal data|gdpr|rgpd|lopd|dni|nie|iban|pps|tarjetas? de credito|credit cards?|datos sensibles|sensitive data)\b`)],
  ["duplicates", R(String.raw`\b(duplicad\w*|duplicates?|repetid\w*|copias? iguales|same file twice)\b`)],
  ["health", R(String.raw`\b(escanead\w* sin texto|scanned pages?|paginas? vacias|empty pages?|no se (pueden )?abr\w*|cannot be opened|salud de los documentos|document health|archivos? muy grandes)\b`)],
  ["marks", R(String.raw`\b(resaltad\w*|subrayad\w*|highlights?|mis notas|my notes|mis marcas|my marks|lo que (he |)marque|lo que marque)\b`)],
  ["case", R(String.raw`\b(que falta|what is missing|faltan|missing documents?|requisitos|checklist|expedientes?)\b`)],
  ["status", R(String.raw`\b(estado de (los |)archivos|status of (the |)files|pendientes de firma|archivos pendientes|files pending)\b`)],
  ["forms", R(String.raw`\b(formularios?|forms? answers?|respuestas de (los |)formularios)\b`)],
  ["money", R(String.raw`\b(importes?|dinero|money|facturas?|facturad\w*|facturacion|invoices?|pagos?|payments?|gastos?|expenses?|costes?|costs?|precios?|prices?|cobr\w*|presupuestos?|quotes?|totales|total de|totals?|sumas?|sum of|amounts?|euros?|ventas|sales|ingresos|revenue|turnover|cuanto (dinero|suma|cuesta|cuestan|vale|hemos|he|vendimos|hemos vendido|facturamos)|how much)\b|€|\$|£`)],
  ["contacts", R(String.raw`\b(contactos?|contacts?|personas? de contacto|agenda|directorio|directory|quien es quien|who is who)\b`)],
  ["Emails", R(String.raw`\b(correos?( electronicos?)?|emails?|e-mails?|direcciones de correo)\b`)],
  ["Phones", R(String.raw`\b(telefonos?|phones?|moviles?|mobiles?|numeros de telefono)\b`)],
  ["Addresses", R(String.raw`\b(direcciones|domicilios?|addresses|postcodes?|codigos? postales?|eircodes?)\b`)],
  ["Companies", R(String.raw`\b(empresas?|companies|company|organizaciones|organisations?|organizations?|proveedores|suppliers?|clientes|clients?|customers?)\b`)],
  ["IDs", R(String.raw`\b(numeros de (referencia|factura|pedido|expediente)|reference numbers?|ids?|referencias|invoice numbers?|order numbers?)\b`)],
  ["Links", R(String.raw`\b(enlaces?|links?|webs?|urls?|paginas web|websites?)\b`)],
  ["Dates", R(String.raw`\b(todas las fechas|all (the )?dates|fechas|dates)\b`)],
  ["Names", R(String.raw`\b(nombres|names|personas|people|gente)\b`)],
  ["tables", R(String.raw`\b(tablas?|tables?|hojas? de calculo|spreadsheets?)\b`)],
];
const LISTY = R(String.raw`^(haz|hazme|haga|crea|crear|genera|generar|saca|sacame|dame|muestra|muestrame|ensename|lista|listame|prepara|preparame|make|create|generate|build|give|show|list|prepare|export|exporta|necesito|quiero|i need|i want|pon|ponme)\b|\b(informe|informes|reporte|reportes|report|reports|listado|lista|list|tabla|table|todos|todas|all|cada|every|each|resumen de (todos|todas)|cuales|cuantos|cuantas|which|how many)\b`);
const QUESTION = R(String.raw`^(que|cual|cuales|cuando|quien|quienes|cuanto|cuanta|cuantos|cuantas|donde|como|por que|porque|hay|existe|tiene|tienen|es|son|esta|estan|se|puedo|what|when|who|whom|how|which|where|why|is|are|was|were|does|do|did|can|could|has|have|should)\b`);
const SUMMARY = R(String.raw`\b(resum\w*|summar\w*|sintesis|sintetiza|tl;?dr|de que (va|trata)|que dice (este|el) (documento|libro|pdf|archivo)|what is (this|it) about|lo mas importante|key points|puntos clave|ideas principales|main points)\b`);
const FIND = R(String.raw`^(busca|buscame|buscar|encuentra|encuentrame|localiza|find|search|look for|locate|donde (esta|estan|aparece|aparecen|sale|salen|se menciona)|where (is|are|does)|en que (documento|pagina|libro))\b`);
const PERSON = R(String.raw`\b(?:todo (?:lo que hay )?sobre|todo de|everything (?:about|on)|all about|toda la informacion de|ficha de)\s+(.+)$`);
const HELP = R(String.raw`^(hola|buenas|hello|hi|hey|gracias|thanks|thank you|ayuda|help|que (puedes|sabes) hacer|what can you do|quien eres|who are you|como funcionas|how do you work)\b`);
const ROWS = R(String.raw`\b(?:filas|rows|lineas|lines)\s+(?:con|de|que (?:tengan|contengan|digan)|with|containing|that (?:have|contain|say))\s+(.+)$`);
const COLS = R(String.raw`\b(?:columnas?|columns?)\s+(?:de\s+|of\s+)?(.+)$`);

export function scopeIn(text) {
  const t = fold(text);
  if (/\b(este|esta) (documento|archivo|pdf|fichero)\b|\bthis (document|file|pdf)\b/.test(t)) return "doc";
  if (/\b(este|esta) (libro|carpeta|expediente)\b|\bthis (book|folder)\b/.test(t)) return "book";
  if (/\b(todos los libros|toda la biblioteca|todas las carpetas|en todo|todos mis documentos|all (the )?books|whole library|all my (documents|files)|everywhere|en todas partes)\b/.test(t)) return "all";
  return "auto";
}

const quoted = (s) => { const m = /["«“']([^"»”']{2,80})["»”']/.exec(s); return m ? m[1].trim() : ""; };

// the words worth searching for: what is left without the request words
const ASKWORDS = /\b(haz|hazme|crea|genera|saca|dame|muestra|muestrame|ensename|lista|listame|prepara|make|create|generate|build|give|show|list|prepare|export|exporta|informe|informes|reporte|report|listado|tabla|table|busca|buscame|buscar|encuentra|find|search|look|for|resume|resumen|summarise|summarize|summary|por favor|please|del?|en|in|on|of|the|el|la|los|las|un|una|mi|mis|my|este|esta|this|that|which|que|lo|todos|todas|todo|all|everything|anything|mentions?|menciona|mencionan|habla|hablan|hable|hablen|mencione|mencionen|trate|traten|trata|tratan|speaks?|talks?|about|sobre|says?|dice|dicen)\b/gi;
export function cleanQuery(text) {
  return String(text || "").replace(/[?¿!¡.]+/g, " ").replace(ASKWORDS, " ").replace(/\s+/g, " ").trim();
}

export function rulePlan(text) {
  const raw = String(text || "").trim();
  const t = fold(raw).replace(/[¿?¡!]/g, " ").replace(/\s+/g, " ").trim();
  const when = datesIn(raw);
  const scope = scopeIn(raw);
  const q = quoted(raw);
  const base = { action: "answer", report: "none", query: q, keywords: [], from: when?.from || "", to: when?.to || "", scope, title: "", sure: false };
  if (!t) return base;
  if (HELP.test(t) && t.split(" ").length <= 6) return { ...base, action: "help", sure: true };
  let m;
  if ((m = PERSON.exec(raw.replace(/[?¿!¡.]+$/, "")))) return { ...base, action: "report", report: "person", query: q || m[1].trim(), sure: true };
  if (SUMMARY.test(t)) return { ...base, action: "summary", sure: true };
  if ((m = ROWS.exec(raw))) return { ...base, action: "report", report: "rows", query: q || m[1].replace(/[?.!]+$/, "").trim(), sure: true };
  if ((m = COLS.exec(raw)) && LISTY.test(t)) return { ...base, action: "report", report: "columns", query: q || m[1].replace(/[?.!]+$/, "").replace(/\s+(y|and)\s+/gi, ", ").trim(), sure: true };
  const kinds = KIND.filter(([, re]) => re.test(t)).map(([id]) => id);
  const lead = raw.replace(/^[¿¡\s]+/, "");
  const fm = FIND.exec(fold(lead));
  if (fm && !kinds.length) {
    const what = q || lead.slice(fm[0].length).replace(/^\s*(?:el|la|los|las|the|a|an|un|una|de|del|por|for|a)\s+/i, "").replace(/^\s*(?:(?:la|las|el|the|le|les|das|die|a|as)\s+)?(?:palabras?|texto|frase|words?|text|phrase|mots?|wort|worter|parola|parole|palavras?)\s+/i, "").replace(/[?.!¡¿"«»]+/g, " ").trim();
    return { ...base, action: "find", report: "find", query: what, sure: !!what };
  }
  const listy = LISTY.test(t), question = QUESTION.test(t) || /\?\s*$/.test(raw);
  if (kinds.length) {
    // phones and emails together (or names with them) are the people and contacts report
    const contactish = kinds.filter(k => ["contacts", "Emails", "Phones", "Addresses", "Names"].includes(k));
    const id = contactish.length >= 2 ? "contacts" : kinds[0];
    if (!question) return { ...base, action: "report", report: id, sure: true };
    // "¿qué facturas vencen en marzo?", "which contracts expire this year?": the list of them
    if (id === "deadlines" && (when || /^(que|cuales|which|what)\b/.test(t))) return { ...base, action: "report", report: id, sure: true };
    // "¿cuándo vence el contrato de Acme?" is a question; "plazos de este libro" or "haz un informe de plazos" a report
    const short = t.split(" ").length <= 5;
    if (listy || (!question && short) || /\b(cuantos|cuantas|how many|cuanto suma|total)\b/.test(t)) {
      return { ...base, action: "report", report: id, sure: listy || short };
    }
    return { ...base, action: "answer", report: id, keywords: [], sure: false };
  }
  if (listy && /\b(informe|reporte|report|listado)\b/.test(t)) return { ...base, action: "report", report: "mentions", query: q || cleanQuery(raw), sure: false };
  return base;
}

// ---- the AI planner (only when the browser has a model): it fills the same plan, never the results
const SCHEMA = {
  type: "object",
  properties: {
    action: { type: "string", enum: ACTIONS },
    report: { type: "string", enum: [...IDS, "none"] },
    query: { type: "string" },
    keywords: { type: "array", items: { type: "string" }, maxItems: 10 },
    from: { type: "string" },
    to: { type: "string" },
    scope: { type: "string", enum: ["doc", "book", "all", "auto"] },
    title: { type: "string" },
  },
  required: ["action", "report", "query", "keywords", "from", "to", "scope", "title"],
  additionalProperties: false,
};

function catalogue() {
  return REPORTS.map(r => `- ${r.id}: ${r.desc}${r.ask ? " (needs query: " + r.ask + ")" : ""}`).join("\n");
}

function plannerPrompt(text, prev) {
  const today = iso(new Date());
  return `Today is ${today}. A person writes to Bindex, the assistant of BindLens (an app that keeps their PDFs, Word and Excel files in "books"). Turn the message into a plan.
action:
- "report": they want a list or table taken from many documents (people, deadlines, amounts, tables, dates...). Pick "report" from the catalogue.
- "answer": a question whose answer is inside the documents (what does it say, when, who, how much, is there...).
- "summary": summarise the open document or book.
- "find": where a word, a name or a number appears.
- "help": a question about Bindex itself, a greeting or thanks.
Catalogue of reports:
${catalogue()}
query: the exact name, word, value or column titles they gave (for find, person, rows, snapshot, columns); otherwise "".
keywords: the words to search the documents for, with synonyms in English and Spanish (e.g. contrato, contract, agreement). Never the request words (report, list, informe).
from / to: the date range they ask for as YYYY-MM-DD, or "".
scope: "doc" for this document, "book" for this book, "all" for all books or everything, otherwise "auto".
title: a short title for the result in ${isEs ? "Spanish" : "English"}.
Examples:
"haz un informe de los vencimientos de este libro" -> {"action":"report","report":"deadlines","query":"","keywords":["vencimiento","renovación","expiry"],"from":"","to":"","scope":"book","title":"Vencimientos"}
"what does the lease say about pets?" -> {"action":"answer","report":"none","query":"","keywords":["pets","mascotas","animals","animales","lease","arrendamiento"],"from":"","to":"","scope":"auto","title":"Pets in the lease"}
"todo sobre María López" -> {"action":"report","report":"person","query":"María López","keywords":["María López"],"from":"","to":"","scope":"auto","title":"María López"}
"teléfonos y correos de los proveedores" -> {"action":"report","report":"contacts","query":"","keywords":["proveedor","supplier"],"from":"","to":"","scope":"auto","title":"Contactos de proveedores"}
${prev ? `The previous request was: ${JSON.stringify(prev)}. If the new message only changes it (another date, another book), keep the rest.\n` : ""}Message: ${text}`;
}

// the plan: the rules first; the AI (when there is one) for what the rules are not sure of
export async function makePlan(text, { prev = null, signal, wantReport = false } = {}) {
  const r = rulePlan(text);
  if (wantReport && r.action !== "report") { r.action = "report"; if (r.report === "none") { r.report = "mentions"; r.query = r.query || cleanQuery(text); } }
  // a short follow-up that only changes the dates or the place ("y solo los de marzo", "now for all books")
  const follow = prev && !r.sure && (r.from || r.scope !== "auto") && fold(text).split(/\s+/).length <= 8 && !QUESTION.test(fold(text));
  if (follow) return finish({ ...prev, from: r.from || prev.from, to: r.to || prev.to, scope: r.scope !== "auto" ? r.scope : prev.scope, sure: true }, text);
  const b = brain.value;
  // a plain question goes straight to the answer: the AI planner is only for requests the rules could not place
  const plainQuestion = r.action === "answer" && r.report === "none" && (QUESTION.test(fold(text)) || /\?\s*$/.test(text));
  // with the AI in the cloud there is no planner: the AI itself understands the request (agent.js)
  if (r.sure || plainQuestion || b.state !== "ready" || b.kind === "cloud") return finish(r, text);
  try {
    const ai = await askJSON(plannerPrompt(text, prev), SCHEMA, { signal, timeout: 5000 });
    if (!ai || !ACTIONS.includes(ai.action)) return finish(r, text);
    const p = { ...r, ...ai, sure: true };
    if (wantReport && p.action !== "report") { p.action = "report"; if (p.report === "none") p.report = r.report !== "none" ? r.report : "mentions"; }
    if (p.action === "report" && (!IDS.includes(p.report))) p.report = r.report !== "none" ? r.report : "mentions";
    // the dates the rules read are exact; the AI's only when the rules found none
    if (r.from || r.to) { p.from = r.from; p.to = r.to; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.from || "")) p.from = "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.to || "")) p.to = "";
    if (r.scope !== "auto") p.scope = r.scope;
    if (r.query && !p.query) p.query = r.query;
    return finish(p, text);
  } catch (e) {
    return finish(r, text);
  }
}

function finish(p, text) {
  const def = REPORTS.find(x => x.id === p.report);
  if (p.action === "report" && def?.ask && !p.query) p.query = cleanQuery(text);
  if (p.action === "find" && !p.query) p.query = cleanQuery(text);
  if (!p.keywords || !p.keywords.length) p.keywords = [cleanQuery(text) || text];
  return p;
}
