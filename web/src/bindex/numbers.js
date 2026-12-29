// Questions about numbers in the documents: "¿cuántas temperaturas superan 22 °C?", "valores por encima de 22",
// "la temperatura más alta", "media de las notas", "facturas de más de 1.000 €", "how many readings are below 18".
// The question becomes a small query; every value of the documents is checked and counted exactly (in the index worker).
import { fold, terms } from "./text.js";

const NUM = String.raw`(-?\d{1,3}(?:[.\s]\d{3})+(?:[.,]\d+)?|-?\d+(?:[.,]\d+)?)`;
export function num(s) {
  let t = String(s).replace(/\s/g, "");
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");        // 1.234,56
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, "");                     // 1,234.56
  else t = t.replace(",", ".");                                                                  // 23,5
  const v = parseFloat(t);
  return isNaN(v) ? null : v;
}

const U = String.raw`(?:\s*(?:°\s?c|°|%|€|eur|euros|grados|degrees))?`;
const OPS = [
  ["between", new RegExp(String.raw`\b(?:entre|between|from)\s+(?:los\s+|las\s+)?${NUM}${U}\s*(?:y|and|-|a|to)\s+${NUM}`)],
  ["gte", new RegExp(String.raw`\b(?:al menos|como minimo|minimo de|a partir de|llegan a|alcanzan|at least|no less than|reach)\s+(?:los\s+|las\s+)?${NUM}|(?:>=|≥)\s*${NUM}|${NUM}${U}\s*(?:o mas|or more|or above|or higher|\+)`)],
  ["lte", new RegExp(String.raw`\b(?:como maximo|como mucho|maximo de|hasta|at most|no more than|up to)\s+(?:los\s+|las\s+)?${NUM}|(?:<=|≤)\s*${NUM}|${NUM}${U}\s*(?:o menos|or less|or below|or lower)`)],
  ["gt", new RegExp(String.raw`\b(?:superan?|superen|supere|sobrepasan?|sobrepas(?:o|aron|e|en)|pas(?:a|an|o|aron|e|en) de|exceden?|excedan|superiores?\s+a|por encima de|encima de|mas de|mayor(?:es)?\s+(?:que|de|a)|mas alt[ao]s?\s+(?:que|de)|above|over|more than|greater than|higher than|exceeds?|exceeding|bigger than|larger than)\s+(?:los?\s+|las?\s+|the\s+)?${NUM}|>\s*${NUM}`)],
  ["lt", new RegExp(String.raw`\b(?:menos de|por debajo de|debajo de|inferiores?\s+a|menor(?:es)?\s+(?:que|de|a)|mas baj[ao]s?\s+(?:que|de)|no llegan a|below|under|less than|lower than|fewer than|smaller than)\s+(?:los?\s+|las?\s+|the\s+)?${NUM}|<\s*${NUM}`)],
  ["eq", new RegExp(String.raw`\b(?:iguales?\s+a|exactamente|equal to|exactly)\s+${NUM}|(?:^|\s)=\s*${NUM}`)],
];
const AGG = [
  ["count", /^\W*(cuant[oa]s|how many|numero de|number of|cuenta|count)\b|\bcuantas veces\b|\bhow often\b/],
  ["avg", /\b(media|promedio|average|mean|de media|on average)\b/],
  ["sum", /\b(suma|sumar|total de|en total|in total|sum of|the total|add up)\b/],
  ["max", /\b(mas alt[ao]s?|maxim[ao]s?|la mayor|el mayor|highest|maximum|max|peak|pico|record|mas caliente|warmest|hottest|mas car[ao]|most expensive)\b/],
  ["min", /\b(mas baj[ao]s?|minim[ao]s?|la menor|el menor|lowest|minimum|min|mas fri[ao]|coldest|mas barat[ao]|cheapest)\b/],
];
const UNITS = [["°C", /°\s?c\b|°|\bgrados\b|\bdegrees?\b|\bcelsius\b/], ["%", /%|\bpor ?ciento\b|\bpercent\b/], ["€", /€|\beuros?\b|\beur\b/],
  ["$", /\$|\bdolares\b|\bdollars?\b|\busd\b/], ["£", /£|\blibras\b|\bpounds?\b|\bgbp\b/]];
