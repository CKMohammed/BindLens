// The last things asked to Bindex: kept only in this browser (never in the Drive), each easy to take away.
import { signal } from "@preact/signals";
import { settings } from "../state.js";

const KEY = "bl-bindex-recent";
const MAX = 10;
function load() { try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v.filter(x => x && x.q) : []; } catch (e) { return []; } }
function save(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {} }

export const recent = signal(load());

export function remember(q) {
  q = String(q || "").replace(/\s+/g, " ").trim();
  if (!q || settings.value.bindexNoRecent) return;
  const low = q.toLowerCase();
  const list = [{ q, at: Date.now() }, ...recent.value.filter(x => x.q.toLowerCase() !== low)].slice(0, MAX);
  recent.value = list; save(list);
}
export function forget(q) { const list = recent.value.filter(x => x.q !== q); recent.value = list; save(list); }
export function forgetAll() { recent.value = []; save([]); }
