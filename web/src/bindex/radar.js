// Bindex looks by itself ("revisa mis documentos", "¿qué debería saber?"): it reads the whole book and says what a
// good assistant would point out without being asked -
//   the payments of the next 30 days and how much they come to, what ends or has to be renewed soon,
//   a bill that is much higher than usual, a bill that seems to be missing (November between October and December),
//   two documents that seem to be the same, how a bill changed since the one before, the clauses to watch in a
//   contract (notice, penalties, automatic renewal), and the scans it cannot read yet.
// Each finding comes with what can be done about it (remind me, open it, put it in my calendar, read the scans).
// No AI is needed, and nothing leaves the computer.
import { fold } from "./text.js";
import { S, SN, sayLoc } from "./say.js";
import { thinker } from "./think.js";
import { placeOf, ensure, readRest, noWords } from "./library.js";
import { factsOf, amountToPay } from "./analyst.js";
import { topicsOf } from "./finder.js";

const DAY = 86400000;
const iso = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const DUE = /(venc|vence|expir|caduc|renov|renew|due|deadline|fecha limite|plazo|hasta el|termin|finaliz|duracion|duration|cargo|direct debit|domicili|echeance|fallig|faellig|ablauf|frist|scad|prazo|pay by)/;
const NOT_DUE = /(emision|emitid|issued|bill date|fecha de factura|invoice date|nacimiento|birth|firmad|signed|efecto|inicio|start|desde|from|periodo|period|pagado|paid|pago recibido|payment received)/;
const PAYDATE = /(cargo|direct debit|domicili|pago|payment|pay by|zahl|abbuchung|addebito|fecha limite|due date|amount due)/;
const WATCH = /\b(penaliza\w*|penalty|penalties|preaviso|notice period|notice|permanencia|rescision|cancelaci\w*|cancellation|renovacion automatica|tacita|automatic(?:ally)? renew\w*|auto renew\w*|indemniza\w*|franquicia|excess|deductible|penalite|preavis|kundigung\w*|kuendigung\w*|vertragsstrafe|selbstbeteiligung|penale|preavviso|disdetta|franchigia|multa|aviso previo|rescisao|fidelizacao)\b/;
const CONTRACT = /\b(contrato|contract|agreement|poliza|policy|arrendamiento|lease|contrat|police d assurance|vertrag|versicherung|contratto|polizza|apolice)\b/;

// who sent it: the companies people get papers from most (as they write their names)
const ISSUERS = ["Iberdrola", "Endesa", "Naturgy", "Holaluz", "Repsol", "TotalEnergies", "EDP", "Electric Ireland", "Bord Gáis", "SSE Airtricity", "Energia", "British Gas", "Octopus", "EDF", "Engie", "Enel", "E.ON",
  "Canal de Isabel II", "Aguas de", "Irish Water", "Uisce Éireann", "Vodafone", "Movistar", "Orange", "Yoigo", "MásMóvil", "Digi", "Eir", "Three", "Virgin Media", "Sky", "Telekom", "TIM", "MEO",
  "Mapfre", "AXA", "Allianz", "Zurich", "Generali", "Mutua Madrileña", "Línea Directa", "Aviva", "FBD", "Santander", "BBVA", "CaixaBank", "Sabadell", "Bankinter", "ING", "AIB", "Bank of Ireland", "Revolut", "N26", "PTSB",
  "Hacienda", "Agencia Tributaria", "Revenue", "HMRC", "Ayuntamiento", "Seguridad Social", "Amazon", "Ryanair", "Iberia", "Aer Lingus", "Vueling"];