const STOPS = new Set(terms(`cuantos cuantas cuanto cuanta how many much numero number valores valor values value datos dato numbers numeros cifras figures
  superan supera superen sobrepasan exceden encima debajo mas menos mayor menor mayores menores que de del la las los el entre and y the of in en that which are is son
  esta estan hay there have has todos todas all total suma sumar media promedio average mean maximo maxima minimo minima alto alta altos altas bajo baja bajos bajas
  highest lowest maximum minimum grados degrees celsius dame dime busca find show list encuentra encontrar has tienes have must si yes este esta this documento
  documento document documentos documents libro book por favor please above over below under than more less greater lower higher at least most hasta como al
  igual iguales exactly equal exceed exceeds valores no tengo quiero want need necesito ver see cuales which what que`));
const TEMP = /temperat|grad|degre|celsius|°/;
const MONEY = /^(import|preci|price|amount|cost|cust|factur|invoic|pag|pay|gast|expens|vent|sale|euro|diner|money|salari|sueld|cuot|fee|rent|ingres|revenu|cobr|deud|debt|presupuest|budget)/;

export function numberQuestion(text) {
  const t = " " + fold(String(text || "").replace(/º/g, "°")).replace(/[¿?¡!]/g, " ").replace(/\s+/g, " ") + " ";
  let op = null, a = null, b = null, rest = t;
  for (const [k, re] of OPS) {
    const m = re.exec(t);
    if (m) { const ns = m.slice(1).filter(x => x != null).map(num); op = k; a = ns[0]; b = ns[1] ?? null; rest = t.replace(m[0], " "); break; }
  }
  if (op && a == null) op = null;
  // "más de 30 días", "in more than 2 weeks": time to come, a question for the deadlines report
  if (op && /\d\s*(?:dias?|days?|semanas?|weeks?|mes(?:es)?|months?|anos?|years?|horas?|hours?)\b/.test(t)) return null;
  let agg = null;
  for (const [k, re] of AGG) if (re.test(t)) { agg = k; rest = rest.replace(re, " "); break; }
  if (op && (agg === "max" || agg === "min")) agg = null;        // "mayor que 22" is a condition, not the highest
  let unit = null;
  for (const [u, re] of UNITS) if (re.test(t)) { unit = u; break; }
  // what is measured: the words that are left ("temperaturas", "notas", "facturas")
  const words = terms(rest.replace(/-?\d+(?:[.,]\d+)?/g, " ")).filter(w => w.length > 2 && !STOPS.has(w));
  const measurable = /temperat|grad|degre|valor|value|numer|cifra|dato|nota|punt|score|mark|hora|hour|peso|weight|precio|price|importe|amount|cantidad|quantity|lectura|reading|medida|measure|porcentaje|percent|edad|age|altura|height|duracion|duration|registr|record|total|factura|invoice|gasto|cost/.test(t);
  // what narrows the rows ("del aula 1.4", "de la región Sur"): the words that are not the measure, and other numbers
  const q0 = { unit, words };
  const measure = (w) => GENERAL.test(w) || (isTemp(q0) ? TEMP.test(w) : isMoney(q0) ? MONEY.test(w) : w === words[0]);
  const used = [a, b].filter(x => x != null);
  const tags = (rest.replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, " ").match(/\d+(?:[.,]\d+)?/g) || []).filter(x => !used.includes(num(x)));
  const filters = [...words.filter(w => !measure(w)), ...tags];
  const mwords = words.filter(measure);
  if (op) return { op, a, b, agg: agg || "list", unit, words, mwords, filters };
  if (agg && agg !== "count" && measurable) return { op: null, a: null, b: null, agg, unit, words, mwords, filters };
  return null;
}
// does a row (with its page's top and its document's name) have every word that narrows the question?
const MONTH_NAMES = [["enero", "january", "jan", "ene"], ["febrero", "february", "feb"], ["marzo", "march", "mar"], ["abril", "april", "apr", "abr"], ["mayo", "may"], ["junio", "june", "jun"],
  ["julio", "july", "jul"], ["agosto", "august", "aug", "ago"], ["septiembre", "setiembre", "september", "sep", "sept"], ["octubre", "october", "oct"], ["noviembre", "november", "nov"], ["diciembre", "december", "dec", "dic"]];
