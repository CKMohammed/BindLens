// Several things asked at once, done one after the other, like a person would:
//   "ordena las facturas por fecha y luego haz un índice"      -> sort, then a contents page
//   "marca las fechas en amarillo y los importes en verde"       -> two marks (the verb is said once)
//   "crea una portada y un índice para este libro"               -> a cover and a contents page, both for this book
//   "abre la factura 1051 y resalta el total"                    -> open it, then mark in it
//   "busca los contratos que vencen este año y recuérdame renovarlos 30 días antes"
//                                                                -> find them, then one reminder for each one found
// It says the plan first, ticks each part when done, and each part's result comes under it.
import { parse, leadOf } from "./nlu/understand.js";
import { S, SN } from "./say.js";
import { thinker } from "./think.js";
import { fold } from "./text.js";
import { settings, setSetting } from "../state.js";
import { uid, isoDate } from "../util.js";

// words that say "and after that"
const SEQ = /\s*[,;]?\s*\b(?:y luego|y despu[eé]s(?!\s+de\b)|despu[eé]s(?!\s+de\b)|luego|y entonces|y a continuaci[oó]n|a continuaci[oó]n|and then|then|after that|afterwards|et puis|puis|ensuite|et ensuite|apr[eè]s [cç]a|und dann|dann|danach|anschlie(?:ß|ss)end|e poi|poi|e quindi|quindi|e dopo|dopo(?!\s+(?:di|il|la)\b)|e depois|depois(?!\s+de\b)|em seguida|e em seguida)\b\s*[,]?\s*|\s*;\s*/i;
// "y", "and", "et", "und", "e", and commas, between two parts
const AND = /\s*,\s*(?:(?:y|e|and|et|und)\s+)?|\s+(?:y|e|and|et|und|&)\s+/i;
// the place said at the end, for every part: "... para este libro", "... in this document"
const TAIL = /\s+((?:para|de|en|a|del|for|in|of|to|on|pour|dans|de|du|f[uü]r|in|von|im|per|in|di|del|nel|para|em|de|do|no|neste|nesta)\s+(?:este|esta|estos|estas|this|these|that|ce|cette|ces|diesen|dieses|diesem|dieser|diese|questo|questa|questi|este|esta|neste|nesta|o|a)?\s*(?:libro|documento|book|document|pdf|livre|buch|dokument|livro|documento|libro))\s*[.!?]*$/i;
const MAKE = ["cover", "contents", "blank", "newbook", "stamp", "watermark", "note", "sort", "merge", "compress", "split"];
const NOSPLIT = ["compare", "merge", "move", "rename"];

