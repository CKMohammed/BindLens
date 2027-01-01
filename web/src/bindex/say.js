// Bindex answers in the language of the question (a Spanish question gets a Spanish answer, whatever the app is in).
import ES from "../i18n/es.js";

let cur = "en";
export function setSayLang(l) { cur = l === "es" ? "es" : "en"; }
export function sayLang() { return cur; }

const ES_HINT = /[¿¡ñáéíóú]|\b(que|qué|cual|cuál|cuales|cuando|cuándo|donde|dónde|cuanto|cuánto|cuantos|cuántos|cuantas|cuántas|quien|quién|como|cómo|los|las|del|el|la|una|unos|por|para|con|sin|hay|tiene|tengo|dame|dime|busca|haz|informe|todos|todas|este|esta|superan|encima|debajo|entre|valores|media|suma|fecha|fechas|de|en|mi|mis|sobre|hazme|resalta|subraya|marca|compara|recuerda|recuerdame|avisame|olvida|preguntas|documentos?|libros?)\b/i;
const EN_HINT = /\b(what|which|when|where|who|how|the|of|is|are|does|do|all|show|find|list|make|report|above|below|over|under|between|average|total|values|this|on|about|my|in|to|and|for|from|with|please|quiz|highlight|underline|compare|remind|remember|forget|questions|documents?|books?)\b/i;
export function langOf(text) {
  const t = String(text || "");
  const es = (t.match(new RegExp(ES_HINT.source, "gi")) || []).length, en = (t.match(new RegExp(EN_HINT.source, "gi")) || []).length;
  if (es > en) return "es";
  if (en > es) return "en";
  return null;
}

function look(key) {
  if (cur !== "es" || typeof key !== "string") return key;
  const hit = ES[key];
  if (hit != null) return hit;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(key);
  if (m && (m[1] || m[3]) && ES[m[2]] != null) return m[1] + ES[m[2]] + m[3];
  return key;
}
export function S(key, ...a) { return look(key).replace(/\{(\d+)\}/g, (x, i) => (a[+i] != null ? a[+i] : x)); }
export function SN(n, one, many, ...a) { return S(n === 1 ? one : many, ...a); }
export const sayLoc = () => (cur === "es" ? "es-ES" : "en-GB");
