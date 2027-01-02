// Finding a document by what it is, not only by its name - as a person would:
//   "la factura de luz"      -> «ElectricIrelandGas.pdf» (its name says "Electric", its pages "electricity", "kWh")
//   "el contrato del piso"   -> the lease; "el seguro del coche" -> the car insurance; "la nómina de diciembre"...
// The words of the request are widened with what they mean, in six languages and with the usual company names,
// and each document is scored by its name and by what its first pages say. One clear winner is used; when two or
// three are close, Bindex asks which one.
import { fold, terms, stem } from "./text.js";
import { books, currentBook, currentFile } from "../state.js";
import { pagesOf } from "./library.js";
import { parseDatesAt, MONTHS } from "../reports/patterns.js";

// what things are called (folded, no accents), separated by |; a phrase of several words counts as one
export const TOPICS = {
  electricity: "luz|electricidad|electrica|electrico|electricity|electric|power|energia|energy|kwh|potencia|iberdrola|endesa|naturgy|holaluz|repsol|totalenergies|edp|electric ireland|airtricity|bord gais|energia xxi|strom|stromrechnung|electricite|elettricita|luce|eletricidade|enel|edf|engie|octopus|british gas|mprn|cups|contador|electricity bill",
  gas: "gas|gas natural|natural gas|gaz|erdgas|butano|propano|gprn|bord gais",
  water: "agua|water|irish water|uisce eireann|canal de isabel|aguas de|eau|wasser|acqua|saneamiento|alcantarillado|abastecimiento|water charges",
  phone: "telefono|movil|internet|fibra|broadband|mobile|phone|vodafone|movistar|yoigo|masmovil|digi|eir|virgin media|telekom|meo|wifi|adsl",
  rent: "alquiler|arrendamiento|arrendador|arrendatario|inquilino|casero|piso|vivienda|renta mensual|rent|lease|tenancy|landlord|tenant|flat|apartment|loyer|bail|miete|mietvertrag|wohnung|vermieter|mieter|affitto|locazione|aluguel|arrendamento|renda|senhorio|renta",
  insurance: "seguro|poliza|aseguradora|asegurado|insurance|policy|insurer|premium|assurance|versicherung|assicurazione|polizza|apolice|mapfre|axa|allianz|zurich|generali|mutua|aviva|fbd|linea directa",
  car: "coche|auto|automovil|vehiculo|matricula|car|vehicle|motor|voiture|fahrzeug|kfz|macchina|carro|itv|nct|motor insurance",
  payslip: "nomina|salario|sueldo|liquido a percibir|payslip|salary|wage|net pay|fiche de paie|bulletin de salaire|gehaltsabrechnung|lohnabrechnung|gehalt|busta paga|stipendio|cedolino|recibo de vencimento",
  bank: "banco|extracto|cuenta bancaria|movimientos|bank statement|releve bancaire|kontoauszug|estratto conto|extrato bancario|bbva|santander|caixabank|sabadell|bankinter|ing|aib|bank of ireland|revolut|n26|ptsb",
  tax: "ibi|impuesto sobre bienes inmuebles|contribucion|council tax|property tax|local property tax|taxe fonciere|grundsteuer|imu|imi|impuestos|hacienda|irpf|declaracion de la renta|tax return|revenue|hmrc|irs|income tax|impots|impot|finanzamt|steuererklarung|tasse|agenzia delle entrate|financas",
  medical: "medico|medica|hospital|clinica|analisis|receta|diagnostico|paciente|doctor|medical|clinic|prescription|patient|hse|medecin|ordonnance|arzt|krankenhaus|rezept|ricetta|ospedale|consulta|exame",
  school: "colegio|escuela|instituto|universidad|matricula|school|university|college|grades|ecole|universite|schule|universitat|zeugnis|scuola|universita|escola|universidade",
  fine: "multa|sancion|infraccion|fine|penalty|parking ticket|amende|proces verbal|bussgeld|strafzettel|contravvenzione|sanzione|coima",
  loan: "hipoteca|prestamo|credito|cuota|mortgage|loan|credit|repayment|pret|hypothek|darlehen|kredit|mutuo|prestito|emprestimo",
  work: "contrato de trabajo|empleo|trabajador|employment|contract of employment|employer|employee|contrat de travail|arbeitsvertrag|contratto di lavoro|contrato de trabalho",
  travel: "billete|vuelo|reserva|hotel|viaje|tarjeta de embarque|flight|booking|boarding pass|ticket|trip|billet|vol|reservation|flug|buchung|volo|biglietto|prenotazione|voo|bilhete|ryanair|iberia|aer lingus|vueling",
  id: "dni|nie|pasaporte|identidad|passport|identity|card|id card|pps|carte d identite|reisepass|personalausweis|carta d identita|passaporto|cartao de cidadao",
};
const TOPIC_LIST = Object.entries(TOPICS).map(([id, s]) => {
  const all = s.split("|");
  return { id, words: all.filter(w => !w.includes(" ")), phrases: all.filter(w => w.includes(" ")) };
});
// the words that only say "a document" or "a bill" (they count a little)
const KIND_WORDS = /^(factura|facturas|recibo|recibos|invoice|invoices|bill|bills|facture|factures|rechnung|rechnungen|fattura|fatture|fatura|faturas|documento|documentos|document|documents|archivo|fichero|pdf|papel|papeles|contrato|contratos|contract|contracts|agreement|contrat|vertrag|contratto|carta|letter|lettre|brief|lettera)$/;
const FILL = /^(abre|abreme|abrir|muestra|muestrame|ensename|ensena|ver|veo|quiero|dame|busca|buscame|encuentra|encuentrame|pon|ponme|open|show|find|see|view|get|give|ouvre|montre|trouve|offne|oeffne|zeig|zeige|finde|apri|mostra|mostrami|trova|abre|mostra|mostre|encontra|me|mi|mis|my|the|la|el|los|las|le|les|der|die|das|il|lo|o|a|os|as|de|del|of|du|des|von|vom|di|do|da|dos|das|en|in|im|nel|no|na|un|una|une|ein|eine|um|uma|esta|este|this|that|ese|esa|that|por|favor|please|bitte|per|piacere|ahora|now|donde|where|esta|is|que|what|which|quiero|want|necesito|need)$/;

