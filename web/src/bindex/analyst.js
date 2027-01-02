// Bindex the analyst: one question about many documents at once -
//   "¿qué factura tiene el total más alto?", "¿cuánto suman las fianzas?", "¿cuál es la fianza media?",
//   "¿cuántas facturas pasan de 50.000 €?", "¿qué contrato vence antes?", "¿hay alguna factura vencida?",
//   "¿qué tengo que pagar este mes?", "¿qué documentos mencionan a Harbour?", "¿cuántos contratos admiten mascotas?"
// (and the same in English, French, German, Italian and Portuguese).
// Like the "analyzer" of the big document tools, BindLens reads every document, takes out its facts ("Total: 1.200 €",
// "Vence el 3 de marzo", "No se admiten mascotas"), and then compares, adds up, counts and sorts them - exactly, each
// with its document and page. No AI is needed, and nothing leaves the computer. It says what it did, step by step.
import { fold, terms, stem } from "./text.js";
import { otherNames } from "./words.js";
import { placeOf, ensure, readRest, pagesOf, keyOf } from "./library.js";
import { parseDatesAt, MONTHS } from "../reports/patterns.js";
import { S, SN, sayLoc, sayLang } from "./say.js";
import { thinker } from "./think.js";
import { topicsOf } from "./finder.js";

