// Bindex answers in the language of the question (a Spanish question gets a Spanish answer, whatever the app is in):
// Spanish, English, French, German, Italian and Portuguese.
import ES from "../i18n/es.js";
import { FR, DE, IT, PT } from "../i18n/bindex-more.js";

const DICT = { es: ES, fr: FR, de: DE, it: IT, pt: PT };
let cur = "en";
export function setSayLang(l) { cur = DICT[l] || l === "en" ? l : "en"; }
export function sayLang() { return cur; }

// the words that give a language away (folded); a word only one language has counts double
const HINTS = {
  es: "que cual cuales cuando cuanto cuantos cuantas donde quien como el los las del una unos por para con sin hay tiene tengo dame dime busca haz hazme informe todos todas este esta estos estas superan encima debajo entre valores media suma fecha fechas y pon quita crea anade resalta subraya marca compara recuerda recuerdame avisame olvida preguntas documentos libros libro favor gracias mis tu mi pagina hoja cuesta cuestan vence factura facturas alquiler contrato seguro limpieza amarillo rojo azul naranja morado gris negro portada indice hazlo rojo tambien ahora",
  en: "what which when where who how the of is are does do all show find list make report above below over under between average total values this on about my in to and for from with please quiz highlight underline compare remind remember forget questions documents books book page add remove it me cost costs expire invoice invoices rent contract insurance cleaning yellow red blue green orange purple grey black cover contents pls it",
  fr: "le les des du une est sont pour avec dans sur ce cette ces je tu vous moi mes mon ma quoi quel quelle quels quand combien comment pourquoi merci stp svp fais ajoute supprime surligne souligne cree au aux et pas ne il elle ca qu livre couverture tache rappelle coute coutent expire facture factures loyer contrat assurance nettoyage jaune rouge bleu vert violet noir gris page tous toutes rappelle-moi mes taches",
  de: "der die das den dem ein eine einen und ist sind mit fur auf im von zu ich du mir mich bitte danke alle alles diese dieses diesen was wann wie wo wer welche seite seiten datei dokument dokumente nicht buch markiere erstelle fuge losche kostet kosten lauft ablauf rechnung rechnungen miete vertrag versicherung reinigung gelb rot blau grun lila grau schwarz deckblatt in",
  it: "il lo gli della delle dei degli di che per nel nella questo questa sono mi ti tutti tutte cosa quando quanto dove chi grazie fammi aggiungi evidenzia sottolinea una un pagina pagine libro cartella ho hai al alla costa costano scade scadenza fattura fatture affitto contratto assicurazione pulizia giallo rosso blu azzurro arancione grigio nero copertina in le date",
  pt: "o os as do da dos das um uma em no na nos nas com para nao voce isso isto este esta todos todas quando quanto onde quem obrigado obrigada ficheiro arquivo faz faca adicione destaque destaca sublinhe ao aos pasta livro tem custa custam vence fatura faturas renda contrato seguro limpeza amarelo vermelho azul laranja roxo cinzento preto capa lembra lembre lembrete tarefa tarefas minhas meus",
};
const SETS = Object.fromEntries(Object.entries(HINTS).map(([l, w]) => [l, new Set(w.split(" "))]));
const fold = (s) => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function langOf(text) {
  const raw = String(text || "");
  const words = fold(raw).replace(/['’]/g, " ").split(/[^a-z0-9]+/).filter(Boolean);
  const score = { es: 0, en: 0, fr: 0, de: 0, it: 0, pt: 0 };
  // little words that only Portuguese uses that way ("os documentos", "da fatura", "ao cliente", "não")
  for (const w of words) if (/^(os|dos|das|ao|aos|nao|voce|um|pela|pelo|uns|umas)$/.test(w)) score.pt += 3;
  for (const w of words) {
    const has = Object.keys(SETS).filter(l => SETS[l].has(w));
    for (const l of has) score[l] += has.length === 1 ? 2 : 1 / has.length;
  }
  // letters only some languages write
  if (/[ñ¿¡]/.test(raw)) score.es += 3;
  if (/[äöüß]/i.test(raw)) score.de += 3;
  if (/[ãõ]/i.test(raw)) score.pt += 3;
  if (/[çœ]|[èêë]|[àâ](?=\s|$)|[ûùîï]/i.test(raw) && !/[ãõ]/.test(raw)) score.fr += 1.5;
  if (/[ìò]/i.test(raw)) score.it += 2;
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  if (ranked[0][1] < 1 || ranked[0][1] - ranked[1][1] < 0.5) return ranked[0][1] >= 1 && ranked[0][1] === ranked[1][1] && ["es", "en"].includes(ranked[0][0]) ? null : ranked[0][1] > ranked[1][1] ? ranked[0][0] : null;
  return ranked[0][0];
}

function look(key) {
  const D = DICT[cur];
  if (!D || typeof key !== "string") return key;
  const hit = D[key];
  if (hit != null) return hit;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(key);
  if (m && (m[1] || m[3]) && D[m[2]] != null) return m[1] + D[m[2]] + m[3];
  return key;
}
export function S(key, ...a) { return look(key).replace(/\{(\d+)\}/g, (x, i) => (a[+i] != null ? a[+i] : x)); }
export function SN(n, one, many, ...a) { return S(n === 1 ? one : many, ...a); }
const LOC = { es: "es-ES", en: "en-GB", fr: "fr-FR", de: "de-DE", it: "it-IT", pt: "pt-PT" };
export const sayLoc = () => LOC[cur] || "en-GB";