export function topicsOf(text) {
  const t = " " + fold(text).replace(/[^\p{L}\p{N}]+/gu, " ") + " ";
  const out = [];
  for (const tp of TOPIC_LIST) {
    let hit = tp.phrases.some(p => t.includes(" " + p + " "));
    if (!hit) for (const w of tp.words) if (!KIND_WORDS.test(w) && t.includes(" " + w + " ")) { hit = true; break; }
    if (hit) out.push(tp);
  }
  return out;
}
// "de diciembre", "de marzo de 2026", "la última", "the latest", "la más reciente"
function whenOf(text) {
  const t = fold(text);
  let m = /\b(?:de|del|of|for|from|du|de la|von|vom|im|di|del mese di|de|do)\s+([a-z]{3,10})(?:\s+(?:de\s+|del\s+)?(\d{4}))?\b/.exec(t);
  const mo = m && MONTHS[m[1]];
  if (mo) return { month: mo, year: m[2] ? +m[2] : null };
  if (/\b(ultim[oa]|mas reciente|latest|last|newest|most recent|dernier|derniere|plus recent|letzte[nrs]?|neueste[nrs]?|ultim[oa]|piu recente|mais recente)\b/.test(t)) return { latest: true };
  return null;
}
function dateOfDoc(pages) {
  const first = String(pages[0] || "").slice(0, 3000);
  const ds = parseDatesAt(first).map(x => x.date).filter(d => d.getFullYear() > 1990 && d.getFullYear() < 2100);
  return ds[0] || null;
}