// the parts of a request (one part: it is one thing)
export function stepsOf(text, ctx = {}) {
  const raw = String(text || "").trim();
  if (raw.length < 8 || raw.length > 600) return [raw];
  // "erstelle dann ein Inhaltsverzeichnis", "fais puis une couverture": "then" after the verb is not where a part begins
  const clean = raw.replace(/(\p{L}+)\s+(dann|danach|anschlie(?:ß|ss)end|poi|puis|ensuite|then|depois|luego)\s+(?=\p{L})/giu, (m, w, sq) => leadOf(w).action ? w + " " : m);
  // first the clear "and then"
  let parts = clean.split(SEQ).map(s => s && s.trim()).filter(Boolean);
  // then "y" / "and" / commas, when what follows is another action (or the same one said once: "y los importes en verde")
  const out = [];
  for (const part of parts) {
    // the pieces and what was between them ("y", ",", "and"...), so a piece put back keeps its own words
    const bits = part.split(new RegExp("(" + AND.source + ")", "i")).filter(s => s != null);
    let cur = (bits[0] || "").trim();
    for (let i = 2; i < bits.length; i += 2) {
      const sep = bits[i - 1], next = (bits[i] || "").trim();
      if (!next) continue;
      const L = leadOf(next);
      if (L.action) { out.push(cur); cur = next; continue; }
      // no verb of its own: it takes the verb of the part before, when that gives a new, clear thing to do
      const left = leadOf(cur), whole = parse(cur, ctx);
      if (left.verb && !NOSPLIT.includes(whole.intent)) {
        const guess = left.verb + " " + next, u2 = parse(guess, ctx);
        // "y los importes en verde" (its own colour); not "y de pago" (the same thing said longer)
        const markish = ["mark", "unmark"].includes(whole.intent) && u2.intent === whole.intent && (L.colour || /[«"“]/.test(next)) && !/^(?:de|del|of|du|des|von|vom|der|di|della|del|da|do|das|dos)\b/i.test(next);
        const makeish = MAKE.includes(whole.intent) && MAKE.includes(u2.intent) && u2.intent !== whole.intent && u2.conf >= 0.7;
        if (markish || makeish) { out.push(cur); cur = guess; continue; }
      }
      cur = cur + sep + next;
    }
    out.push(cur);
  }
  parts = out.filter(p => p && p.replace(/[\s.,;!?]/g, "").length > 1);
  if (parts.length < 2) return [raw];
  // the place said at the end goes with the parts that do not say one
  const tail = TAIL.exec(parts.at(-1));
  if (tail) for (let i = 0; i < parts.length - 1; i++) if (!TAIL.test(parts[i])) parts[i] = parts[i].replace(/[.!?\s]+$/, "") + " " + tail[1];
  return parts.slice(0, 6);
}

// "renovarlos", "pay them", "les renouveler", "sie verlängern", "rinnovarli", "renová-los": one for each thing found before
const EACH = /\p{L}(?:los|las|les)\b|\b(?:them|each|each one|every one|cada uno|cada una|chaque|jede[nrs]?|ognuno|ciascuno|cada um|cada uma|todos ellos|todas ellas|les|leur|chacun|chacune|sie alle|jeden|jede|ognuno|ciascuno|ciascuna|li|le|cada um|cada uma|eles|elas|-los|-las)\b/iu;
const BEFORE = /(\d{1,3}|un|una|one|a|une|ein|einen|eine|uno|um|uma)\s+(d[ií]as?|semanas?|mes(?:es)?|days?|weeks?|months?|jours?|semaines?|mois|tage?n?|wochen?|monate?n?|giorni|giorno|settimane?|mesi|mese|dias?)\s+(?:antes|before|avant|vorher|davor|vor|prima|antes)/i;

function eachReminder(step, found) {
  const t = fold(step);
  const m = BEFORE.exec(t);
  const n = m ? (/^\d/.test(m[1]) ? +m[1] : 1) : 0;
  const unit = m ? (/sem|week|woch|settim/.test(m[2]) ? 7 : /mes|month|mois|monat|mese|mesi/.test(m[2]) ? 30 : 1) : 1;
  // what to do: the verb of the request without "recuérdame" and without the pronoun ("renovarlos" -> "renovar")
  let what = step.replace(/^[\s¿¡]*(?:y\s+|and\s+|et\s+|und\s+|e\s+)?(?:por favor[,]?\s+)?(?:recu[eé]rdame(?:\s+(?:que|de))?|av[ií]same(?:\s+(?:para|de))?|remind me(?:\s+to)?|rappelle-moi(?:\s+de)?|erinnere mich(?:\s+daran)?(?:,)?|ricordami(?:\s+di)?|lembra-me(?:\s+de)?|lembre-me(?:\s+de)?)\s*/i, "");
  what = what.replace(BEFORE, " ").replace(/\s+(?:de\s+que|before|avant|bevor|prima che|antes de)\s+.*$/i, "").replace(/\s+(?:de\s+que\s+)?(?:venzan?|caduquen?|expiren?|terminen?|expire|expires|they expire|they end)\b.*$/i, "");
  what = what.replace(/\b(?:cada uno|cada una|each one|every one|chacun|chacune|jeden|jede|ognuno|ciascuno|cada um|cada uma)\b/gi, " ").replace(/(\p{L}{3,}?(?:ar|er|ir))(?:los|las|les|lo|la)\b/iu, "$1").replace(/-(?:los|las|lo|la|les)\b/i, "").replace(/\b(?:them|each|it|les|la|le|sie|li|le)\b/gi, " ").replace(/\s+/g, " ").replace(/[.,;!?\s]+$/, "").trim();
  what = what ? what.charAt(0).toUpperCase() + what.slice(1) : S("Reminder");
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tasks = [], late = [];
  const seen = new Set();
  for (const y of found) {
    if (seen.has(y.f.id)) continue;
    seen.add(y.f.id);
    const due = unit === 30 ? new Date(y.d.getFullYear(), y.d.getMonth() - n, y.d.getDate()) : new Date(y.d.getTime() - n * unit * 86400000);
    if (y.d < today) { late.push(y); continue; }
    const name = y.f.name.replace(/\.[^.]{1,5}$/, "");
    tasks.push({ id: uid(), text: (what + " «" + name + "»").slice(0, 200), who: "", due: isoDate(due < today ? today : due), made: Date.now(), done: 0, by: "bindex", fileId: y.f.id, file: y.f.name, page: y.p || 0, bookId: y.b.id, book: y.b.name });
    if (tasks.length >= 25) break;
  }
  const more = Math.max(0, new Set(found.filter(y => y.d >= today).map(y => y.f.id)).size - tasks.length);
  if (tasks.length) setSetting("tasks", [...tasks, ...(settings.value.tasks || [])]);
  const msg = SN(tasks.length, "Done: {0} reminder in your tasks, one for each document found.", "Done: {0} reminders in your tasks, one for each document found.", tasks.length)
    + (more ? " " + S("I made the first {0}, the soonest; there are {1} more. Say «the rest too» and I make them.", tasks.length, more) : "")
    + (late.length ? " " + SN(late.length, "{0} date had already passed, so it has no reminder.", "{0} dates had already passed, so they have no reminder.", late.length) : "");
  return { kind: "task", task: tasks[0] || null, tasks, text: tasks.length || late.length ? msg : S("There was nothing to remind: I found no dates before."), hits: [] };
}

export async function runSteps(parts, { act, up, signal, history, prev }) {
  const th = thinker(up);
  th.note(SN(parts.length, "You asked me {0} thing: I do it", "You asked me {0} things: I do them in order", parts.length));
  const ids = parts.map((p, i) => th.add(`${i + 1}. ${p}`));
  // all but the first wait
  const cards = [];
  let before = null, plan = prev, ok = 0;
  for (let i = 0; i < parts.length; i++) {
    if (signal?.aborted) break;
    let state = {};
    const cap = (p) => { state = { ...state, ...p }; if (p.busy) up({ busy: p.busy }); };
    if (i > 0 && before && before.found && before.found.length && EACH.test(parts[i]) && /\b(recu[eé]rda|av[ií]sa|remind|rappelle|erinnere|ricorda|lembra)/i.test(parts[i])) {
      state = eachReminder(parts[i], before.found);
    } else {
      try { await act(parts[i], { up: cap, signal, history, prev: plan }); } catch (e) { state = { ...state, text: S("That part did not work: {0}", String(e && e.message || e)) }; }
    }
    if (state.plan) plan = state.plan;
    before = state;
    const card = { kind: "step", n: i + 1, m: { ...state, busy: "", steps: null, stepsTitle: "" } };
    if (state.kind === "choose") {
      th.fail(ids[i], `${i + 1}. ${parts[i]} - ` + S("I need you to choose"));
      cards.push(card);
      for (let k = i + 1; k < parts.length; k++) th.fail(ids[k], `${k + 1}. ${parts[k]} - ` + S("not done yet"));
      up({ cards: [...cards] });
      break;
    }
    th.done(ids[i]);
    ok++;
    cards.push(card);
    up({ cards: [...cards], busy: "" });
  }
  th.close();
  up({ kind: "answer", hits: [], extract: [], text: ok === parts.length ? S("Done: the {0} parts, in order.", parts.length) : S("I did {0} of the {1} parts.", ok, parts.length), cards, busy: "", plan });
  return true;
}