const MONTH_OF = new Map(MONTH_NAMES.flatMap((ns, i) => ns.flatMap(n => terms(n).map(t => [t, i + 1]))));
export function fitsFilters(hay, filters) {
  if (!filters || !filters.length) return true;
  const f = fold(hay), ws = new Set(terms(hay));
  return filters.every(x => {
    if (/\d/.test(x)) return new RegExp("(^|[^\\d.,])" + x.replace(/[.,]/g, "[.,]") + "(?!\\d|[.,]\\d)").test(f);
    const m = MONTH_OF.get(x);
    if (m) return new RegExp(String.raw`\b\d{1,2}[/.-]0?${m}[/.-]\d{2,4}\b|\b\d{4}-0?${m}-\d{1,2}\b`).test(f) || ws.has(x);
    return ws.has(x) || [...ws].some(w => w.startsWith(x));
  });
}
const GENERAL = /^(lectur|reading|registr|record|medid|measur|valor|value|dat|cifr|figur|numer|number|vez|time|cantidad|quantit)/;

export const isTemp = (q) => q.unit === "°C" || q.words.some(w => TEMP.test(w));
export const isMoney = (q) => ["€", "$", "£"].includes(q.unit) || q.words.some(w => MONEY.test(w));
const moneyTitle = (t) => terms(t).some(w => MONEY.test(w)) || /€|\$|£/.test(t);

export function test(q, v) {
  const { op, a, b } = q;
  if (op === "gt") return v > a;
  if (op === "gte") return v >= a;
  if (op === "lt") return v < a;
  if (op === "lte") return v <= a;
  if (op === "eq") return Math.abs(v - a) < 1e-9;
  if (op === "between") return v >= Math.min(a, b) && v <= Math.max(a, b);
  return true;
}

// what in a line is not a measured value: dates, times, school years ("25/26"), rooms, pages, codes, phone numbers
const MON = "enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|january|february|march|april|may|june|july|august|september|october|november|december|ene|feb|mar|abr|jun|jul|ago|sep|sept|oct|nov|dic|jan|apr|aug|dec";
const NOT_VALUE = [
  /\b\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}\b/g, /\b\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]\.?\s?m\.?)?|\b\d{1,2}\s?h\s?\d{2}\b/gi,
  /\b\d{2,4}\s?[/-]\s?\d{2,4}\b/g, new RegExp(String.raw`\b\d{1,2}\s+(?:de\s+)?(?:${MON})\.?(?:\s+(?:de\s+)?\d{4})?|\b(?:${MON})\.?\s+\d{1,2}(?:,?\s+\d{4})?`, "gi"),
  /\b(?:room|sala|aula|clase|class|grupo|group|planta|floor|piso|puerta|door|edificio|building|page|pagina|pag|p\.|n[°º]\.?|num\.?|no\.|nº|#|ref\.?|id|version|v\.|curso|year|año|semana|week|dia|day|lote|batch|codigo|code|tel\.?|telefono|phone|cp|c\.p\.)\s*:?\s*\d+[a-z]?(?:[.,]\d+)?\b/gi,
  /\bp[aá]gina\s+\d+(?:\s+(?:de|of)\s+\d+)?|\bpage\s+\d+(?:\s+of\s+\d+)?/gi, /\b\d+\s?[ºª°]\s?(?:eso|bach\w*|primaria|fp|[abd-z]\b|curso|grado|año|piso|planta|izq\w*|dcha)/gi,
  /\b[a-z]+\d+[a-z\d]*\b/gi, /\b\d+[a-z]{2,}\b/gi, /\+?\d{2,4}(?:[ .]\d{2,4}){2,}\b/g, /^\s*\d{1,3}[.)]\s/gm, /\b(?:19|20)\d{2}\b(?![.,]\d)/g,
];
function mask(line) {
  let m = line;
  for (const re of NOT_VALUE) m = m.replace(re, (x) => " ".repeat(x.length));
  return m;
}
const NUM_RE = /-?\d+(?:[.,]\d+)?/g;
const AMOUNT = /(?:[€$£][ \t]?-?\d[\d.,]*\d|-?\d[\d.,]*\d?[ \t]?(?:€|EUR|USD|GBP|euros?)(?!\w))/gi;