// the documents that fit the request, best first: [{b, f, score, date}]
export async function findByMeaning(text, { within = null, limit = 400 } = {}) {
  const tps = topicsOf(text);
  const raw = terms(text).filter(w => w.length > 2 && !FILL.test(w));
  const kinds = raw.filter(w => KIND_WORDS.test(w));
  const words = raw.filter(w => !KIND_WORDS.test(w) && !/^\d+$/.test(w));
  const nums = (fold(text).match(/\b\d{3,}\b/g) || []);
  if (!tps.length && !words.length && !nums.length) return [];
  const when = whenOf(text);
  const here = within || (currentBook.value ? [currentBook.value, ...books.value.filter(b => b.id !== currentBook.value.id)] : books.value);
  const all = here.flatMap(b => b.files.map(f => ({ b, f })));
  const scored = [];
  let n = 0;
  for (const x of all) {
    if (n++ > limit) break;
    const name = fold(x.f.name).replace(/[^\p{L}\p{N}]+/gu, " ");
    const nameJoined = name.replace(/\s+/g, "");
    let s = 0;
    const why = [];
    for (const tp of tps) {
      let ns = 0;
      for (const w of [...tp.phrases, ...tp.words]) { if (w.length >= 4 && (name.includes(w) || nameJoined.includes(w.replace(/\s+/g, "")))) { ns = 3; break; } }
      s += ns; if (ns) why.push(tp.id);
    }
    for (const w of words) if (name.includes(w) || stem(name).includes(stem(w))) s += 2;
    for (const k of kinds) if (name.includes(k.slice(0, 5))) s += 0.5;
    for (const d of nums) if (new RegExp("(?:^|\\D)" + d + "(?:\\D|$)").test(name)) s += 3;
    // what its first pages say
    let pages = [];
    try { pages = await pagesOf(x.f); } catch (e) {}
    const body = " " + fold(pages.slice(0, 2).join(" ").slice(0, 8000)).replace(/[^\p{L}\p{N}]+/gu, " ") + " ";
    for (const tp of tps) {
      let c = 0;
      for (const w of [...tp.phrases, ...tp.words]) if (w.length >= 3 && body.includes(" " + w + " ")) { c++; if (c >= 4) break; }
      if (c) { s += Math.min(3, c * 0.9); if (!why.includes(tp.id)) why.push(tp.id); }
    }
    for (const w of words) if (w.length >= 4 && body.includes(" " + w)) s += 0.6;
    if (s <= 0) continue;
    const date = dateOfDoc(pages);
    if (when && when.month && date && date.getMonth() + 1 === when.month && (!when.year || date.getFullYear() === when.year)) s += 2;
    if (x.f.id === currentFile.value?.id) s += 0.3;
    if (currentBook.value && x.b.id === currentBook.value.id) s += 0.2;
    scored.push({ ...x, score: s, date, why });
  }
  scored.sort((a, b) => b.score - a.score);
  if (when && when.latest) {
    const top = scored.filter(y => y.score >= (scored[0]?.score || 0) - 1.5);
    top.sort((a, b) => (b.date || 0) - (a.date || 0));
    if (top[0]) top[0].score += 3, scored.sort((a, b) => b.score - a.score);
  }
  return scored;
}

// one document when it is clear; or the few to choose from
export async function bestByMeaning(text, opts) {
  const list = await findByMeaning(text, opts);
  if (!list.length) return { one: null, some: [] };
  const [a, b] = list;
  if (!b || a.score >= b.score + 1.5 || a.score >= b.score * 1.6) return { one: a, some: list.slice(0, 3) };
  // the same kind of thing several times (three electricity bills): the most recent, said with the others
  const close = list.filter(y => y.score >= a.score - 1.5).slice(0, 4);
  return { one: null, some: close };
}
