// "Organiza mi biblioteca": Bindex reads every document and proposes a clear name for each one - what it is, what
// it is about, who sent it and its month: «2026-03-05 15-13.pdf» -> «Factura agua Canal de Isabel II – mar 2026.pdf»,
// «ElectricIrelandGas.pdf» -> «Factura luz y gas Electric Ireland – dic 2026.pdf» - and, if asked, a book for each
// thing (Electricity and gas, Home, Insurance, Payslips, Taxes...). Nothing changes until the person says so; then it
// can all be undone with one click.
import { fold } from "./text.js";
import { S, SN, sayLoc } from "./say.js";
import { thinker } from "./think.js";
import { placeOf } from "./library.js";
import { readPlace, topicName, issuerOf } from "./radar.js";
import { books, settings } from "../state.js";

// what a document is, by its words (the first that fits)
const KINDS = [
  ["payslip", /\b(nomina|payslip|pay slip|net pay|liquido a percibir|fiche de paie|bulletin de salaire|gehaltsabrechnung|lohnabrechnung|busta paga|cedolino|recibo de vencimento)\b/],
  ["policy", /\b(poliza|policy|insurance|police d assurance|versicherungsschein|polizza|apolice)\b/],
  ["contract", /\b(contrato|contract|agreement|arrendamiento|lease|tenancy|contrat|vertrag|contratto|contrato)\b/],
  ["statement", /\b(extracto|statement|releve|kontoauszug|estratto conto|extrato)\b/],
  ["bill", /\b(factura|invoice|bill|amount due|total a pagar|importe total|facture|rechnung|fattura|bolletta|fatura|recibo)\b/],
  ["receipt", /\b(justificante|recibi|receipt|proof of payment|pagado|paid|quittance|quittung|ricevuta|comprovativo)\b/],
  ["certificate", /\b(certificado|certificate|certificat|bescheinigung|zertifikat|certificato|certidao)\b/],
  ["letter", /\b(carta|letter|lettre|brief|lettera|estimado|dear|cher|sehr geehrte|gentile|caro)\b/],
];
const KIND_NAME = { payslip: "Payslip", policy: "Policy", contract: "Contract", statement: "Statement", bill: "Bill", receipt: "Receipt", certificate: "Certificate", letter: "Letter" };
const BOOK_OF = { electricity: "Electricity and gas", gas: "Electricity and gas", water: "Water", phone: "Phone and internet", rent: "Housing", insurance: "Insurance", car: "Car", bank: "Bank", tax: "Taxes", medical: "Health",
  school: "Studies", fine: "Fines", loan: "Loans", work: "Work", travel: "Travel", payslip: "Payslips", id: "Personal documents" };

const clean = (s) => String(s).replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
const ext = (n) => (/\.[^.]{1,5}$/.exec(n) || [""])[0];
// a name that says nothing: a date, a number, "scan", "IMG_1234", "Doc impIMP"
export const unclear = (n) => /^(\d{4}[-_.]\d{2}[-_.]\d{2}|\d{8}|img|image|scan|scanned|escaneo|escaneado|doc|document|documento|file|archivo|pdf|foto|photo|cam|dsc|whatsapp|adobe scan|microsoft lens|camscanner|copia|copy|nuevo|new|untitled|sin titulo)\b|^[\d\s_\-.()]+$/i.test(shortName(n)) || shortName(n).length < 6;
const shortName = (s) => String(s || "").replace(/\.[^.]{1,5}$/, "");