// the numbers of a piece of text that could be what is asked about
function numbersIn(text, q, { marked = false } = {}) {
  const out = [];
  if (isMoney(q)) {
    AMOUNT.lastIndex = 0; let m;
    while ((m = AMOUNT.exec(text))) { const v = num(m[0].replace(/[^\d.,-]/g, "")); if (v != null) out.push({ v, raw: m[0].trim(), mark: true }); }
    return out;
  }
  const temp = isTemp(q), m = mask(text);
  NUM_RE.lastIndex = 0; let x;
  while ((x = NUM_RE.exec(m))) {
    const end = x.index + x[0].length, after = text.slice(end, end + 8), before = text.slice(Math.max(0, x.index - 1), x.index);
    if (/^[\d]/.test(after) || /[\d.,]/.test(before)) continue;
    const v = num(x[0]);
    if (v == null) continue;
    const mark = temp ? /^\s?(?:°|º|grados|degrees|c\b)/i.test(after) : q.unit === "%" ? /^\s?%/.test(after) : false;
    if (q.unit === "%" && !mark) continue;
    if (marked && !mark) continue;
    if (temp && (v < -40 || v > 70 || /^\s?(?:%|€|kg|h\b|min|cm|mm|m\b|personas|alumn|people)/i.test(after))) continue;
    if (/^\s?(?:months?|meses|mes\b|days?|d[ií]as?|years?|años?|weeks?|semanas?|hours?|horas?|personas|people|alumn\w*|students?|p[aá]ginas?|pages?|veces|times)\b/i.test(after)) continue;
    out.push({ v, raw: x[0] + (mark && temp ? " °C" : mark ? " %" : ""), mark });
  }
  return out;
}

const SEP = /\s*\|\s*|\t+|\s{3,}|\s·\s/;
const cellsOf = (line) => line.split(SEP).map(s => s.trim()).filter((s, i, a) => s || (i > 0 && i < a.length - 1));
function titleFits(title, q) {
  const f = fold(title);
  if (isTemp(q) && TEMP.test(f)) return true;
  if (isMoney(q) && moneyTitle(title)) return true;
  if (q.unit === "%" && /%|porcent|percent/.test(f)) return true;
  const ts = new Set(terms(title));
  return (q.mwords || q.words).some(w => ts.has(w));
}

// a table read from a PDF often comes one cell per line: the titles, then each row (rows apart by an empty line, or
// not). The column under the title that fits the question gives the values; the table goes on over the next pages.
const isTitle = (l) => l.length <= 40 && !/\d{2,}/.test(l.replace(/\(.*?\)|°\s?c/gi, "")) && l.split(/\s+/).length <= 5;
const longText = (l) => l.length > 70 || (l.split(/\s+/).length >= 7 && !/\d/.test(l));
function cellTables(lines, q, st, out) {
  const used = new Set();
  let i = 0;
  while (i < lines.length) {
    const l = lines[i].trim();
    // titles: a run of short lines without numbers, one of them about what is asked
    if (l && isTitle(l)) {
      let j = i; const run = [];
      while (j < lines.length && lines[j].trim() && isTitle(lines[j].trim())) run.push(lines[j++].trim());
      const col = run.findIndex(t => titleFits(t, q));
      if (run.length >= 2 && col >= 0) { st.tab = { k: run.length, col }; for (let x = i; x < j; x++) used.add(x); i = j; continue; }
    }
    if (st.tab && l && !longText(l)) {
      // the cells of one row: up to the next empty line, or k lines
      let j = i; const cells = [];
      while (j < lines.length && lines[j].trim() && cells.length < st.tab.k && !longText(lines[j].trim())) cells.push({ t: lines[j].trim(), at: j++ });
      const { k, col } = st.tab;
      if (cells.length >= 2 && (cells.length === k || cells.length === k - 1) && cells[col]) {
        for (const n of numbersIn(cells[col].t, { ...q, unit: q.unit === "°C" ? null : q.unit })) if (!isTemp(q) || (n.v >= -40 && n.v <= 70)) out.push({ ...n, line: cells.map(c => c.t).join(" · ") });
        for (const c of cells) used.add(c.at);
        i = j; continue;
      }
    }
    i++;
  }
  return used;
}