// ---- the question
const B = (s) => new RegExp("(?:^|\\s)(?:" + s + ")(?=\\s|$)");
const MAX = B("mas alt[oa]s?|la mas alta|el mas alto|mayor(?:es)?|maxim[oa]s?|mas grandes?|mas car[oa]s?|highest|biggest|largest|greatest|most expensive|maximum|max|the most|plus eleve(?:e|s|es)?|plus grand(?:e|s|es)?|plus cher(?:e|s|es)?|maximale?|(?:le |la |les )?plus (?:eleve|grand|cher|haut)(?:e|s|es)?|hochste[nrs]?|groesste[nrs]?|grosste[nrs]?|teuerste[nrs]?|am hochsten|am meisten|piu alt[oaie]|maggiore|maggiori|piu grand[ei]|piu car[oaie]|massim[oaie]|mais alt[oa]s?|maior(?:es)?|mais car[oa]s?|maxim[oa]s?");
const MIN = B("mas baj[oa]s?|menor(?:es)?|minim[oa]s?|mas pequen[oa]s?|mas barat[oa]s?|lowest|smallest|least|cheapest|minimum|min|plus bas(?:se|ses)?|plus petit(?:e|s|es)?|moins cher(?:e|s|es)?|minimale?|(?:le |la |les )?(?:plus (?:bas|petit)|moins cher)(?:e|s|es)?|niedrigste[nrs]?|kleinste[nrs]?|billigste[nrs]?|am niedrigsten|am wenigsten|piu bass[oaie]|minore|minori|piu piccol[oaie]|piu economic[oaih]e?|minim[oaie]|mais baix[oa]s?|mais barat[oa]s?");
const SUM = B("he gastado|gastado|gaste|gastamos|he pagado|pague|hemos pagado|spent|have i spent|did i spend|have i paid|did i pay|ai je depense|depense|j ai paye|ausgegeben|habe ich bezahlt|bezahlt|ho speso|speso|ho pagato|gastei|paguei|tenho gasto|suma[ns]?|sumar|sumad[oa]s?|en total|total de tod[oa]s|cuanto (?:es|hace|hacen|son) en total|add up|added up|sum|total of all|in total|altogether|combined|somme|au total|en tout|additionne[rz]?|insgesamt|zusammen|summe|addiere|zusammengerechnet|in totale|somma|sommare|sommati|no total|soma|somar|ao todo|quanto somam|somam");
const AVG = B("media|promedio|promedia|de media|en promedio|average|mean|on average|moyenne|en moyenne|moyen(?:ne)?|durchschnitt\\w*|mittelwert|im schnitt|in media|medi[oa]|media de|em media|medio|médio");
const COUNT = B("cuant[oa]s|how many|combien|wie viele|wieviele|quant[ie]|quant[oa]s|quantas|quantos");
const FIRST = B("vence primero|vencen primero|caduca primero|termina primero|expira primero|vence antes|vencen antes|caduca antes|termina antes|expira antes|acaba antes|primer[oa]s? en (?:vencer|caducar|terminar|expirar)|(?:mas|el mas|la mas) proxim[oa] en vencer|proxim[oa] (?:vencimiento|en vencer)|expires? first|ends? first|soonest|next to expire|next to end|first to expire|expire(?:nt)? (?:en premier|le premier|le plus tot)|prochain(?:e)? (?:echeance|a expirer)|lauft zuerst ab|endet zuerst|als (?:erstes|erster|erste) (?:ab|faellig|fallig)|zuerst fallig|scade (?:prima|per prim[oa])|il prim[oa] a scadere|prima scadenza|vence primeiro|termina primeiro|(?:o|a) primeir[oa] a (?:vencer|terminar)");
const LAST = B("vence (?:mas tarde|el ultimo|la ultima|despues)|vencen (?:mas tarde|despues)|ultim[oa]s? en (?:vencer|caducar|terminar)|expires? last|ends? last|last to expire|latest to expire|expire(?:nt)? en dernier|le dernier a expirer|lauft zuletzt ab|endet zuletzt|als letztes|scade per ultim[oa]|l ultim[oa] a scadere|vence por ultimo|(?:o|a) ultim[oa] a (?:vencer|terminar)");
const OVERDUE = B("vencid[oa]s?|caducad[oa]s?|atrasad[oa]s?|sin pagar|impagad[oa]s?|pendientes? de pago|overdue|expired|past due|unpaid|en retard|echu(?:e|s|es)?|expire(?:e|s|es)|impaye(?:e|s|es)?|uberfallig\\w*|ueberfaellig\\w*|abgelaufen\\w*|unbezahlt\\w*|scadut[oaie]|in ritardo|non pagat[oaie]|expirad[oa]s?|em atraso|por pagar|nao pag[oa]s?");
const DUE = /(duracion|duration|duree|laufzeit|durata|duracao|cargo|direct debit|domiciliac|fecha limite|pay by|payer avant|zahlbar bis|abbuchung|addebito|debito|expir|valid until|valid to|renew|\bdue\b|deadline|\bends?\b|end date|caduc|venc|vencimiento|fecha limite|plazo|valid[oa] hasta|\bhasta el\b|termin|finaliz|echeance|prend fin|valable jusqu|fallig|faellig|lauft ab|laeuft ab|\bendet\b|ablauf|\bfrist|gultig bis|gueltig bis|scad|valido fino|prazo|renova|rinnov)/;
const PAY = /\b(pagar|pago|pagos|pague|paga|pay|payment|payments|payer|paiement|paiements|regler|zahlen|zahlung\w*|bezahlen|pagare|pagamento|pagamenti|pagar|pagamentos)\b/;
const MENTION = /(?:^|\s)(?:que|cuales|en que|en cuales|which|what|in which|quels?|quelles?|dans quels?|dans quelles?|welche[nrs]?|in welchen|quali|in quali|quais|em quais|em que)\s+(?:de (?:mis |los )?)?(?:documentos?|archivos?|ficheros?|facturas?|contratos?|cartas?|informes?|documents?|files?|invoices?|agreements?|contracts?|letters?|reports?|fichiers?|factures?|contrats?|lettres?|rapports?|dokumente?n?|dateien|rechnungen|vertrage?n?|vertraege?n?|briefe?n?|berichte?n?|documenti|fatture|contratti|lettere|relazioni|arquivos|faturas|cartas|relatorios)\b.*?\b(?:mencionan?|nombran?|hablan? de|habla de|aparecen?|salen?|contienen|contiene|dicen|citan|tienen la palabra|mention|mentions|name|names|talk about|talks about|refer to|refers to|contain|contains|include|includes|say|mentionnent|mentionne|parlent de|parle de|contiennent|contient|citent|erwahnen|erwaehnen|erwahnt|nennen|enthalten|enthalt|sprechen von|menzionano|menziona|parlano di|parla di|contengono|contiene|citano|mencionam|menciona|falam de|fala de|contem|citam)\b/;
// "¿ha subido la luz?", "is the electricity more expensive?", "est-ce que l'électricité a augmenté ?"
const TREND = /(?:^|\s)(?:ha subido|han subido|ha bajado|han bajado|sube|baja|subio|bajo|esta mas cara|esta mas barata|mas cara que|mas barata que|ha aumentado|ha disminuido|ha cambiado|gone up|went up|has gone up|increased|has increased|gone down|went down|decreased|more expensive|cheaper|has it changed|a augmente|augmente|a baisse|baisse|plus cher|moins cher|gestiegen|gesunken|teurer|billiger|ist .* gestiegen|e aumentat[oa]|e salit[oa]|e diminuit[oa]|e scess[oa]|piu car[oa]|meno car[oa]|subiu|desceu|aumentou|diminuiu|mais car[oa]|mais barat[oa])(?=\s)/;
// "¿qué tengo que pagar?", "todo lo que tengo que pagar y cuándo", "what do I have to pay?"
const UPCOMING = /(?:^|\s)(?:que tengo que|lo que tengo que|todo lo que|lista de|que me toca|que debo|what do i have to|what must i|everything i|list of|what is due|what s due|qu est ce que je dois|ce que je dois|tout ce que|was muss ich|alles was|cosa devo|tutto quello che|o que tenho de|o que tenho que|tudo o que|proximos pagos|proximos vencimientos|upcoming|next payments|prochains paiements|nachsten zahlungen|prossimi pagamenti|proximos pagamentos)(?=\s)/;
const COMPARE = /(?:^|\s)(?:compara|comparar|comparame|compare|comparez|comparer|vergleiche|vergleich|vergleichen|confronta|confrontare|compara|comparar|diferencia|difference|differenza|diferenca|unterschied)(?=\s)/;
const DECIDE = /(?:^|\s)(?:me conviene|conviene|deberia|debo|vale la pena|merece la pena|que hago con|should i|is it worth|do i need to|what should i do|est ce que je dois|dois je|vaut il la peine|faut il|sollte ich|lohnt es sich|muss ich|was soll ich|dovrei|vale la pena|conviene|cosa faccio|devo|vale a pena|compensa|o que faco)(?=\s)/;
const WHICH = /(?:^|\s)(?:que|cuales|cual|which|what|quels?|quelles?|welche[nrs]?|quali|quale|quais|qual|lista|list|liste|dime|muestrame|show|zeig|mostra|elenca|busca|find|trouve|finde|trova|encontra)(?=\s)/;
const ALL = /\b(todos mis libros|todos los libros|toda la biblioteca|en todos|all (?:my |the )?books|whole library|every book|tous (?:mes|les) livres|toute la bibliotheque|alle (?:meine |)bucher|alle (?:meine |)buecher|ganze bibliothek|tutti i (?:miei )?libri|tutta la biblioteca|todos os (?:meus )?livros|toda a biblioteca)\b/;
const NEG = /(?:^|\s)(?:no|not|n't|never|nunca|ningun\w*|sin|prohibid\w*|forbidden|not allowed|ne|pas|jamais|interdit\w*|nicht|kein\w*|nie|verboten|untersagt|non|mai|vietat\w*|nao|nunca|proibid\w*|nenhum\w*)(?=\s|$|[.,;:])/;
const FILLER = /(?:^|\s)(?:que|cual|cuales|quien|which|what|who|quel|quelle|quels|quelles|qui|welche|welcher|welches|welchen|wer|quale|quali|chi|qual|quais|quem|tiene|tienen|tengo|tenemos|hay|has|have|had|is|are|there|esta|estan|es|son|a|ha|hat|haben|habe|gibt|es|hanno|ha|ho|tem|tenho|temos|ha|existe|existen|cuanto|cuanta|cuantos|cuantas|how|much|many|combien|wie|viel|viele|quanto|quanta|quanti|quante|quantos|quantas|alguna|alguno|algun|any|some|un|une|eine|einen|ein|una|uno|um|uma|me|mi|mis|my|mes|mon|ma|meine|meinen|mein|miei|mie|mio|mia|meus|minhas|meu|minha|de|del|la|el|los|las|le|les|des|du|der|die|das|den|dem|il|lo|gli|i|o|os|as|do|da|dos|das|en|in|im|nel|nella|no|na|con|with|avec|mit|com|con|todos|todas|all|tous|toutes|alle|tutti|tutte|este|esta|estos|estas|this|these|ce|cette|ces|dieser|diese|dieses|questo|questa|questi|queste|libro|book|livre|buch|livro|documento|documentos|document|documents|dokument|dokumente|documenti|archivo|archivos|file|files|fichier|fichiers|datei|dateien|arquivo|arquivos|dime|dame|tell|show|me|give|montre|dis|zeig|sag|mostra|dimmi|diz|mostra|busca|buscame|encuentra|find|look|cherche|trouve|suche|finde|cerca|trova|procura|encontra|lista|list|liste|elenca|listar|valor|value|valeur|wert|valore|importe|amount|montant|betrag|importo|montante|precio|price|prix|preis|prezzo|preco|pasan|pasa|superan|supera|sobrepasan|over|above|exceed|exceeds|depassent|depasse|uber|ueber|superano|supera|superam|ultrapassam|mas|more|plus|mehr|piu|mais|menos|less|moins|weniger|meno|than|que|als|di|do|entre|between|zwischen|tra|fra|and|y|et|und|e|ou|or|o|oder|es|el|tiene|alto|alta|altos|altas|bajo|baja|grande|pequeno|high|low|big|small|haut|bas|hoch|niedrig|alto|basso|alto|baixo|ano|anos|year|annee|jahr|anno|mes|month|mois|monat|mese)(?=\s|$)/g;

const RANGEW = /(?:^|\s)(?:semana|semanas|week|weeks|semaine|semaines|woche|wochen|settimana|settimane|viene|vienen|que viene|proxim[oa]s?|siguientes?|next|coming|prochaine?s?|nachste[nrs]?|naechste[nrs]?|kommende[nrs]?|prossim[oaie]|que vem|vem|mes|meses|month|months|mois|monat|monate|monaten|mese|mesi|ano|anos|year|years|annee|annees|jahr|jahre|anno|anni|hoy|today|manana|tomorrow|demain|aujourd|hui|morgen|heute|domani|oggi|amanha|hoje|dias|days|jours|tage|tagen|giorni|durante|within|dans|nei|nos|entro|este|esta|this|ce|cette|diese|dieser|diesen|diesem|questo|questa|neste|nesta)(?=\s|$)/g;
const GENERIC_DOC = /^(dokument\w*|dateien?|documents?|documentos?|archivos?|ficheros?|files?|fichiers?|documenti|arquivos?|papers?|papeles)$/i;

// what kind of document is asked about: the same words find the documents by their names
const KINDS = [
  { id: "payslip", money: true, name: /(nomina|payslip|pay slip|fiche de paie|bulletin de (?:paie|salaire)|gehaltsabrechnung|lohnabrechnung|busta paga|buste paga|cedolin|recibo de vencimento)/, re: /\b(nominas?|payslips?|pay slips?|fiches? de paie|bulletins? de (?:paie|salaire)|gehaltsabrechnung(?:en)?|lohnabrechnung(?:en)?|buste paga|busta paga|cedolin[oi]|recibos? de vencimento)\b/ },
  { id: "invoice", money: true, name: /(factur|invoice|\bbills?\b|rechnung|fattur|fatura|ricevut|quittung|\breceipt|\bticket|recibo(?! de vencimento))/, re: /\b(facturas?|invoices?|bills?|factures?|rechnung(?:en)?|fattur[ae]|faturas?|recibos?|receipts?|tickets?|quittungen|ricevut[ae])\b/ },
  { id: "contract", name: /(contrat|contract|agreement|vertrag|vertraeg|contratt|lease|arrendamiento|alquiler|convenio|acuerdo)/, re: /\b(contratos?|contracts?|agreements?|acuerdos?|contrats?|vertrag|vertrage|vertraege|vertragen|contratt[oi]|alquileres|alquiler|leases?|arrendamientos?|convenios?)\b/ },
  { id: "budget", money: true, re: /\b(presupuestos?|budgets?|quotes?|quotations?|devis|angebote?n?|kostenvoranschlag|preventiv[oi]|orcamentos?)\b/ },
  { id: "policy", re: /\b(polizas?|policies|policy|seguros?|insurances?|assurances?|versicherung(?:en)?|polizz[ae]|apolices?)\b/ },
  { id: "letter", re: /\b(cartas?|letters?|lettres?|briefe?|lettere?|lettera)\b/ },
  { id: "report", re: /\b(informes?|reports?|rapports?|berichte?|relazion[ei]|relatorios?)\b/ },
];
const TOTAL_L = /\b(total|totales|importe|importe total|amount|amount due|grand total|gesamt\w*|betrag|totale|montant|somme|valor|a pagar|to pay|due)\b/;
const NOT_TOTAL = /\b(iva|vat|tax|tva|mwst|ust|impuesto|base imponible|subtotal|sub total|descuento|discount|remise|rabatt|sconto|desconto|netto|net)\b/;
const NOT_DUE = /\b(emision|emitid|expedicion|expedido|nacimiento|issued?|issue date|date of issue|birth|born|signed|firmad|inicio|start|started|desde|from|creado|created|printed|impreso|recibid|received|emis|ausgestellt|geboren|unterzeichnet|beginn|emesso|nascita|firmato|inizio|emitid|nascimento|assinad|inicio)\b/;

function num(s) {
  let t = String(s).replace(/[\u00a0\u202f ]/g, "");
  const d = /[.,](\d{1,2})$/.exec(t);
  const n = d ? parseFloat(t.slice(0, d.index).replace(/[.,]/g, "") + "." + d[1]) : parseFloat(t.replace(/[.,]/g, ""));
  return isFinite(n) ? n : null;
}
const NUM = /\d{1,3}(?:[.,\u00a0\u202f ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/;
const CUR = /(€|\beur\b|\beuros?\b|\busd\b|us\$|\$|£|\bgbp\b|\bchf\b)/i;
function moneyOf(value, label) {
  const has = CUR.test(value);
  if (!has && !(TOTAL_L.test(fold(label)) && /\d[.,]\d{2}\b/.test(value))) return null;
  const m = String(value).match(NUM);
  if (!m) return null;
  const v = num(m[0]);
  if (v == null) return null;
  const cur = /£|gbp/i.test(value) ? "GBP" : /\$|usd/i.test(value) ? "USD" : /chf/i.test(value) ? "CHF" : "EUR";
  return { v, cur };
}

// "más de 50.000 €", "over 20,000", "zwischen 10.000 und 20.000", "tra 100 e 200"
function condOf(t) {
  const N = String.raw`(\d{1,3}(?:[.,\s]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(mil|k)?`;
  const val = (a, k) => { const v = num(a); return v == null ? null : k ? v * 1000 : v; };
  let m = new RegExp(String.raw`\b(?:entre|between|zwischen|tra|fra)\s+${N}\s*(?:€|eur|euros?)?\s+(?:y|and|et|und|e)\s+${N}`).exec(t);
  if (m) return { op: "between", a: val(m[1], m[2]), b: val(m[3], m[4]) };
  const OPS = [
    ["gte", String.raw`al menos|como minimo|minimo|at least|no less than|au moins|minimum|mindestens|wenigstens|almeno|come minimo|pelo menos|no minimo`],
    ["lte", String.raw`como maximo|como mucho|hasta|at most|up to|no more than|au plus|au maximum|jusqu a|hochstens|hoechstens|maximal|bis zu|al massimo|fino a|no maximo|ate`],
    ["gt", String.raw`mas de|por encima de|superan|supera|superen|sobrepasan|pasan de|pasa de|mayores de|mayor de|mayores que|mayor que|over|above|more than|greater than|bigger than|exceed|exceeds|exceeding|plus de|au dessus de|au-dessus de|depassent|depasse|superieurs? a|superieures? a|uber|ueber|mehr als|grosser als|groesser als|hoher als|hoeher als|oltre|piu di|sopra|superano|superiori a|superiore a|mais de|acima de|superam|superiores a|superior a|ultrapassam|passam de|passa de|excedem|excede`],
    ["lt", String.raw`menos de|por debajo de|menores de|menor de|menores que|menor que|no llegan a|under|below|less than|lower than|smaller than|moins de|en dessous de|au dessous de|inferieurs? a|inferieures? a|unter|weniger als|kleiner als|niedriger als|meno di|sotto|inferiori a|inferiore a|abaixo de|inferiores a|inferior a`],
  ];
  for (const [op, w] of OPS) {
    m = new RegExp(String.raw`\b(?:${w})\s+(?:de\s+|a\s+)?(?:€|eur\s+|\$|£)?\s*${N}`).exec(t);
    if (m) { const a = val(m[1], m[2]); if (a != null) return { op, a, text: m[0] }; }
  }
  return null;
}
const test = (c, v) => c.op === "gt" ? v > c.a : c.op === "gte" ? v >= c.a : c.op === "lt" ? v < c.a : c.op === "lte" ? v <= c.a : c.op === "between" ? v >= Math.min(c.a, c.b) && v <= Math.max(c.a, c.b) : true;

// "este mes", "la semana que viene", "next 30 days", "im März", "a marzo"...
function rangeOf(t, now = new Date()) {
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const add = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const end = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);
  const monday = (d) => add(d, -((d.getDay() + 6) % 7));
  let m;
  if ((m = /\b(?:en los|los|durante los|in the|the|within the|within|dans les|in den|nei|nos|entro i|nos proximos)?\s*(?:proximos|siguientes|next|coming|prochains|nachsten|naechsten|kommenden|prossimi|proximos)\s+(\d{1,3})\s+(?:dias|days|jours|tage|tagen|giorni|dias)\b/.exec(t))) return { from: d0, to: end(add(d0, +m[1])), say: ["in the next {0} days", +m[1]] };
  if ((m = /\b(?:dans les|in den|nei|nos)\s+(\d{1,3})\s+(?:prochains jours|nachsten tagen|naechsten tagen|prossimi giorni|proximos dias)\b/.exec(t))) return { from: d0, to: end(add(d0, +m[1])), say: ["in the next {0} days", +m[1]] };
  if (/\b(hoy|today|aujourd ?hui|heute|oggi|hoje)\b/.test(t)) return { from: d0, to: end(d0), say: ["today"] };
  if (/\b(manana|tomorrow|demain|morgen|domani|amanha)\b/.test(t) && !/\bpasado manana\b/.test(t)) return { from: add(d0, 1), to: end(add(d0, 1)), say: ["tomorrow"] };
  if (/\b(la semana que viene|la proxima semana|la semana proxima|next week|la semaine prochaine|nachste woche|naechste woche|kommende woche|la prossima settimana|la settimana prossima|a proxima semana|na proxima semana|semana que vem)\b/.test(t)) { const a = add(monday(d0), 7); return { from: a, to: end(add(a, 6)), say: ["next week"] }; }
  if (/\b(esta semana|this week|cette semaine|diese woche|dieser woche|questa settimana|esta semana|nesta semana)\b/.test(t)) { const a = monday(d0); return { from: d0, to: end(add(a, 6)), say: ["this week"] }; }
  if (/\b(el mes que viene|el proximo mes|el mes proximo|next month|le mois prochain|nachsten monat|naechsten monat|nachster monat|kommenden monat|il mese prossimo|il prossimo mese|o proximo mes|no proximo mes|mes que vem)\b/.test(t)) return { from: new Date(d0.getFullYear(), d0.getMonth() + 1, 1), to: end(new Date(d0.getFullYear(), d0.getMonth() + 2, 0)), say: ["next month"] };
  if (/\b(este mes|this month|ce mois(?: ci)?|diesen monat|dieser monat|diesem monat|questo mese|este mes|neste mes)\b/.test(t)) return { from: new Date(d0.getFullYear(), d0.getMonth(), 1), to: end(new Date(d0.getFullYear(), d0.getMonth() + 1, 0)), say: ["this month"] };
  if (/\b(este ano|this year|cette annee|dieses jahr|diesem jahr|quest anno|questo anno|este ano|neste ano)\b/.test(t)) return { from: new Date(d0.getFullYear(), 0, 1), to: end(new Date(d0.getFullYear(), 11, 31)), say: ["this year"] };
  if (/\b(el ano que viene|el proximo ano|next year|l annee prochaine|nachstes jahr|naechstes jahr|l anno prossimo|il prossimo anno|o proximo ano|ano que vem)\b/.test(t)) return { from: new Date(d0.getFullYear() + 1, 0, 1), to: end(new Date(d0.getFullYear() + 1, 11, 31)), say: ["next year"] };
  // a month by its name, with its year or the next one to come: "en marzo", "in March 2027", "im Juni"
  if ((m = /\b(?:en|in|im|a|em|de|del mes de|au mois de|nel mese di|no mes de|for|during|durante|pendant)\s+([a-z]{3,10})(?:\s+(?:de\s+|del\s+)?(\d{4}))?\b/.exec(t))) {
    const mo = MONTHS[m[1]];
    if (mo) {
      let y = m[2] ? +m[2] : d0.getFullYear();
      if (!m[2] && new Date(y, mo, 0) < d0) y++;
      return { from: new Date(y, mo - 1, 1), to: end(new Date(y, mo, 0)), say: ["in {0}", new Date(y, mo - 1, 1).toLocaleDateString(sayLoc(), { month: "long", year: "numeric" })] };
    }
  }
  return null;
}

// the question, as Bindex the analyst understands it (null: it is not a question of this kind)
export function analysisOf(text, now = new Date()) {
  const raw = String(text || "");
  const t = " " + fold(raw).replace(/[¿?¡!.,;:()«»"“”„]/g, " ").replace(/['’]/g, " ").replace(/\s+/g, " ").trim() + " ";
  const range = rangeOf(t, now), cond = condOf(t);
  const kind = KINDS.find(k => k.re.test(t)) || null;
  let op = null;
  const nums = [...new Set((t.match(/\b\d{3,}\b/g) || []))];
  const tps0 = topicsOf(raw);
  if (TREND.test(t) && (tps0.length || kind)) return { op: "trend", kind, field: [], text: raw, nums, topics: tps0.map(x => x.id), range: null, cond: null, all: ALL.test(t) };
  if (!rangeOf(t, now) && !OVERDUE.test(t) && UPCOMING.test(t) && (PAY.test(t) || DUE.test(t))) return { op: "upcoming", kind, field: [], text: raw, nums, topics: tps0.map(x => x.id), range: null, cond: null, all: ALL.test(t) };
  if (COMPARE.test(t) && nums.length >= 2) op = "compare";
  else if (DECIDE.test(t) && (nums.length === 1 || /[«"“]/.test(raw))) op = "facts";
  else if (MENTION.test(t)) op = "mention";
  else if (FIRST.test(t)) op = "first";
  else if (LAST.test(t)) op = "last";
  else if (OVERDUE.test(t) && (COUNT.test(t) || /(?:^|\s)(hay|tengo|tienes|alguna|alguno|algun|any|are there|do i have|is there|y a t il|ai je|gibt es|habe ich|ci sono|ho|ha|tenho|existe|existem|quais|which|what|que|cuales|quels?|welche|quali)\s/.test(t) || /^\s*(lista|list|dime|muestrame|show|liste|zeig|elenca|mostra)/.test(t))) op = "overdue";
  else if (range && (DUE.test(t) || PAY.test(t))) op = "range";
  else if (AVG.test(t)) op = "avg";
  else if (SUM.test(t) || (/\b(cuanto|how much|combien|wie viel|wieviel|quanto)\b/.test(t) && /\b(total|totales|en total|suman?)\b/.test(t) && !!kind)) op = "sum";
  else if (MAX.test(t)) op = "max";
  else if (MIN.test(t)) op = "min";
  else if (cond && (COUNT.test(t) || (kind && WHICH.test(t)))) op = "countIf";
  else if (COUNT.test(t) && kind) op = "yesno";
  if (!op) return null;
  // the words of what is looked at: "total", "fianza", "deposit", "mascotas"... (what is left of the question)
  let rest = t;
  for (const re of [MAX, MIN, SUM, AVG, COUNT, FIRST, LAST, OVERDUE, ALL]) rest = rest.replace(new RegExp(re.source, "g"), " ");
  if (kind) rest = rest.replace(new RegExp(kind.re.source, "g"), " ");
  if (cond && cond.text) rest = rest.replace(cond.text, " ");
  rest = rest.replace(/\d[\d.,\s]*(?:€|eur|euros?|k|mil)?/g, " ").replace(FILLER, " ").replace(FILLER, " ").replace(RANGEW, " ").replace(RANGEW, " ");
  // Portuguese plurals in -ais: "totais" is "total"
  const field = terms(rest).map(w => /ai$/.test(w) ? w.slice(0, -2) + "al" : w).filter(w => w.length > 2 && !/^(vence|venc|caduc|expir|due|pagar|pay|fallig)/.test(w));
  const topicWords = new Set(topicsOf(raw).flatMap(tp => [...tp.words, ...tp.phrases].flatMap(w => terms(w))));
  for (let i = field.length - 1; i >= 0; i--) if (topicWords.has(field[i])) field.splice(i, 1);
  const q = { op, kind, range, cond, field, all: ALL.test(t), text: raw, nums, topics: topicsOf(raw).map(x => x.id) };
  if (op === "compare" && !field.length) return null;
  if (op === "mention") {
    const quoted = /[«"“„]([^»"”“]{2,60})[»"”“]/.exec(raw);
    const after = /\b(?:mencionan?|nombran?|hablan? de|habla de|aparecen?|salen?|contienen|contiene|dicen|citan|mention|mentions|name|names|talk about|talks about|refer to|refers to|contain|contains|include|includes|say|mentionnent|mentionne|parlent de|parle de|contiennent|contient|citent|erw[aä]hnen|erwaehnen|erw[aä]hnt|nennen|enthalten|enth[aä]lt|sprechen von|menzionano|menziona|parlano di|parla di|contengono|contiene|citano|mencionam|menciona|falam de|fala de|cont[eé]m|citam)\s+(?:a\s+|al\s+|la palabra\s+|el nombre\s+|the word\s+|the name\s+|le mot\s+|das wort\s+|la parola\s+|a palavra\s+|de\s+)?(.{2,60}?)\s*[?.!]*$/i.exec(raw);
    q.topic = (quoted ? quoted[1] : after ? after[1] : "").replace(/^(?:el|la|los|las|the|le|la|les|der|die|das|il|lo|la|o|a)\s+/i, "").trim();
    // the verb at the end ("in welchen Dokumenten wird Harbour erwähnt?"): the names in the question
    if (!q.topic) q.topic = [...raw.matchAll(/(?<![\p{L}\d])(\p{Lu}[\p{L}\d&.-]{2,})/gu)].map(m => m[1]).filter((w, i) => i > 0 && !GENERIC_DOC.test(w) && !KINDS.some(k => k.re.test(" " + fold(w) + " "))).join(" ");
    return q.topic ? q : null;
  }
  if (["max", "min", "sum", "avg", "countIf"].includes(op) && !field.length && !(kind && kind.money) && !(cond && /€|eur|\$|£/.test(t)) && !q.topics.length) return null;
  if (op === "yesno" && !field.length) return null;
  if (op === "yesno") {
    const names = [...raw.matchAll(/(?<![\p{L}\d])(\p{Lu}[\p{L}\d&.-]{2,})/gu)].map(m => m[1]).filter((w, i) => i > 0 || !/^[¿¡]?\p{Lu}/u.test(raw.trim()) || raw.trim().indexOf(w) > 1).filter(w => !KINDS.some(k => k.re.test(" " + fold(w) + " ")));
    if (names.length) return { ...q, op: "mention", topic: names.join(" ") };
  }
  // "¿cuál es el documento más grande?", "el libro con más documentos": that is about the files, not what they say
  if (["max", "min"].includes(op) && !field.length && !kind) return null;
  return q;
}

// ---- the facts of one document (kept while the document does not change)
const cache = new Map();
// a document changed (its scan read, its text edited): its facts are taken out again
import("../docs.js").then(({ onDocChange }) => onDocChange((fileId, what) => { if (what === "marks") return; for (const k of cache.keys()) if (k.startsWith(fileId + ":")) cache.delete(k); })).catch(() => {});
async function factsOf(f) {
  const k = keyOf(f);
  if (cache.has(k)) return cache.get(k);
  const pages = await pagesOf(f).catch(() => []);
  const out = [];
  pages.forEach((text, p) => {
    for (const piece of String(text || "").split(/\r?\n|\s[·|•]\s|\t/)) {
      const parts = piece.length > 180 ? piece.split(/(?<=[.!?])\s+(?=\p{Lu})/u) : [piece];
      for (const part of parts) {
        const line = part.replace(/\s+/g, " ").trim();
        if (line.length < 3 || line.length > 400) continue;
        const m = /^([^:]{2,50}?)\s*:\s*(\S.*)$/.exec(line);
        const label = m ? m[1].trim() : "", value = m ? m[2].trim() : line;
        out.push({ label, value, line, p, fl: fold(label), fline: fold(line), money: moneyOf(value, label), dates: parseDatesAt(value).map(x => x.date) });
      }
    }
  });
  out.read = pages.some(x => x && x.trim());
  cache.set(k, out);
  if (cache.size > 30000) cache.clear();
  return out;
}
async function pool(items, n, fn, signal) {
  let i = 0;
  const run = async () => { while (i < items.length && !signal?.aborted) { const x = items[i++]; try { await fn(x); } catch (e) {} } };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, run));
}

// how well a fact's label (or line) fits the words of the question ("fianza" also finds "Deposit", "Kaution"...)
function fitOf(fieldSet, fact) {
  if (!fieldSet.size) return 0;
  const lw = terms(fact.label || ""), aw = terms(fact.line);
  let s = 0;
  for (const w of lw) if (fieldSet.has(w)) s += 2;
  for (const w of aw) if (fieldSet.has(w)) s += 1;
  // the same word with another ending (Italian "totali" / "Totale", German "Beträge" / "Betrag")
  if (!s) for (const w of lw) if (w.length >= 5) for (const f of fieldSet) if (f.length >= 5 && f.slice(0, 5) === w.slice(0, 5)) { s += 1; break; }
  return s;
}
function fieldSetOf(field) {
  const set = new Set(field);
  for (const w of field) for (const x of otherNames(w)) set.add(stem(fold(x)));
  return set;
}

// ---- the answer
const shortName = (s) => String(s || "").replace(/\.[^.]{1,5}$/, "");
const money = (x) => { try { return x.v.toLocaleString(sayLoc(), { style: "currency", currency: x.cur || "EUR" }); } catch (e) { return x.v.toLocaleString(sayLoc()) + " €"; } };
const day = (d) => d.toLocaleDateString(sayLoc(), { day: "numeric", month: "long", year: "numeric" });
function when(d, now) {
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()), b = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const n = Math.round((b - a) / 86400000);
  const low = (x) => /^(de)$/.test(sayLang()) ? x : x.replace(/^\p{Lu}/u, c => c.toLowerCase());
  if (n === 0) return low(S("today"));
  if (n === 1) return low(S("tomorrow"));
  if (n === -1) return low(S("yesterday"));
  return low(n > 0 ? SN(n, "in {0} day", "in {0} days", n) : SN(-n, "{0} day ago", "{0} days ago", -n));
}
const condText = (c, fmt) => c.op === "gt" ? S("above {0}", fmt(c.a)) : c.op === "gte" ? S("of {0} or more", fmt(c.a)) : c.op === "lt" ? S("below {0}", fmt(c.a)) : c.op === "lte" ? S("of {0} or less", fmt(c.a)) : S("between {0} and {1}", fmt(Math.min(c.a, c.b)), fmt(Math.max(c.a, c.b)));

export async function analyze(q, { up, signal, now = new Date() }) {
  const th = thinker(up);
  // where: the open book (or all of them when asked); the documents of the kind asked for, found by their names
  let place = placeOf("auto");
  if (place.kind === "doc") place = placeOf("book");
  if (q.all) place = placeOf("all");
  let files = place.list.flatMap(b => b.files.map(f => ({ b, f })));
  if (q.kind && !q.topics?.length) {
    const kre = q.kind.name || q.kind.re;
    // the word itself first ("recibo" in a book of "Recibo de vencimento"), then any name of that kind
    const said = (q.kind.re.exec(" " + fold(q.text) + " ") || [])[0];
    const root = said ? stem(said.trim().split(/\s+/)[0]) : "";
    let mine = root.length >= 4 ? files.filter(x => fold(x.f.name).includes(root)) : [];
    if (!mine.length) mine = files.filter(x => kre.test(fold(x.f.name)));
    // names that do not say it ("ElectricIrelandGas.pdf" is a bill): what the first page says counts too
    if (files.length <= 400) {
      const more = [];
      for (const x of files) { if (mine.includes(x)) continue; const fs = await factsOf(x.f); const head = " " + fs.filter(y => y.p === 0).slice(0, 40).map(y => y.fline).join(" ") + " "; if (q.kind.re.test(head) || (q.kind.money && /\b(amount due|total a pagar|importe total|bill date|invoice date|fecha de factura|montant a payer|rechnungsbetrag|totale da pagare|valor a pagar)\b/.test(head))) more.push(x); }
      mine = [...mine, ...more];
    }
    if (mine.length) files = mine;
    else {
      const every = placeOf("all"), there = every.list.flatMap(b => b.files.map(f => ({ b, f }))).filter(x => kre.test(fold(x.f.name)));
      if (there.length) { files = there; place = every; }
    }
  }
  // "¿cuánto he gastado en luz?": the documents about that (by their names and pages)
  const tps = topicsOf(q.text);
  if (tps.length) {
    const { findByMeaning } = await import("./finder.js");
    const fit = await findByMeaning(q.text, { within: place.list });
    const ok = new Set(fit.filter(y => y.why.some(w => tps.some(tp => tp.id === w))).map(y => y.f.id));
    if (ok.size) files = files.filter(x => ok.has(x.f.id));
  }
  if (!files.length) return false;
  const label = place.kind === "all" ? S("all your books") : "«" + place.list[0].name + "»";
  const s1 = th.add(SN(files.length, "Reading {0} document of {1}", "Reading {0} documents of {1}", files.length, label));
  up({ busy: S("Reading the documents...") });
  const r = await ensure(place.list, { cachedOnly: true });
  const want = new Set(files.map(x => x.f.id));
  const unread = r.unread.filter(x => want.has(x.f ? x.f.id : x.id));
  if (unread.length) await readRest(unread, { signal, progress: (n, of, name) => up({ busy: S("Reading {0} of {1}: {2}", n, of, name) }) });
  if (signal?.aborted) return true;
  const docs = [];
  up({ busy: S("Reading the documents...") });
  await pool(files, 8, async (x) => { const facts = await factsOf(x.f); if (facts.read) docs.push({ ...x, facts }); }, signal);
  const order = new Map(files.map((x, i) => [x.f.id, i]));
  docs.sort((a, b) => order.get(a.f.id) - order.get(b.f.id));
  th.done(s1, SN(docs.length, "Read {0} document of {1}", "Read {0} documents of {1}", docs.length, label));
  if (!docs.length) { th.close(); up({ busy: "" }); return false; }
  const fieldSet = fieldSetOf(q.field);
  const hits = [];
  const cite = (x, fact) => { hits.push({ f: x.f.id, b: x.b.id, fn: x.f.name, bn: x.b.name, p: fact.p, t: fact.line }); return hits.length; };
  const go = (x, fact) => ({ b: x.b.id, f: x.f.id, p: fact.p });
  const out = { kind: "answer", extract: [], hits, terms: [...fieldSet], cards: [], found: [] };
  const table = (title, columns, rows) => out.cards.push({ kind: "table", title, columns, rows: rows.slice(0, 50), more: Math.max(0, rows.length - 50) });
  let text = "";

  if (q.op === "trend") {
    // the last two of them, by their dates: how much each one is, and how much it changed
    const dated = [];
    for (const x of docs) { const due = await amountToPay(x.f); const d0 = x.facts.find(y => y.p === 0 && y.dates.length && !DUE.test(y.fline)) || x.facts.find(y => y.dates.length); if (due && d0) dated.push({ x, due, d: d0.dates[0], fact: x.facts.find(y => y.line === due.line) || d0 }); }
    if (dated.length < 2) { th.close(); up({ busy: "", steps: null }); return false; }
    dated.sort((a, b) => b.d - a.d);
    const [now1, before1] = dated;
    th.note(S("Put them in order by their dates"));
    const fmt = (y) => money({ v: y.due.v, cur: y.due.cur });
    const diff = now1.due.v - before1.due.v, pct = before1.due.v ? Math.abs(diff) / before1.due.v * 100 : 0;
    const pctS = pct.toLocaleString(sayLoc(), { maximumFractionDigits: 1 });
    text = (Math.abs(diff) < 0.005 ? S("It is the same: «{0}» is {1}, like «{2}».", shortName(now1.x.f.name), fmt(now1), shortName(before1.x.f.name))
      : diff > 0 ? S("Yes, it went up {0} ({1}%): «{2}» is {3}, and the one before, «{4}», was {5}.", money({ v: diff, cur: now1.due.cur }), pctS, shortName(now1.x.f.name), fmt(now1), shortName(before1.x.f.name), fmt(before1))
      : S("No, it went down {0} ({1}%): «{2}» is {3}, and the one before, «{4}», was {5}.", money({ v: -diff, cur: now1.due.cur }), pctS, shortName(now1.x.f.name), fmt(now1), shortName(before1.x.f.name), fmt(before1))) + ` [${cite(now1.x, now1.fact)}] [${cite(before1.x, before1.fact)}]`;
    table(S("From the newest"), [S("Document"), S("Date"), S("Amount"), S("Page")], dated.map(y => ({ cells: [shortName(y.x.f.name), day(y.d), fmt(y), String(y.due.p + 1)], go: { b: y.x.b.id, f: y.x.f.id, p: y.due.p } })));
  } else if (q.op === "upcoming") {
    // what is still to pay, the soonest first, with how much
    const rows = [];
    for (const x of docs) {
      const due = await amountToPay(x.f);
      const dd = x.facts.filter(y => y.dates.length && (DUE.test(y.fl) || (!y.label && DUE.test(y.fline))) && !NOT_DUE.test(y.fl || y.fline)).flatMap(y => y.dates.map(d => ({ d, fact: y }))).filter(z => z.d >= new Date(now.getFullYear(), now.getMonth(), now.getDate())).sort((a, b) => a.d - b.d)[0];
      if (dd) rows.push({ x, d: dd.d, fact: dd.fact, due });
    }
    rows.sort((a, b) => a.d - b.d);
    th.note(S("Sorted the dates"));
    if (!rows.length) text = S("Nothing is still to pay in these documents: every date has passed.");
    else {
      const withMoney = rows.filter(y => y.due);
      text = SN(rows.length, "{0} thing is still to come", "{0} things are still to come", rows.length) + (withMoney.length ? ": " + S("{0} in all.", money({ v: withMoney.reduce((s2, y) => s2 + y.due.v, 0), cur: withMoney[0].due.cur })) : ".") + " " + rows.slice(0, 3).map(y => `«${shortName(y.x.f.name)}» (${day(y.d)}${y.due ? ", " + y.due.raw : ""}) [${cite(y.x, y.fact)}]`).join(", ") + (rows.length > 3 ? "…" : ".");
      out.found = rows.map(y => ({ b: y.x.b, f: y.x.f, d: y.d, p: y.fact.p }));
      table(S("Still to come, the soonest first"), [S("Document"), S("Date"), S("When"), S("Amount"), S("Page")], rows.map(y => ({ cells: [shortName(y.x.f.name), day(y.d), when(y.d, now), y.due ? y.due.raw : "", String(y.fact.p + 1)], go: go(y.x, y.fact) })));
    }
  } else if (q.op === "compare" || q.op === "facts") {
    // the documents named by their numbers ("la factura 1050 y la 1051", "el contrato 1601")
    const named = q.nums.map(n => docs.find(x => new RegExp("(?:^|\\D)" + n + "(?:\\D|$)").test(x.f.name))).filter(Boolean);
    const quoted = [...q.text.matchAll(/[«"“]([^»"”]{2,80})[»"”]/g)].map(m => fold(m[1]));
    for (const w of quoted) { const x = docs.find(y => fold(y.f.name).includes(w)); if (x && !named.includes(x)) named.push(x); }
    if (q.op === "compare" ? named.length < 2 : !named.length) { th.close(); up({ busy: "", steps: null }); return false; }
    if (q.op === "facts") {
      const x = named[0];
      th.note(S("Read «{0}»", shortName(x.f.name)));
      const facts = x.facts.filter(f => f.label && (f.money || f.dates.length || f.value.length <= 80));
      const lines = x.facts.filter(f => !f.label && (f.dates.length || NEG.test(" " + f.fline + " ")) && f.line.length <= 160);
      th.note(S("Took out its dates, amounts and conditions"));
      text = S("I cannot decide it for you, but this is what «{0}» says:", shortName(x.f.name));
      const dues = x.facts.filter(f => f.dates.length && (DUE.test(f.fl) || (!f.label && DUE.test(f.fline))));
      if (dues.length) text += " " + dues.slice(0, 2).map(f => `${f.label || f.line.replace(/\s*\d.*$/, "")}: ${day(f.dates[0])} (${when(f.dates[0], now)}) [${cite(x, f)}]`).join("; ") + ".";
      const rows = [...facts, ...lines].slice(0, 30).map(f => ({ cells: [f.label || "·", f.label ? f.value : f.line, String(f.p + 1)], go: go(x, f) }));
      if (rows.length) table(S("What it says"), [S("What"), S("It says"), S("Page")], rows);
      th.close();
      up({ ...out, text, busy: "" });
      return true;
    }
    const s2 = th.add(S("Looking for «{0}» in each one", q.field.join(" ")));
    const vals = [];
    for (const x of named.slice(0, 6)) {
      let best = null, bs = 0;
      for (const fact of x.facts) { if (!fact.money) continue; const sc = fitOf(fieldSet, fact); if (sc > bs) { best = fact; bs = sc; } }
      if (best) vals.push({ x, fact: best, v: best.money.v, cur: best.money.cur });
    }
    if (vals.length < 2) { th.fail(s2); th.close(); up({ busy: "", steps: null }); return false; }
    th.done(s2);
    const fmt = (v) => money({ v, cur: vals[0].cur }), what = vals[0].fact.label || q.field.join(" ");
    text = vals.map(y => `«${shortName(y.x.f.name)}»: ${fmt(y.v)} [${cite(y.x, y.fact)}]`).join("; ") + ".";
    const [a, b] = vals.toSorted((p, r) => r.v - p.v);
    th.note(S("Worked out the difference"));
    text += " " + (a.v === b.v ? S("They are the same.") : S("The difference is {0}: «{1}» is {2}% higher.", fmt(a.v - b.v), shortName(a.x.f.name), (b.v ? ((a.v - b.v) / b.v * 100) : 0).toLocaleString(sayLoc(), { maximumFractionDigits: 1 })));
    table(what, [S("Document"), what, S("Page")], vals.map(y => ({ cells: [shortName(y.x.f.name), fmt(y.v), String(y.fact.p + 1)], go: go(y.x, y.fact) })));
  } else if (["max", "min", "sum", "avg", "countIf"].includes(q.op)) {
    // the value of each document: the fact whose label fits the words of the question (or its total)
    const s2 = th.add(S("Looking for the value in each document"));
    const vals = [];
    let several = 0, labelSeen = "";
    for (const x of docs) {
      let best = null, bs = 0, n = 0;
      if (!fieldSet.size) { const due = await amountToPay(x.f); if (due) { const fact = x.facts.find(y => y.line === due.line) || { p: due.p, line: due.line, label: due.label }; vals.push({ x, fact: { ...fact, label: fact.label || due.label }, v: due.v, cur: due.cur }); if (!labelSeen) labelSeen = S("the amount to pay"); continue; } }
      for (const fact of x.facts) {
        if (!fact.money) continue;
        let s = fitOf(fieldSet, fact);
        if (!fieldSet.size) s = TOTAL_L.test(fact.fl || fact.fline) && !NOT_TOTAL.test(fact.fl || fact.fline) ? 2 : 0;
        else if (NOT_TOTAL.test(fact.fl) && !q.field.some(w => NOT_TOTAL.test(w))) s -= 1;
        if (s <= 0) continue;
        if (s > bs) { best = fact; bs = s; n = 1; } else if (s === bs) n++;
      }
      if (best) { vals.push({ x, fact: best, v: best.money.v, cur: best.money.cur }); if (n > 1) several++; if (!labelSeen) labelSeen = best.label || q.field.join(" "); }
    }
    if (!vals.length) { th.fail(s2, S("I did not find that value in these documents")); th.close(); up({ busy: "" }); return false; }
    const what = labelSeen || q.field.join(" ");
    th.done(s2, S("Found «{0}» in {1} of {2} documents", what, vals.length, docs.length));
    const cur = vals[0].cur, fmt = (v) => money({ v, cur });
    const sorted = vals.toSorted((a, b) => b.v - a.v);
    const rowOf = (y) => ({ cells: [shortName(y.x.f.name), fmt(y.v), String(y.fact.p + 1)], go: go(y.x, y.fact) });
    const sum = vals.reduce((s, y) => s + y.v, 0);
    if (q.op === "max" || q.op === "min") {
      th.note(q.op === "max" ? S("Compared them to find the highest") : S("Compared them to find the lowest"));
      const list = q.op === "max" ? sorted : sorted.toReversed();
      const top = list[0];
      text = (q.op === "max" ? S("«{0}» has the highest «{1}»: {2}", shortName(top.x.f.name), what, fmt(top.v)) : S("«{0}» has the lowest «{1}»: {2}", shortName(top.x.f.name), what, fmt(top.v))) + ` [${cite(top.x, top.fact)}].`;
      const ties = list.filter(y => y !== top && y.v === top.v);
      if (ties.length) text += " " + SN(ties.length, "{0} other has the same: {1}.", "{0} others have the same: {1}.", ties.length, ties.slice(0, 5).map(y => "«" + shortName(y.x.f.name) + "»").join(", "));
      const next = list.filter(y => y.v !== top.v).slice(0, 2);
      if (next.length) text += " " + S("Next: {0}.", next.map(y => `«${shortName(y.x.f.name)}» (${fmt(y.v)}) [${cite(y.x, y.fact)}]`).join(", "));
      table(q.op === "max" ? S("From highest to lowest") : S("From lowest to highest"), [S("Document"), what, S("Page")], list.map(rowOf));
    } else if (q.op === "sum") {
      th.note(S("Added them up"));
      text = SN(vals.length, "«{0}» adds up to {1}, in {2} document.", "«{0}» adds up to {1}, in {2} documents.", what, fmt(sum), vals.length);
      text += " " + S("Average: {0}. Highest: {1} («{2}»). Lowest: {3} («{4}»).", fmt(sum / vals.length), fmt(sorted[0].v), shortName(sorted[0].x.f.name), fmt(sorted.at(-1).v), shortName(sorted.at(-1).x.f.name));
      table(S("Each document"), [S("Document"), what, S("Page")], sorted.map(rowOf));
    } else if (q.op === "avg") {
      th.note(S("Worked out the average"));
      text = SN(vals.length, "The average «{0}» is {1}, in {2} document.", "The average «{0}» is {1}, in {2} documents.", what, fmt(sum / vals.length), vals.length);
      text += " " + S("Highest: {0} («{1}»). Lowest: {2} («{3}»). Together: {4}.", fmt(sorted[0].v), shortName(sorted[0].x.f.name), fmt(sorted.at(-1).v), shortName(sorted.at(-1).x.f.name), fmt(sum));
      table(S("Each document"), [S("Document"), what, S("Page")], sorted.map(rowOf));
    } else {
      th.note(S("Counted the ones {0}", condText(q.cond, fmt)));
      const yes = sorted.filter(y => test(q.cond, y.v));
      text = S("{0} of {1} documents have «{2}» {3}.", yes.length, vals.length, what, condText(q.cond, fmt));
      if (yes.length) text += " " + S("Together: {0}.", fmt(yes.reduce((s, y) => s + y.v, 0))) + (yes.length <= 3 ? " " + yes.map(y => `«${shortName(y.x.f.name)}» (${fmt(y.v)}) [${cite(y.x, y.fact)}]`).join(", ") + "." : "");
      if (yes.length) table(S("The ones {0}", condText(q.cond, fmt)), [S("Document"), what, S("Page")], yes.map(rowOf));
    }
    const missing = docs.length - vals.length;
    th.note(S("Checked each value against its page"));
    const foot = [missing ? SN(missing, "{0} document does not have it.", "{0} documents do not have it.", missing) : "", several ? SN(several, "{0} document has it more than once: I took the first.", "{0} documents have it more than once: I took the first.", several) : ""].filter(Boolean).join(" ");
    if (out.cards[0]) out.cards[0].foot = [SN(docs.length, "Checked in {0} document.", "Checked in {0} documents.", docs.length), foot].filter(Boolean).join(" ");
  } else if (["first", "last", "overdue", "range"].includes(q.op)) {
    // the deadlines of each document: dates that follow words like "vence", "expires", "fällig", "scade"...
    const s2 = th.add(S("Looking for the deadlines in each document"));
    const all = [];
    for (const x of docs) {
      const seen = new Set();
      for (const fact of x.facts) {
        if (!fact.dates.length) continue;
        const l = fact.fl || fact.fline;
        const due = DUE.test(fact.fl) || (!fact.label && DUE.test(fact.fline)) || fitOf(fieldSet, fact) > 0;
        if (!due || NOT_DUE.test(l)) continue;
        // a duration ("del 01/09/2026 al 31/08/2027"): it ends on its last date
        const ds = /(duracion|duration|duree|laufzeit|durata|duracao|periodo|period|vigencia|validez|validity)/.test(l) && fact.dates.length > 1 ? [fact.dates.at(-1)] : fact.dates;
        for (const d of ds) { const k = +d; if (seen.has(k)) continue; seen.add(k); all.push({ x, fact, d }); }
      }
    }
    if (!all.length) { th.fail(s2, S("I did not find deadlines in these documents")); th.close(); up({ busy: "" }); return false; }
    th.done(s2, S("Found {0} deadlines in {1} of {2} documents", all.length, new Set(all.map(y => y.x.f.id)).size, docs.length));
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const payOf = new Map();
    for (const x of docs) { const due = await amountToPay(x.f); if (due) payOf.set(x.f.id, { v: due.v, cur: due.cur }); }
    const moneyOfDoc = (x) => payOf.get(x.f.id) || (() => { const f = x.facts.find(y => y.money && TOTAL_L.test(y.fl || y.fline) && !NOT_TOTAL.test(y.fl)); return f ? f.money : null; })();
    const rowOf = (y, withMoney) => ({ cells: [shortName(y.x.f.name), day(y.d), when(y.d, now), ...(withMoney ? [(() => { const m = moneyOfDoc(y.x); return m ? money(m) : ""; })()] : []), String(y.fact.p + 1)], go: go(y.x, y.fact) });
    const cols = (withMoney) => [S("Document"), S("Date"), S("When"), ...(withMoney ? [S("Amount")] : []), S("Page")];
    const future = all.filter(y => y.d >= today).toSorted((a, b) => a.d - b.d), past = all.filter(y => y.d < today).toSorted((a, b) => b.d - a.d);
    th.note(S("Sorted the dates"));
    const keep = (list) => { out.found = list.map(y => ({ b: y.x.b, f: y.x.f, d: y.d, p: y.fact.p })); };
    if (q.op === "first" || q.op === "last") {
      const list = q.op === "first" ? future : future.toReversed();
      if (!list.length) {
        text = S("None is still to come: they have all passed. The last one was «{0}», on {1}", shortName(past[0].x.f.name), day(past[0].d)) + ` [${cite(past[0].x, past[0].fact)}].`;
        table(S("The last ones"), cols(false), past.map(y => rowOf(y)));
      } else {
        const top = list[0];
        text = (q.op === "first" ? S("«{0}» is the first to fall due: {1} ({2})", shortName(top.x.f.name), day(top.d), when(top.d, now)) : S("«{0}» is the last to fall due: {1} ({2})", shortName(top.x.f.name), day(top.d), when(top.d, now))) + ` [${cite(top.x, top.fact)}].`;
        const next = list.slice(1, 3);
        if (next.length) text += " " + S("Next: {0}.", next.map(y => `«${shortName(y.x.f.name)}» (${day(y.d)}) [${cite(y.x, y.fact)}]`).join(", "));
        if (q.op === "first" && past.length) text += " " + SN(past.length, "{0} date has already passed (the last one on {1}).", "{0} dates have already passed (the last one on {1}).", past.length, day(past[0].d));
        keep(list);
        table(q.op === "first" ? S("What falls due, the soonest first") : S("What falls due, the latest first"), cols(false), list.map(y => rowOf(y)));
      }
    } else if (q.op === "overdue") {
      if (!past.length) {
        text = S("No: none has passed.") + (future.length ? " " + S("The next one is «{0}», on {1}", shortName(future[0].x.f.name), day(future[0].d)) + ` [${cite(future[0].x, future[0].fact)}].` : "");
      } else {
        const n = new Set(past.map(y => y.x.f.id)).size;
        text = SN(n, "Yes: {0} document has a date that has passed.", "Yes: {0} documents have dates that have passed.", n) + " " + S("The most recent: «{0}», on {1}", shortName(past[0].x.f.name), day(past[0].d)) + ` [${cite(past[0].x, past[0].fact)}].`;
        const money0 = past.map(y => moneyOfDoc(y.x)).filter(Boolean);
        keep(past);
        table(S("Dates that have passed"), cols(money0.length > 0), past.map(y => rowOf(y, money0.length > 0)));
        if (future.length) text += " " + S("The next one to come is «{0}», on {1}.", shortName(future[0].x.f.name), day(future[0].d));
      }
    } else {
      const renew = /\b(renov\w*|renew\w*|renouvel\w*|erneuer\w*|verlanger\w*|verlaenger\w*|rinnov\w*|caduc\w*|expir\w*|se acaba\w*|terminan?|end|ends)\b/.test(fold(q.text));
      const inR = all.filter(y => y.d >= q.range.from && y.d <= q.range.to && (!renew || !/(cargo|direct debit|domicili|pay by|payment|pago|zahl|abbuchung|addebito|bill|factura|rechnung|fattura|fatura)/.test(y.fact.fline))).toSorted((a, b) => a.d - b.d);
      const span = (q.range.say ? S(...q.range.say) + " " : "") + "(" + S("from {0} to {1}", day(q.range.from), day(q.range.to)) + ")";
      if (!inR.length) {
        const nx = future.find(y => y.d > q.range.to);
        text = S("Nothing falls due {0}.", span) + (nx ? " " + S("The next one is «{0}», on {1}", shortName(nx.x.f.name), day(nx.d)) + ` [${cite(nx.x, nx.fact)}].` : "");
      } else {
        const n = new Set(inR.map(y => y.x.f.id)).size;
        const ms = [...new Map(inR.map(y => [y.x.f.id, moneyOfDoc(y.x)])).values()].filter(Boolean);
        keep(inR);
        text = SN(n, "{0} document falls due {1}", "{0} documents fall due {1}", n, span);
        text += ms.length ? ": " + S("{0} in all.", money({ v: ms.reduce((s, m) => s + m.v, 0), cur: ms[0].cur })) : ".";
        text += " " + inR.slice(0, 3).map(y => `«${shortName(y.x.f.name)}» (${day(y.d)}) [${cite(y.x, y.fact)}]`).join(", ") + (inR.length > 3 ? "…" : ".");
        table(S("What falls due {0}", span), cols(ms.length > 0), inR.map(y => rowOf(y, ms.length > 0)));
      }
    }
    th.note(S("Checked each date against its page"));
  } else if (q.op === "mention") {
    const s2 = th.add(S("Looking for «{0}» in each document", q.topic));
    const needle = fold(q.topic);
    const rows = [];
    let times = 0;
    for (const x of docs) {
      let n = 0, first = null;
      for (const fact of x.facts) { let i = fact.fline.indexOf(needle); while (i >= 0) { n++; if (!first) first = fact; i = fact.fline.indexOf(needle, i + needle.length); } }
      if (n) { rows.push({ x, n, first }); times += n; }
    }
    th.done(s2, S("Found «{0}» in {1} of {2} documents", q.topic, rows.length, docs.length));
    if (!rows.length) text = S("«{0}» does not appear in {1}.", q.topic, label);
    else {
      rows.sort((a, b) => b.n - a.n);
      text = SN(rows.length, "«{0}» appears in {1} document", "«{0}» appears in {1} documents", q.topic, rows.length) + ", " + SN(times, "{0} time in all.", "{0} times in all.", times) + " " + rows.slice(0, 3).map(y => `«${shortName(y.x.f.name)}» [${cite(y.x, y.first)}]`).join(", ") + (rows.length > 3 ? "…" : ".");
      table(S("Where it appears"), [S("Document"), S("Times"), S("First page")], rows.map(y => ({ cells: [shortName(y.x.f.name), String(y.n), String(y.first.p + 1)], go: go(y.x, y.first) })));
    }
  } else if (q.op === "yesno") {
    // "¿cuántos contratos admiten mascotas?": what each document says about it - yes, no, or nothing
    const s2 = th.add(S("Reading what each document says about it"));
    const yes = [], no = [], none = [];
    const topicSet = new Set([...fieldSet].filter(w => !/^(admit|allow|permit|accept|acept|autoriz|erlaub|consent|ammess|aceit|tien|have|has)/.test(w)));
    const useSet = topicSet.size ? topicSet : fieldSet;
    for (const x of docs) {
      let best = null, bs = 0;
      for (const fact of x.facts) { const s = fitOf(useSet, fact); if (s > bs) { best = fact; bs = s; } }
      if (!best) { none.push({ x }); continue; }
      (NEG.test(" " + best.fline + " ") ? no : yes).push({ x, fact: best });
    }
    th.done(s2, S("{0} say yes, {1} say no, {2} say nothing about it", yes.length, no.length, none.length));
    const quote = (y) => "«" + y.fact.line.slice(0, 120) + "»";
    const n = docs.length;
    if (!yes.length && !no.length) text = S("None of the {0} documents says anything about it.", n);
    else if (!yes.length && !none.length) text = SN(n, "No: the {0} document says {1}", "No, none of them: the {0} documents say {1}", n, quote(no[0])) + ` [${cite(no[0].x, no[0].fact)}].`;
    else if (!no.length && !none.length) text = SN(n, "Yes: the {0} document says {1}", "Yes, all of them: the {0} documents say {1}", n, quote(yes[0])) + ` [${cite(yes[0].x, yes[0].fact)}].`;
    else {
      text = S("Yes in {0}, no in {1}, and {2} do not say (of {3} documents).", yes.length, no.length, none.length, n);
      if (yes.length) text += " " + S("For example, «{0}»: {1}", shortName(yes[0].x.f.name), quote(yes[0])) + ` [${cite(yes[0].x, yes[0].fact)}].`;
      if (no.length) text += " " + S("And «{0}»: {1}", shortName(no[0].x.f.name), quote(no[0])) + ` [${cite(no[0].x, no[0].fact)}].`;
    }
    const rows = [...yes.map(y => ({ y, a: S("Yes") })), ...no.map(y => ({ y, a: S("No") }))];
    if (rows.length) table(S("What each one says"), [S("Document"), S("Answer"), S("The line"), S("Page")], rows.map(({ y, a }) => ({ cells: [shortName(y.x.f.name), a, y.fact.line.slice(0, 140), String(y.fact.p + 1)], go: go(y.x, y.fact) })));
  }
  th.close();
  out.text = text;
  up({ ...out, busy: "" });
  return true;
}

export { rangeOf, condOf };

// the one amount to pay of a document ("Amount due €76.53", "Total a pagar 64,20 €"): not the last bill, not the
// savings, not a credit; the label that says "to pay" first, then "due", then "total"; an amount of 0 only if alone
const PAY1 = /\b(amount due|total due|amount to pay|balance due|to pay|a pagar|importe total|total factura|total a pagar|importe a pagar|total importe|zahlbetrag|zu zahlen|rechnungsbetrag|endbetrag|montant a payer|net a payer|total a payer|montant du|da pagare|totale da pagare|importo dovuto|valor a pagar|total a pagar|montante a pagar)\b/;
const PAY2 = /\b(due|amount|pagar|total|importe|gesamt\w*|betrag|montant|totale|importo|valor)\b/;
const NOT_PAY = /\b(last bill|previous|anterior|pasada|savings?|ahorro|descuento|discount|credit|\bcr\b|paid|pagado|payment received|pago recibido|abonado|iva|vat|tax|tva|mwst|subtotal|base imponible|deposit|fianza|economie|ersparnis|risparmio|poupanca)\b/;
export async function amountToPay(f) {
  const facts = await factsOf(f);
  let best = null, bs = -99;
  for (const [i, x] of facts.entries()) {
    if (!x.money) continue;
    const before = facts[i - 1] && facts[i - 1].p === x.p && !facts[i - 1].money ? facts[i - 1].fline : "";
    const l = fold((x.label || "") + " " + x.line + (x.label || /\p{L}{4,}/u.test(x.line.replace(/eur|usd|gbp/gi, "")) ? "" : " " + before));
    let s = PAY1.test(l) ? 6 : PAY2.test(l) ? 3 : 0;
    if (NOT_PAY.test(l)) s -= 6;
    if (/\bcr\b/.test(x.fline)) s -= 4;
    if (x.money.v === 0) s -= 2.5;
    if (x.p === 0) s += 0.5;
    if (s > bs) { bs = s; best = x; }
  }
  if (!best || bs < 1) return null;
  const raw = (best.value.match(/(?:€|eur|\$|£|usd|gbp)\s?\d[\d.,\u00a0\u202f ]*\d|\d[\d.,\u00a0\u202f ]*\d\s?(?:€|eur\b|euros?\b|\$|£)/i) || best.value.match(/\d[\d.,]*\d/) || [best.value])[0].trim();
  const bi = facts.indexOf(best), prevL = facts[bi - 1] && facts[bi - 1].p === best.p && !facts[bi - 1].money ? facts[bi - 1].line : "";
  const label = best.label || (/\p{L}{4,}/u.test(best.line.replace(/eur|usd|gbp/gi, "")) ? best.line.replace(raw, "").trim() : prevL);
  return { raw, v: best.money.v, cur: best.money.cur, p: best.p, label: label.slice(0, 60), line: best.line };
}
export { factsOf };

// an amount of a month, and its year ("Renta mensual: 950,00 €" -> 11.400,00 €)
export function moneyOf12(line) {
  const m = moneyOf(line, line);
  if (!m) return null;
  return { month: money(m), year: money({ v: m.v * 12, cur: m.cur }) };
}