export function issuerOf(facts) {
  const text = " " + facts.slice(0, 80).map(y => y.line).join(" ") + " ";
  const ft = fold(text);
  let best = null, at = 1e9;
  for (const n of ISSUERS) { const i = ft.indexOf(fold(n)); if (i >= 0 && i < at && new RegExp("(?:^|[^\\p{L}])" + fold(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?:[^\\p{L}]|$)", "u").test(ft)) { best = n; at = i; } }
  return best;
}

const shortName = (s) => String(s || "").replace(/\.[^.]{1,5}$/, "");
const money = (v, cur = "EUR") => { try { return v.toLocaleString(sayLoc(), { style: "currency", currency: cur }); } catch (e) { return v.toFixed(2) + " €"; } };
const day = (d) => d.toLocaleDateString(sayLoc(), { day: "numeric", month: "long", year: "numeric" });
const monthName = (d) => d.toLocaleDateString(sayLoc(), { month: "long", year: "numeric" });
const TOPIC_NAME = { electricity: "electricity", gas: "gas", water: "water", phone: "phone and internet", rent: "rent", insurance: "insurance", car: "car", bank: "bank", tax: "taxes", medical: "health", school: "studies", fine: "fines", loan: "loans", work: "work", travel: "travel", payslip: "payslips", id: "documents" };
export const topicName = (id) => S(TOPIC_NAME[id] || id);

// the date of a document: its own date (bill date, date of issue), else the first date on its first page
export function dateOf(facts) {
  const own = facts.find(y => y.p === 0 && y.dates.length && /(bill date|fecha de emision|fecha de factura|invoice date|date de facture|rechnungsdatum|data fattura|data de emissao|emision|emitid|issued|fecha:|date:|datum:|periodo|period)/.test(y.fline));
  const first = facts.find(y => y.p === 0 && y.dates.length && !DUE.test(y.fline)) || facts.find(y => y.dates.length);
  return (own || first) ? (own || first).dates[(own || first).dates.length > 1 && /(periodo|period)/.test((own || first).fline) ? (own || first).dates.length - 1 : 0] : null;
}
// what a document is about: the topic with most words in its name and first page
export function topicOfDoc(name, facts) {
  const text = name + " " + facts.filter(y => y.p === 0).slice(0, 60).map(y => y.line).join(" ");
  const tps = topicsOf(text);
  if (!tps.length) return null;
  const t = " " + fold(text).replace(/[^\p{L}\p{N}]+/gu, " ") + " ";
  const scored = tps.map(tp => ({ id: tp.id, n: [...tp.words, ...tp.phrases].filter(w => w.length >= 3 && t.includes(" " + w + " ")).length + (topicsOf(name).some(x => x.id === tp.id) ? 3 : 0) }));
  scored.sort((a, b) => b.n - a.n);
  return scored[0].id;
}

// all the documents of a place, read, with what Bindex needs to know of each
export async function readPlace(place, { up, signal }) {
  const r = await ensure(place.list, { cachedOnly: true });
  if (r.unread.length) await readRest(r.unread, { signal, progress: (n, of, name) => up({ busy: S("Reading {0} of {1}: {2}", n, of, name) }) });
  const out = [];
  for (const b of place.list) for (const f of b.files) {
    if (signal?.aborted) break;
    if (!/\.(pdf|docx?|xlsx?|odt|txt|rtf)$/i.test(f.name)) continue;
    let facts = [];
    try { facts = await factsOf(f); } catch (e) {}
    if (!facts.read) continue;
    const pay = await amountToPay(f).catch(() => null);
    out.push({ b, f, facts, pay, date: dateOf(facts), topic: topicOfDoc(f.name, facts), issuer: issuerOf(facts) });
  }
  return out;
}

export async function radar({ up, signal, now = new Date() }) {
  const th = thinker(up);
  let place = placeOf("auto");
  if (place.kind === "doc") place = placeOf("book");
  const label = place.kind === "all" ? S("all your books") : "«" + place.list[0].name + "»";
  try { const { readScans } = await import("./act.js"); await readScans(place, up, signal); } catch (e) {}
  const s1 = th.add(S("Reading every document of {0}", label));
  up({ busy: S("Reading the documents...") });
  const docs = await readPlace(place, { up, signal });
  if (signal?.aborted) return true;
  // the same document twice (same amount and date, or the same first page): the second is left out of the sums
  const twin = new Map();
  { const sig = new Map(); for (const x of docs) { const head = x.facts.filter(y => y.p === 0).slice(0, 25).map(y => y.fline).join("|"); for (const k of [x.pay && x.date ? "p:" + x.pay.v + ":" + x.date.toDateString() + ":" + (x.issuer || "") : "", head.length > 80 ? "h:" + head : ""].filter(Boolean)) { if (sig.has(k) && sig.get(k).f.id !== x.f.id) { const y = sig.get(k), copy = (z) => /\b(copia|copy|kopie|copie|copiа|duplicado|duplicate)\b|\(\d+\)/i.test(z.f.name); if (copy(y) && !copy(x)) twin.set(y.f.id, x); else twin.set(x.f.id, y); break; } sig.set(k, x); } } }
  th.done(s1, SN(docs.length, "Read {0} document of {1}", "Read {0} documents of {1}", docs.length, label));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const items = [], cal = [];
  const at = (x, fact) => ({ b: x.b.id, f: x.f.id, p: fact ? fact.p : 0 });

  // 1. what has to be paid in the next 30 days, and what ends or has to be renewed in the next 90
  const s2 = th.add(S("Looking at the dates that are coming"));
  const coming = [];
  for (const x of docs) {
    for (const fact of x.facts) {
      if (!fact.dates.length) continue;
      const l = fact.fl || fact.fline;
      if (!(DUE.test(fact.fl) || (!fact.label && DUE.test(fact.fline))) || NOT_DUE.test(l)) continue;
      const ds = /(duracion|duration|durata|laufzeit|duree|duracao)/.test(l) && fact.dates.length > 1 ? [fact.dates.at(-1)] : fact.dates;
      for (const d of ds) if (d >= today && d - today <= 120 * DAY) coming.push({ x, fact, d, pay: PAYDATE.test(l) || (!!x.pay && !CONTRACT.test(fold(x.f.name))) });
    }
  }
  const seen = new Set();
  const uniq = coming.sort((a, b) => a.d - b.d).filter(y => { const k = y.x.f.id + (y.pay ? "p" : "e"); if (seen.has(k)) return false; seen.add(k); return true; });
  const pays = uniq.filter(y => y.pay && y.x.pay && y.d - today <= 30 * DAY && !twin.has(y.x.f.id));
  if (pays.length) {
    const total = pays.reduce((s, y) => s + y.x.pay.v, 0);
    items.push({ kind: "pay", icon: "€", text: SN(pays.length, "In the next 30 days you have {0} payment: {1}.", "In the next 30 days you have {0} payments: {1} in all.", pays.length, money(total, pays[0].x.pay.cur)),
      detail: pays.map(y => `${shortName(y.x.f.name)}: ${y.x.pay.raw} · ${day(y.d)}`), go: at(pays[0].x, pays[0].fact),
      actions: [{ label: S("Remind me of each one"), remind: pays.map(y => ({ text: S("Pay «{0}» ({1})", shortName(y.x.f.name), y.x.pay.raw), due: iso(new Date(Math.max(today.getTime(), y.d.getTime() - 2 * DAY))), f: y.x.f, b: y.x.b, p: y.fact.p })) }] });
    for (const y of pays) cal.push({ d: iso(y.d), title: S("Pay «{0}» ({1})", shortName(y.x.f.name), y.x.pay.raw) });
  }
  const ends = uniq.filter(y => !y.pay && y.d - today <= 90 * DAY && !twin.has(y.x.f.id));
  for (const y of ends.slice(0, 3)) {
    const n = Math.round((y.d - today) / DAY);
    items.push({ kind: "end", icon: "⏳", text: S("«{0}» ends in {1} days, on {2}.", shortName(y.x.f.name), n, day(y.d)), detail: [y.fact.line], go: at(y.x, y.fact),
      actions: [{ label: S("Remind me 30 days before"), remind: [{ text: S("Renew «{0}»", shortName(y.x.f.name)), due: iso(new Date(Math.max(today.getTime(), y.d.getTime() - 30 * DAY))), f: y.x.f, b: y.x.b, p: y.fact.p }] }] });
    cal.push({ d: iso(y.d), title: S("«{0}» ends", shortName(y.x.f.name)) });
  }
  th.done(s2);

  // 2. the bills of each thing (electricity, water...): how they changed, one much higher, one missing
  const s3 = th.add(S("Comparing the bills of each thing"));
  const groups = new Map();
  for (const x of docs) if (x.topic && x.pay && x.date && !CONTRACT.test(fold(x.f.name)) && !twin.has(x.f.id)) { const k = x.topic + "|" + (x.issuer || ""); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
  for (const [key, list] of groups) {
    const tp = key.split("|")[0];
    if (list.length < 2) continue;
    list.sort((a, b) => a.date - b.date);
    const last = list.at(-1), before = list.at(-2);
    const diff = last.pay.v - before.pay.v, pct = before.pay.v ? diff / before.pay.v * 100 : 0;
    const others = list.slice(0, -1).map(y => y.pay.v).sort((a, b) => a - b), med = others[Math.floor(others.length / 2)];
    if (list.length >= 3 && med && last.pay.v > med * 1.5) {
      items.push({ kind: "high", icon: "⚠", text: S("The last bill of {0}, «{1}», is {2}: {3}% more than usual ({4}).", topicName(tp), shortName(last.f.name), last.pay.raw, Math.round((last.pay.v / med - 1) * 100), money(med, last.pay.cur)), go: at(last, null),
        actions: [{ label: S("Circle it"), go: at(last, null), say: S("circle what has to be paid") }] });
    } else if (Math.abs(pct) >= 5) {
      items.push({ kind: "trend", icon: diff > 0 ? "↑" : "↓", text: diff > 0 ? S("{0}: the last bill ({1}) is {2}% higher than the one before ({3}).", topicName(tp), last.pay.raw, Math.round(pct), before.pay.raw) : S("{0}: the last bill ({1}) is {2}% lower than the one before ({3}).", topicName(tp), last.pay.raw, Math.round(-pct), before.pay.raw), go: at(last, null),
        actions: [{ label: S("Compare them"), say: S("compare «{0}» with «{1}»", shortName(last.f.name), shortName(before.f.name)) }] });
    }
    // a month without its bill: the bills come every month (or two) and one is not there
    const gaps = list.slice(1).map((y, i) => (y.date - list[i].date) / DAY).sort((a, b) => a - b);
    const step = gaps[Math.floor((gaps.length - 1) / 2)];
    if (list.length >= 2 && step >= 20 && step <= 70) {
      for (let i = 1; i < list.length; i++) {
        const g = (list[i].date - list[i - 1].date) / DAY;
        if (g > step * 1.6 && g > 45) {
          const miss = new Date(list[i - 1].date.getTime() + step * DAY);
          items.push({ kind: "gap", icon: "?", text: S("There is no bill of {0} for {1} (between «{2}» and «{3}»). Is it missing?", topicName(tp), monthName(miss), shortName(list[i - 1].f.name), shortName(list[i].f.name)), go: at(list[i], null) });
          break;
        }
      }
    }
  }
  th.done(s3);

  // 3. two documents that seem to be the same one (the same amount and date, or the same first page)
  const s4 = th.add(S("Looking for documents that seem repeated"));
  for (const [id, y] of twin) { const x = docs.find(z => z.f.id === id); items.push({ kind: "dup", icon: "⧉", text: S("«{0}» and «{1}» seem to be the same document.", shortName(y.f.name), shortName(x.f.name)), go: at(x, null), actions: [{ label: S("Compare them"), say: S("compare «{0}» with «{1}»", shortName(y.f.name), shortName(x.f.name)) }] }); }
  th.done(s4);

  // 4. what to watch in the contracts: notice, penalties, automatic renewal, excess
  const s5 = th.add(S("Reading the clauses of the contracts"));
  for (const x of docs) {
    if (!CONTRACT.test(fold(x.f.name + " " + x.facts.slice(0, 6).map(y => y.line).join(" ")))) continue;
    const lines = x.facts.filter(y => WATCH.test(y.fline) && y.line.length > 12).slice(0, 2);
    if (lines.length) items.push({ kind: "watch", icon: "§", text: S("In «{0}», keep in mind:", shortName(x.f.name)), detail: lines.map(y => y.line.slice(0, 160)), go: at(x, lines[0]),
      actions: [{ label: S("Underline it"), go: at(x, lines[0]), say: S("underline «{0}»", (WATCH.exec(lines[0].fline) || [""])[0]) }] });
  }
  th.done(s5);

  // 5. the scans without words yet
  const scans = noWords(place.list);
  if (scans.length) items.push({ kind: "scan", icon: "⌕", text: SN(scans.length, "{0} document is a scan without words yet, so I cannot search it: {1}.", "{0} documents are scans without words yet, so I cannot search them: {1}.", scans.length, scans.slice(0, 3).map(n => "«" + shortName(n) + "»").join(", ")),
    actions: [{ label: S("Read them now"), say: S("read the scans") }] });

  const ORDER = ["pay", "end", "high", "gap", "dup", "trend", "watch", "scan"];
  items.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  th.close();
  const text = items.length ? SN(items.length, "I have looked at {1}: there is {0} thing you should know.", "I have looked at {1}: there are {0} things you should know.", items.length, label)
    : S("I have looked at {0} and there is nothing that needs you now: no payments or ends coming, nothing repeated or missing.", label);
  up({ kind: "answer", text, hits: [], extract: [], cards: items.length ? [{ kind: "radar", items: items.slice(0, 10), cal }] : [], busy: "" });
  return true;
}

// the dates, as a calendar file (Google Calendar, Outlook and Apple Calendar open it): each one with a warning the day before
export function calendarFile(list) {
  const cal = list.map(e => ({ ...e, d: e.d instanceof Date ? e.d : new Date(e.d + "T12:00:00") }));
  const p = (n) => String(n).padStart(2, "0");
  const d8 = (d) => d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
  const esc = (s) => String(s).replace(/[\\,;]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const ev = cal.map((e, i) => ["BEGIN:VEVENT", `UID:bindlens-${d8(e.d)}-${i}-${Math.random().toString(36).slice(2, 8)}@bindlens.com`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d8(e.d)}`,
    `DTEND;VALUE=DATE:${d8(new Date(e.d.getTime() + DAY))}`, `SUMMARY:${esc(e.title)}`, "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", `DESCRIPTION:${esc(e.title)}`, "END:VALARM", "END:VEVENT"].join("\r\n"));
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//BindLens//Bindex//EN", "CALSCALE:GREGORIAN", ...ev, "END:VCALENDAR"].join("\r\n") + "\r\n";
}

// reminders in the tasks, straight (the buttons of the findings)
export async function addReminders(list) {
  const { settings, setSetting } = await import("../state.js");
  const { uid } = await import("../util.js");
  const tasks = list.map(r => ({ id: uid(), text: String(r.text).slice(0, 200), who: "", due: r.due, made: Date.now(), done: 0, by: "bindex", fileId: r.f.id, file: r.f.name, page: r.p || 0, bookId: r.b.id, book: r.b.name }));
  setSetting("tasks", [...tasks, ...(settings.value.tasks || [])]);
  return tasks.length;
}
