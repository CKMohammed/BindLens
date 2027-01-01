// Teaches Bindex what people mean: many thousands of requests (gen.mjs) -> the weights of src/bindex/nlu/model.js.
// node scripts/nlu/train.mjs [samples=120000] [epochs=12]
import { writeFileSync } from "node:fs";
import { parse, INTENTS } from "../../src/bindex/nlu/understand.js";
import { sample, rng, noisy, FILES, BOOKS } from "./gen.mjs";

const N = +(process.argv[2] || 120000), EPOCHS = +(process.argv[3] || 12);
const r = rng(12345);

// follow-ups: short words after a request ("hazlo tú", "y en azul", "quítalas")
export const FOLLOWS = {
  mark: ["hazlo tú", "hazlo", "y en azul", "ahora en verde", "también en este documento", "otra vez", "lo mismo en Contratos", "no, en rojo", "y los importes", "ahora las fechas", "y en todo el libro",
    "do it", "now in green", "also in this document", "again", "and the amounts", "no, in red", "the same in this book", "tú", "venga, hazlo", "sí", "si, hazlo", "yes, do it", "y los correos también"],
  rotate: ["y la página 3 también", "otra vez", "ahora a la izquierda", "y la 5", "again", "and page 4", "now to the left", "hazlo con todas", "todas"],
  blank: ["otra más", "y otra al final", "dos más", "another one", "one more at the end", "otra"],
  cover: ["hazlo tú", "hazlo", "y para Contratos", "otra para este libro", "do it", "and one for Invoices", "sí, hazla"],
  delete_page: ["y la 4 también", "y la última", "and page 5 too", "otra más", "también la primera"],
  ask: ["¿y la del coche?", "y en marzo?", "¿y el total?", "what about the other one?", "and in 2025?", "¿y cuándo vence?", "¿y quién lo firmó?", "más detalles", "more details", "¿por qué?", "why?"],
  remind: ["y otro el lunes", "y también mañana", "another one on Friday"],
  sort: ["ahora por fecha", "al revés", "now by size", "reverse it", "por nombre mejor"],
  color: ["mejor en verde", "no, en azul", "now blue", "y Contratos en rojo"],
};
const AFTER_MARK_UNMARK = ["quítalas", "bórralas", "quita eso", "quítalas todas", "remove them", "undo the marks", "bórralo", "elimínalas", "no, quítalas"];

const data = [];
for (let i = 0; i < N; i++) {
  const s = sample(r, { noise: r() < 0.5 ? 0 : r() < 0.7 ? 1 : 2 });
  let prev = null;
  if (r() < 0.12) prev = { intent: INTENTS[Math.floor(r() * INTENTS.length)] };    // a request after another one: still what it says
  data.push({ feats: parse(s.text, { ...s.ctx, prev }).features, y: s.intent });
}
for (let i = 0; i < N / 12; i++) {
  const keys = Object.keys(FOLLOWS), k = keys[Math.floor(r() * keys.length)], list = FOLLOWS[k];
  let t = list[Math.floor(r() * list.length)];
  if (r() < 0.4) t = noisy(t, r, 1);
  data.push({ feats: parse(t, { docOpen: true, bookOpen: true, files: FILES, books: BOOKS, prev: { intent: k } }).features, y: k });
}
for (let i = 0; i < N / 60; i++) {
  const t = AFTER_MARK_UNMARK[Math.floor(r() * AFTER_MARK_UNMARK.length)];
  data.push({ feats: parse(t, { docOpen: true, bookOpen: true, files: FILES, books: BOOKS, prev: { intent: "mark" } }).features, y: "unmark" });
}
console.log("samples", data.length);

// softmax regression, stochastic gradient, a little L2 so no single word decides alone
const W = Object.fromEntries(INTENTS.map(it => [it, new Map()]));
let lr = 0.25;
const L2 = 1e-6;
for (let ep = 0; ep < EPOCHS; ep++) {
  for (let i = data.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [data[i], data[j]] = [data[j], data[i]]; }
  let loss = 0, right = 0;
  for (const { feats, y } of data) {
    const sc = {}; let mx = -Infinity;
    for (const it of INTENTS) { let s = 0; const w = W[it]; for (const f of feats) s += w.get(f) || 0; sc[it] = s; if (s > mx) mx = s; }
    let sum = 0; for (const it of INTENTS) { sc[it] = Math.exp(sc[it] - mx); sum += sc[it]; }
    let best = null, bp = -1;
    for (const it of INTENTS) {
      const p = sc[it] / sum; if (p > bp) { bp = p; best = it; }
      const g = (it === y ? 1 : 0) - p;
      if (Math.abs(g) < 1e-4) continue;
      const w = W[it];
      for (const f of feats) { const v = w.get(f) || 0; w.set(f, v + lr * g - lr * L2 * v); }
    }
    loss -= Math.log(sc[y] / sum + 1e-12); if (best === y) right++;
  }
  console.log(`epoch ${ep + 1}: loss ${(loss / data.length).toFixed(4)}, right ${(100 * right / data.length).toFixed(2)}%`);
  lr *= 0.8;
}
// small enough for a phone: only the weights that matter
const out = {};
let n = 0;
for (const it of INTENTS) {
  out[it] = {};
  for (const [f, v] of W[it]) if (Math.abs(v) >= 0.04) { out[it][f] = Math.round(v * 100) / 100; n++; }
}
const js = "// Made by scripts/nlu/train.mjs from " + data.length + " requests: do not change by hand.\nexport const MODEL = { w: " + JSON.stringify(out) + " };\n";
writeFileSync(new URL("../../src/bindex/nlu/model.js", import.meta.url), js);
console.log("weights", n, "size", Math.round(js.length / 1024) + " KB");
