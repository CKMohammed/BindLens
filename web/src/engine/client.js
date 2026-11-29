// The page's side of the document engine: call(fn, ...args) -> Promise, one call at a time in order.
import { _t, lang } from "../i18n.js";
let worker = null;
let ready = null;
let seq = 0;
const waiting = new Map();
// 1.0: if the engine stops (out of memory, a broken file...), nothing waits for ever: every call gets an answer,
// the engine starts again by itself and the documents open again
const lostFns = new Set();
export const pending = () => waiting.size;
export const onEngineLost = (fn) => { lostFns.add(fn); return () => lostFns.delete(fn); };
function lost(msg) {
  const w = worker;
  worker = null; ready = null;
  try { w && w.terminate(); } catch (e) {}
  for (const [, p] of waiting) { try { p.reject(new Error(msg)); } catch (e) {} }
  waiting.clear();
  for (const fn of lostFns) { try { fn(msg); } catch (e) { console.warn(e); } }
}
let watch = null;
function watchdog() {
  if (watch) return;
  watch = setInterval(() => {
    if (!waiting.size) return;
    let oldest = Infinity;
    for (const [, p] of waiting) oldest = Math.min(oldest, p.at || Infinity);
    if (Date.now() - oldest > 240000) lost(_t("The document engine took too long and was started again."));
  }, 15000);
}

function start() {
  if (worker) return ready;
  worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module", name: "bl;lang=" + lang });
  const me = worker;
  let up = false;
  ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => { if (!up) { lost(_t("The document engine did not start")); reject(new Error(_t("The document engine did not start"))); } }, 60000);
    me.addEventListener("message", function first(e) {
      if (e.data && e.data.ready) { up = true; clearTimeout(t); me.removeEventListener("message", first); resolve(); }
    });
    me.addEventListener("error", (e) => {
      clearTimeout(t);
      if (!up) reject(new Error(e.message || _t("The document engine failed")));
      if (worker === me) lost(_t("The document engine stopped and was started again."));
    });
    me.addEventListener("messageerror", () => { if (worker === me) lost(_t("The document engine stopped and was started again.")); });
  });
  watchdog();
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.ready) return;
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.ok) w.resolve(m.value);
    else w.reject(new Error(m.error));
  };
  return ready;
}

export async function call(fn, ...args) {
  await start();
  const id = ++seq;
  const transfer = [];
  for (const a of args) if (a instanceof ArrayBuffer) transfer.push(a);
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject, at: Date.now() });
    worker.postMessage({ id, fn, args }, transfer);
  });
}

export function engineStarted() { return start(); }

// for the automatic tests of the app
if (typeof window !== "undefined") window.__blCall = call;
