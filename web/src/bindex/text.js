// Words for Bindex: the same folding everywhere (no accents, small letters), the little words left out, and a light
// stem so "contratos" finds "contrato" and "renewals" finds "renewal". Used by the index (in its worker) and the planner.

export const fold = (s) => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘`´]/g, "'").toLowerCase();

const STOP = new Set(("a an the and or of to in on at by for from with without into over under about as is are was were be been " +
  "being it its this that these those there here what which who whom whose when where why how do does did done can could " +
  "should would will shall may might must have has had i me my we our you your he she they them their his her not no yes " +
  "all any some each every more most other such only own same so than too very just also please show give tell find list make " +
  "get want need report reports document documents file files book books page pages " +
  "el la los las un una unos unas y o u de del al en con sin por para sobre entre como es son era fue ser estar esta este " +
  "estos estas esto ese esa esos esas eso aquel que quien quienes cual cuales cuando donde porque como hay mi mis tu tus su sus " +
  "nuestro nuestra nuestros nuestras me te se nos les lo le ya muy mas menos tambien solo todo toda todos todas cada otro otra " +
  "otros otras dame dime muestrame ensename busca buscame encuentra haz hazme quiero necesito favor informe informes reporte " +
  "reportes documento documentos archivo archivos libro libros pagina paginas sale salen aparece aparecen " +
  // French, German, Italian, Portuguese
  "le les des du une est sont pour avec dans sur ce cette ces je tu vous il elle nous ils moi mes mon ma ton ta quoi quel quelle quels quelles quand combien ou qui comment pourquoi au aux et pas ne plus fait faire dit " +
  "der die das den dem des ein eine einen einem einer und ist sind mit fur auf im in von zu zum zur ich du er sie wir mir mich bitte alle diese dieses diesen dieser was wann wie wo wer welche warum nicht auch noch es " +
  "il lo gli i della delle dei degli di da del che per nel nella nei con su sono mi ti ci tutti tutte cosa quando quanto quanti dove chi come perche un una e anche non piu " +
  "o os as do da dos das um uma em no na nos nas com para que nao voce isso isto este esta todos todas quando quanto onde quem como porque ao aos pelo pela mais tambem").split(" "));

export function isStop(w) { return STOP.has(w); }

// a light stem for Spanish and English: plurals and a few common endings
export function stem(w) {
  if (w.length <= 3 || /\d/.test(w)) return w;
  let s = w;
  if (s.length > 5 && /(ciones|siones)$/.test(s)) s = s.slice(0, -5) + "on";
  else if (s.length > 4 && /(ces)$/.test(s)) s = s.slice(0, -3) + "z";
  else if (s.length > 4 && /(ies)$/.test(s)) s = s.slice(0, -3) + "y";
  else if (s.length > 4 && /[^aeiou]es$/.test(s) && !/(ses|xes)$/.test(s)) s = s.slice(0, -2);
  else if (s.length > 3 && /[^s']s$/.test(s)) s = s.slice(0, -1);
  if (s.length > 6 && /mente$/.test(s)) s = s.slice(0, -5);
  if (s.length > 6 && /ing$/.test(s)) s = s.slice(0, -3);
  // the last vowel too: cliente / clientes, contrato / contratos, alumno / alumna, date / dates are one word
  if (s.length > 4 && /[aeo]$/.test(s)) s = s.slice(0, -1);
  return s;
}

// the words of a text, folded and stemmed, without the little ones
export function terms(text, { keepStop = false } = {}) {
  const out = [];
  for (const raw of fold(text).split(/[^\p{L}\p{N}]+/u)) {
    if (!raw) continue;
    if (raw.length < 2 && !/\d/.test(raw)) continue;
    if (!keepStop && STOP.has(raw)) continue;
    out.push(stem(raw));
  }
  return out;
}

// passages: a page cut in pieces of about 90 words (a little overlap), so an answer can say exactly where it is
export function passagesOf(text, size = 90, overlap = 18) {
  // a word cut at the end of a line ("arrenda-" / "miento") is one word again
  const joined = String(text || "").replace(/(\p{Ll})-[ \t]*\n[ \t]*(\p{Ll})/gu, "$1$2");
  const lines = joined.split(/\n+/).map(s => s.trim()).filter(Boolean);
  const out = [];
  let cur = [], n = 0;
  const flush = () => { if (cur.length) out.push(cur.join("\n")); };
  for (const line of lines) {
    const w = line.split(/\s+/).length;
    if (n + w > size && cur.length) {
      flush();
      // keep the end of the last piece, so a sentence cut in two is still found whole
      const keep = [];
      let k = 0;
      for (let i = cur.length - 1; i >= 0 && k < overlap; i--) { keep.unshift(cur[i]); k += cur[i].split(/\s+/).length; }
      cur = keep; n = k;
    }
    if (w > size * 1.6) {
      // a very long line (a paragraph without line breaks): by sentences
      for (const s of line.split(/(?<=[.!?;:])\s+/)) {
        const sw = s.split(/\s+/).length;
        if (n + sw > size && cur.length) { flush(); cur = []; n = 0; }
        cur.push(s); n += sw;
      }
      continue;
    }
    cur.push(line); n += w;
  }
  flush();
  return out;
}

// one edit away (a letter more, less or changed): "contarto" is "contrato"
export function near(a, b) {
  if (a === b) return true;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 1 || la < 5 || lb < 5) return false;
  let i = 0, j = 0, d = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (la > lb) i++; else if (lb > la) j++;
    else if (a[i + 1] === b[j] && a[i] === b[j + 1]) { i += 2; j += 2; }
    else { i++; j++; }
  }
  return d + (la - i) + (lb - j) <= 1;
}