// every value of one page that fits the question: {v, raw, line}; st carries a table on to the next page
export function valuesOfPage(text, q, st = {}) {
  const lines = String(text || "").split(/\n/);
  const out = [];
  const temp = isTemp(q);
  const pageFits = !temp || TEMP.test(fold(text)) || st.tab;
  if (!pageFits) return out;
  const usedByCells = isMoney(q) ? new Set() : cellTables(lines, q, st, out);
  // 1. a spreadsheet row ("Fecha: 12/09/2025 · Temperatura (°C): 23,5"): only the columns about what is asked
  // 2. a table in the text: the column whose title is about it
  // 3. otherwise: values marked with the unit (23,5 °C); if there are none on the page, the plain numbers
  let col = -1, width = 0, anyCol = false;
  const plain = [];
  const markedOnPage = !isMoney(q) && (temp || q.unit === "%") && numbersIn(text, q, { marked: true }).length > 0;
  for (const [li, line] of lines.entries()) {
    if (!line.trim() || usedByCells.has(li)) continue;
    if (/^[^·]{1,60}:\s.+\s·\s/.test(line) || /^[^:·]{1,40}:\s[^·]+$/.test(line) && / · /.test(line)) {
      const cells = line.split(/\s·\s/);
      let used = false;
      for (const c of cells) {
        const i = c.indexOf(": ");
        if (i < 0) continue;
        if (titleFits(c.slice(0, i), q)) { used = true; anyCol = true; for (const n of numbersIn(c.slice(i + 2), { ...q, unit: q.unit === "°C" ? null : q.unit, words: q.words })) out.push({ ...n, line: line.trim() }); }
      }
      if (used) continue;
    }
    const cells = cellsOf(line);
    if (cells.length >= 2) {
      const h = cells.findIndex(c => titleFits(c, q) && !/\d{2,}/.test(c.replace(/°\s?c|\(.*?\)/gi, "")));
      if (h >= 0 && cells.filter(c => /\d/.test(c)).length <= 1) { col = h; width = cells.length; continue; }
      if (col >= 0 && Math.abs(cells.length - width) <= 0) {
        anyCol = true;
        for (const n of numbersIn(cells[col], { ...q, unit: q.unit === "°C" ? null : q.unit })) if (!temp || (n.v >= -40 && n.v <= 70)) out.push({ ...n, line: line.trim() });
        continue;
      }
    }
    if (anyCol) continue;
    if (!isMoney(q) && !temp && q.unit !== "%" && q.words.length && !q.words.some(w => terms(line).includes(w))) continue;
    // the document has a table of temperatures: the sentences around it give limits and advice, not readings
    if (temp && (st.tab || /recomendad|recommend|rango|range|l[ií]mite|limit|normativa|regulation|\bRD\s?\d|debe|should|must|m[aá]xim[oa] permitid|allowed/i.test(line))) continue;
    // a temperature in a sentence says so ("21,8 ºC", "la temperatura fue de 21"); a row of a table comes after its titles
    if (temp) {
      if (TEMP.test(fold(line))) st.seenTemp = true;
      else if (!(st.seenTemp && numbersIn(line, q).length >= 2)) continue;
    }
    plain.push({ line: line.trim(), ns: numbersIn(line, q, { marked: markedOnPage }) });
  }
  // a table read from a PDF (the columns are lost): rows with the same numbers of values; the column that looks
  // like what is asked (temperatures of a room: 10-35, often with decimals), or the one under its title
  const byK = new Map();
  for (const r of plain) if (r.ns.length >= 2 && !markedOnPage && !isMoney(q)) byK.set(r.ns.length, (byK.get(r.ns.length) || 0) + 1);
  const colOf = new Map();
  for (const [k, cnt] of byK) {
    if (cnt < 2) continue;
    const rows = plain.filter(r => r.ns.length === k);
    let best = -1, bs = -1;
    for (let j = 0; j < k; j++) {
      const vs = rows.map(r => r.ns[j]);
      const inRange = vs.filter(x => (temp ? x.v >= 10 && x.v <= 35 : true)).length / vs.length;
      const dec = vs.filter(x => /[.,]\d$/.test(x.raw.replace(/\s?°C$/, ""))).length / vs.length;
      const same = new Set(vs.map(x => x.v)).size === 1 && vs.length > 2 ? 0.5 : 0;
      const sc = temp ? inRange + 0.5 * dec - same : -j;
      if (sc > bs) { bs = sc; best = j; }
    }
    colOf.set(k, best);
  }
  for (const r of plain) {
    const j = colOf.get(r.ns.length);
    const pick = j != null && j >= 0 ? [r.ns[j]] : r.ns;
    for (const n of pick) out.push({ ...n, line: r.line });
  }
  return out;
}

export function figuresOf(values) {
  const vs = values.map(x => x.v);
  if (!vs.length) return null;
  const sum = vs.reduce((s, v) => s + v, 0);
  return { n: vs.length, sum, avg: sum / vs.length, max: Math.max(...vs), min: Math.min(...vs) };
}
