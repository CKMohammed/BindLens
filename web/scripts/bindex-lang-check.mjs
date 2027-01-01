// Every text Bindex says has its French, German, Italian and Portuguese (src/i18n/bindex-more.js). node scripts/bindex-lang-check.mjs
import { readFileSync, readdirSync } from "node:fs";
const dirs = ["src/bindex", "src/bindex/nlu"];
const files = dirs.flatMap(d => readdirSync(d).filter(f => f.endsWith(".js")).map(f => d + "/" + f));
const keys = new Set();
const str = String.raw`"((?:[^"\\]|\\.)*)"`;
for (const f of files) {
  const s = readFileSync(f, "utf8");
  for (const m of s.matchAll(new RegExp(String.raw`\bS\(\s*` + str, "g"))) keys.add(JSON.parse('"' + m[1] + '"'));
  for (const m of s.matchAll(new RegExp(String.raw`\bSN\(\s*[^,]+,\s*` + str + String.raw`\s*,\s*` + str, "g"))) { keys.add(JSON.parse('"' + m[1] + '"')); keys.add(JSON.parse('"' + m[2] + '"')); }
  for (const m of s.matchAll(new RegExp(String.raw`\bS\([^()"]*\?\s*` + str + String.raw`\s*:\s*` + str, "g"))) { keys.add(JSON.parse('"' + m[1] + '"')); keys.add(JSON.parse('"' + m[2] + '"')); }
  if (/describe\.js$/.test(f)) for (const m of s.matchAll(/:\s*"([^"]+)"/g)) keys.add(m[1]);
}
const M = await import(new URL("../src/i18n/bindex-more.js", import.meta.url));
let miss = 0;
for (const l of ["FR", "DE", "IT", "PT"]) for (const k of keys) if (/[a-z]/i.test(k) && !k.includes("//") && M[l][k] == null && !/^[a-z_]+$/.test(k)) { console.log(l, JSON.stringify(k)); miss++; }
console.log(miss ? miss + " texts missing" : "Every text of Bindex has its French, German, Italian and Portuguese.");