// the plan: a new name (and a book) for each document
export async function organizePlan({ up, signal }) {
  const th = thinker(up);
  let place = placeOf("auto");
  if (place.kind === "doc") place = placeOf("book");
  const label = place.kind === "all" ? S("all your books") : "«" + place.list[0].name + "»";
  // the scans are read first, so they can have a name too («2026-03-05 15-13.pdf» is a water bill)
  try { const { readScans } = await import("./act.js"); await readScans(place, up, signal); } catch (e) {}
  const s1 = th.add(S("Reading every document of {0}", label));
  up({ busy: S("Reading the documents...") });
  const docs = await readPlace(place, { up, signal });
  th.done(s1, SN(docs.length, "Read {0} document of {1}", "Read {0} documents of {1}", docs.length, label));
  const s2 = th.add(S("Working out what each one is, who sent it and when"));
  const rows = [];
  for (const x of docs) {
    if (/^(portada|cover|indice|contents|couverture|deckblatt|copertina|capa|inhalt|sommaire)\b/i.test(x.f.name)) continue;
    const head = fold(x.f.name + " " + x.facts.slice(0, 50).map(y => y.line).join(" "));
    const kind = (KINDS.find(([, re]) => re.test(head)) || [])[0] || null;
    const issuer = issuerOf(x.facts);
    const tp = x.topic;
    if (!kind && !tp) continue;
    // "Factura luz y gas Electric Ireland – dic 2026"
    const what = [kind ? S(KIND_NAME[kind]) : "", tp && !(kind === "payslip" && tp === "payslip") ? topicName(tp) + (tp === "electricity" && /\b(gas|gprn)\b/.test(head) ? " " + S("and gas") : "") : "", issuer && !(tp && fold(topicName(tp)) === fold(issuer)) ? issuer : ""].filter(Boolean).join(" ");
    const when = x.date ? x.date.toLocaleDateString(sayLoc(), { month: "short", year: "numeric" }).replace(/\.(?=\s|$)/, "") : "";
    const name = clean(what.charAt(0).toUpperCase() + what.slice(1) + (when ? " – " + when : "")) + ext(x.f.name);
    const same = fold(shortName(name)) === fold(shortName(x.f.name));
    const book = tp && BOOK_OF[tp] ? S(BOOK_OF[tp]) : kind === "payslip" ? S("Payslips") : null;
    rows.push({ b: x.b, f: x.f, name: same ? x.f.name : name, book, tp, kind, unclear: unclear(x.f.name), on: !same && (unclear(x.f.name) || !!when) });
  }
  // two documents with the same new name: their day tells them apart
  const count = new Map();
  for (const r of rows) count.set(fold(r.name), (count.get(fold(r.name)) || 0) + 1);
  for (const r of rows) if (count.get(fold(r.name)) > 1) { const x = docs.find(y => y.f.id === r.f.id); if (x && x.date) r.name = shortName(r.name).replace(/ – .*$/, "") + " – " + x.date.toLocaleDateString(sayLoc(), { day: "numeric", month: "short", year: "numeric" }).replace(/\./g, "") + ext(r.f.name); }
  const used = new Map();
  for (const r of rows) { const k = fold(r.name); const n = (used.get(k) || 0) + 1; used.set(k, n); if (n > 1) r.name = shortName(r.name) + " (" + n + ")" + ext(r.name); }
  th.done(s2);
  th.close();
  const renames = rows.filter(r => r.on).length, topicsN = new Set(rows.map(r => r.book).filter(Boolean)).size;
  if (!rows.length) { up({ kind: "answer", text: S("I did not find anything to put in order in {0}: I could not tell what its documents are.", label), busy: "" }); return true; }
  up({ kind: "answer", busy: "", hits: [], extract: [],
    text: SN(renames, "I read {1} and I propose {0} clearer name", "I read {1} and I propose {0} clearer names", renames, label) + (topicsN > 1 ? " " + S("and, if you want, one book for each thing ({0}).", topicsN) : ".") + " " + S("Nothing changes until you say so, and it can be undone."),
    cards: [{ kind: "organize", rows: rows.map(r => ({ id: r.f.id, book: r.b.id, from: r.f.name, to: r.name, group: r.book, on: r.on, unclear: r.unclear })), multi: topicsN > 1 }] });
  return true;
}

// do it: the names (and the books); returns what to undo
export async function organizeApply(rows, { withBooks = false } = {}) {
  const { store } = await import("../state.js");
  const { moveFileTo, newBook } = await import("../actions.js");
  const { kindOf } = await import("../util.js");
  const done = [], made = [];
  done.made = made;
  for (const r of rows) {
    const b = books.value.find(x => x.id === r.book), f = b && b.files.find(y => y.id === r.id);
    if (!f) continue;
    const step = { id: f.id, from: f.name, to: f.name, book0: b.id, book1: b.id };
    if (r.to && r.to !== f.name) {
      const taken = b.files.filter(y => y.id !== f.id).map(y => fold(y.name));
      let nm = r.to, k = 2;
      while (taken.includes(fold(nm))) nm = shortName(r.to) + " (" + k++ + ")" + ext(r.to);
      try {
        await store.value.rename(f.id, nm);
        books.value = books.value.map(x => x.id === b.id ? { ...x, files: x.files.map(y => y.id === f.id ? { ...y, name: nm, kind: kindOf(nm, y.mime) } : y) } : x);
        step.to = nm;
      } catch (e) { continue; }
    }
    if (withBooks && r.group && fold(r.group) !== fold(b.name)) {
      let to = books.value.find(x => fold(x.name) === fold(r.group));
      if (!to) { to = await newBook(r.group, { quiet: true }); if (to) made.push(to.id); }
      const now = books.value.find(x => x.id === b.id), f2 = now && now.files.find(y => y.id === f.id);
      if (to && f2) { try { await moveFileTo(now, f2, to); step.book1 = to.id; } catch (e) {} }
    }
    done.push(step);
  }
  return done;
}
// and back, as it was
export async function organizeUndo(done) {
  const { store } = await import("../state.js");
  const { moveFileTo } = await import("../actions.js");
  const { kindOf } = await import("../util.js");
  let n = 0;
  for (const s of [...done].reverse()) {
    if (s.book1 !== s.book0) {
      const from = books.value.find(x => x.id === s.book1), to = books.value.find(x => x.id === s.book0), f = from && from.files.find(y => y.id === s.id);
      if (from && to && f) { try { await moveFileTo(from, f, to); } catch (e) {} }
    }
    if (s.to !== s.from) {
      const b = books.value.find(x => x.files.some(y => y.id === s.id));
      try { await store.value.rename(s.id, s.from); if (b) books.value = books.value.map(x => x.id === b.id ? { ...x, files: x.files.map(y => y.id === s.id ? { ...y, name: s.from, kind: kindOf(s.from, y.mime) } : y) } : x); n++; } catch (e) {}
    }
  }
  // the books made for it, now empty, go to the bin (where they can be got back)
  for (const id of done.made || []) {
    const b = books.value.find(x => x.id === id);
    if (b && !b.files.length) { try { await store.value.trash(id); books.value = books.value.filter(x => x.id !== id); } catch (e) {} }
  }
  return n;
}
