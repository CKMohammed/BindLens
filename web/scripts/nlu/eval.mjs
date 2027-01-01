// How well Bindex understands: the requests written by hand (wild.mjs), and as many generated ones as asked, with
// more mistakes than it learnt from. node scripts/nlu/eval.mjs [generated=20000] [--show]
import { parse } from "../../src/bindex/nlu/understand.js";
import { sample, rng, noisy, FILES, BOOKS } from "./gen.mjs";
import { WILD } from "./wild.mjs";
import { WILD2 } from "./wild2.mjs";
import { WILD3 } from "./wild3.mjs";
import { WILDM } from "./wild-multi.mjs";

const N = +(process.argv[2] || 20000), show = process.argv.includes("--show");
const ctx = { docOpen: true, bookOpen: true, files: FILES, books: BOOKS };

// 1. by hand
let ok = 0; const bad = [];
for (const [t, want, prev] of WILD) {
  const u = parse(t, { ...ctx, prev: prev ? { intent: prev } : null });
  if (u.intent === want) ok++; else bad.push([t, want, u.intent, u.conf.toFixed(2)]);
}
console.log(`written by hand: ${ok}/${WILD.length} = ${(100 * ok / WILD.length).toFixed(1)}%`);
if (show || bad.length <= 60) for (const b of bad) console.log("  ✗", JSON.stringify(b[0]), "want", b[1], "got", b[2], b[3]);

// 1b. the set never learnt from
let okb = 0; const badb = [];
for (const [t, want, prev] of WILD2) {
  const u = parse(t, { ...ctx, prev: prev ? { intent: prev } : null });
  if (u.intent === want) okb++; else badb.push([t, want, u.intent, u.conf.toFixed(2)]);
}
console.log(`never learnt from: ${okb}/${WILD2.length} = ${(100 * okb / WILD2.length).toFixed(1)}%`);
for (const b of badb) console.log("  ✗", JSON.stringify(b[0]), "want", b[1], "got", b[2], b[3]);

for (const [name, set] of [["third set", WILD3], ["French, German, Italian, Portuguese", WILDM]]) {
  let k = 0; const miss = [];
  for (const [t, want, prev] of set) { const u = parse(t, { ...ctx, prev: prev ? { intent: prev } : null }); if (u.intent === want) k++; else miss.push([t, want, u.intent, u.conf.toFixed(2)]); }
  console.log(`${name}: ${k}/${set.length} = ${(100 * k / set.length).toFixed(1)}%`);
  for (const b of miss) console.log("  ✗", JSON.stringify(b[0]), "want", b[1], "got", b[2], b[3]);
}

// 2. by hand, with mistakes on top (3 versions of each)
const r0 = rng(99);
let ok2 = 0, n2 = 0;
for (const [t, want, prev] of [...WILD, ...WILD2, ...WILD3, ...WILDM]) for (let k = 0; k < 3; k++) {
  const u = parse(noisy(t, r0, 1.5), { ...ctx, prev: prev ? { intent: prev } : null }); n2++; if (u.intent === want) ok2++;
}
console.log(`written by hand, with mistakes: ${ok2}/${n2} = ${(100 * ok2 / n2).toFixed(1)}%`);

// 3. generated, a seed never used to learn
const r = rng(777 + N);
const per = {}; let okg = 0; const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const s = sample(r, { noise: i % 3 === 0 ? 0 : i % 3 === 1 ? 1 : 2.5 });
  const u = parse(s.text, s.ctx);
  per[s.intent] = per[s.intent] || [0, 0, {}];
  per[s.intent][1]++;
  if (u.intent === s.intent) { okg++; per[s.intent][0]++; } else per[s.intent][2][u.intent] = (per[s.intent][2][u.intent] || 0) + 1;
}
const ms = (Date.now() - t0) / N;
console.log(`generated: ${okg}/${N} = ${(100 * okg / N).toFixed(2)}% (${ms.toFixed(2)} ms each)`);
for (const [it, [a, b, conf]] of Object.entries(per).sort((x, y) => x[1][0] / x[1][1] - y[1][0] / y[1][1]).slice(0, 12)) {
  const top = Object.entries(conf).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, v]) => k + ":" + v).join(" ");
  console.log(`  ${it.padEnd(12)} ${(100 * a / b).toFixed(1)}%  ${top}`);
}
