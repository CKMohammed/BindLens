// Bindex: the assistant of BindLens. A small round button in the corner (now and then it comes out of the logo,
// never while you work), and a small window to ask: answers from your documents, reports, summaries, searches.
// It reads everything here, on this computer; what it says comes with its document and page.
import { signal } from "@preact/signals";
import { useEffect, useRef, useState } from "preact/hooks";
import { books, panel, settings, narrow, view, currentFile, currentBook, toast } from "../state.js";
import { need } from "../license.js";
import { confirm, openMenu } from "./dialogs.jsx";
import { goToWord } from "./Find.jsx";
import { Icon } from "./icons.jsx";
import { mascotSvg, movingSvg, MASCOT_CSS } from "../bindex/mascot.js";
import { brain, detect, prepare, allowCloud } from "../bindex/ai.js";
import { recent, remember, forget, forgetAll } from "../bindex/recent.js";
import { placeOf, warmUp } from "../bindex/library.js";
import { countOf } from "../reports/out.js";
import { REPORTS } from "../reports/run.js";
import { _t, loc } from "../i18n.js";
import { S, SN } from "../bindex/say.js";
import "./bindex.css";
import { enterKey } from "../util.js";

export const bindexOpen = signal(false);
const chat = signal([]);            // [{id, role: "me"|"bx", text, kind, busy, hits, rep, ...}]
const scopeSel = signal("auto");    // auto | doc | book | all
let lastPlan = null, current = null, seq = 0;

// the animation's CSS, once
if (typeof document !== "undefined" && !document.getElementById("bx-css")) {
  const st = document.createElement("style"); st.id = "bx-css"; st.textContent = MASCOT_CSS; document.head.appendChild(st);
}

export function openBindex(text = "") {
  bindexOpen.value = true;
  if (text) setTimeout(() => send(text), 0);
}

const html = (s) => ({ __html: s });
const EVERY = { "15": 15 * 60e3, "30": 30 * 60e3, "60": 60 * 60e3, day: 24 * 3600e3 };
const ANIM_KEY = "bl-bindex-anim";
let lastUse = Date.now();
try { for (const ev of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(ev, () => { lastUse = Date.now(); }, { passive: true, capture: true }); } catch (e) {}

// ---- the button in the corner
function BindexButton() {
  const [run, setRun] = useState(false);
  const pic = useRef(movingSvg(46));
  useEffect(() => {
    const play = () => {
      const s = settings.value;
      if (s.fast || s.bindexAnim === false || document.hidden) return;
      const a = document.activeElement;
      if (panel.value || Date.now() - lastUse < 4000 || (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable))) return;
      const every = EVERY[s.bindexEvery || "30"] || EVERY["30"];
      let last = 0;
      try { last = +localStorage.getItem(ANIM_KEY) || 0; } catch (e) {}
      if (Date.now() - last < every) return;
      try { localStorage.setItem(ANIM_KEY, String(Date.now())); } catch (e) {}
      setRun(true);
      setTimeout(() => setRun(false), 2700);
    };
    const first = setTimeout(play, 6000);
    const t = setInterval(play, 20000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, []);
  return (
    <button class={"bxfab bxa" + (run ? " run" : "")} title={_t("Bindex: ask about your documents")} aria-label={_t("Open Bindex")}
      onClick={() => { bindexOpen.value = true; }}>
      <span dangerouslySetInnerHTML={html(pic.current)} />
    </button>
  );
}

// ---- sending a request
function update(id, patch) {
  chat.value = chat.value.map(m => m.id === id ? { ...m, ...patch } : m);
}
export async function send(text, { wantReport = false, force = null } = {}) {
  text = String(text || "").trim();
  if (!text || current) return;
  if (!need("bindex")) return;
  remember(text);
  const id = "m" + (++seq);
  chat.value = [...chat.value, { id: id + "u", role: "me", text }, { id, role: "bx", busy: _t("Thinking..."), text: "" }];
  const ctl = new AbortController();
  current = ctl;
  // the window is drawn at most once a frame, however fast the words arrive
  let pending = null, raf = 0;
  const up = (p) => {
    if (p.plan) { lastPlan = p.plan; const { plan, ...rest } = p; p = rest; }
    pending = { ...(pending || {}), ...p };
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; const x = pending; pending = null; if (x) update(id, x); });
  };
  // what was said just before (for a follow-up): the last question and the start of its answer
  const before = chat.value.slice(0, -2).filter(m => m.text && !m.busy).slice(-6);
  const history = before.map(m => (m.role === "me" ? "Q: " + m.text.slice(0, 300) : "A: " + String(m.text).replace(/\s+/g, " ").slice(0, 500))).join("\n");
  try {
    const { act } = await import("../bindex/act.js");
    await act(text, { scope: scopeSel.value, prev: lastPlan, signal: ctl.signal, up, wantReport, history, force });
  } catch (e) {
    if (ctl.signal.aborted) up({ stopped: true });
    else up({ kind: "answer", text: _t("Something went wrong: {0}", e && e.message || e) });
  } finally {
    current = null;
    setTimeout(() => update(id, { busy: "" }), 20);
  }
}
function stop() { if (current) current.abort(); }

// ---- going to the page an answer comes from
function go(where) {
  if (!where) return;
  const b = books.value.find(x => x.id === (where.bookId || where.b));
  const f = b && b.files.find(x => x.id === (where.fileId || where.f));
  if (!b || !f) { toast(_t("That document is not in the library any more.")); return; }
  if (narrow.value) bindexOpen.value = false;
  goToWord(b, f, where.page ?? where.p ?? 0, String(where.q || where.word || "").slice(0, 60));
}

// ---- the words of an answer: paragraphs, bullet points, and [1] that takes you to the page
function Rich({ text, hits = [], terms }) {
  const lines = String(text || "").replace(/\*\*|__|^#+\s*/gm, "").split(/\n/).map(s => s.trimEnd());
  const out = [];
  let list = null;
  const inline = (s, k) => s.split(/(\[\d+(?:\s*,\s*\d+)*\])/g).map((part, i) => {
    const m = /^\[(\d+(?:\s*,\s*\d+)*)\]$/.exec(part);
    if (!m) return part;
    return m[1].split(/\s*,\s*/).map(nn => {
      const h = hits[+nn - 1];
      return h ? <button key={k + "c" + i + nn} class="bxcite" title={`${h.fn} · ${_t("page")} ${h.p + 1}`} onClick={() => go({ b: h.b, f: h.f, p: h.p, q: firstTerm(h, terms) })}>{nn}</button> : null;
    });
  });
  lines.forEach((l, i) => {
    const b = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(l);
    if (b) { if (!list) { list = []; out.push(<ul key={"u" + i}>{list}</ul>); } list.push(<li key={i}>{inline(b[1], i)}</li>); return; }
    list = null;
    if (l.trim()) out.push(<p key={i}>{inline(l, i)}</p>);
  });
  return <div class="bxrich">{out}</div>;
}
const firstTerm = (h, terms) => {
  if (!terms || !terms.length) return "";
  const w = h.t.split(/[^\p{L}\p{N}]+/u).find(x => x.length > 3 && terms.some(t => x.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").startsWith(t)));
  return w || "";
};

function Sources({ hits, text, terms }) {
  if (!hits || !hits.length) return null;
  const cited = new Set([...String(text || "").matchAll(/\[(\d+)\]/g)].map(m => +m[1]));
  const list = (cited.size ? hits.filter((_, i) => cited.has(i + 1)) : hits.slice(0, 3));
  const seen = new Set();
  const uniq = list.filter(h => { const k = h.f + ":" + h.p; if (seen.has(k)) return false; seen.add(k); return true; });
  return (
    <div class="bxsrc">
      {uniq.map((h, i) => (
        <button key={i} class="bxchip" onClick={() => go({ b: h.b, f: h.f, p: h.p, q: firstTerm(h, terms) })} title={h.bn}>
          <Icon n="file" size={13} /><span>{h.fn.replace(/\.[^.]+$/, "")}</span><small>{_t("p. {0}", h.p + 1)}</small>
        </button>
      ))}
    </div>
  );
}

function rowText(r, rep) {
  const cols = rep.columns || [];
  const skip = new Set([_t("Page"), _t("When")]);
  const all = (r.cells || []).map((c, j) => ({ c: String(c ?? "").replace(/\s+/g, " ").trim(), h: cols[j] })).filter(x => x.c && !skip.has(x.h));
  // the whole line only when the row has little else to say
  let cells = all.filter(x => x.h !== _t("The line"));
  if (cells.length < 3) cells = all.map(x => x.h === _t("The line") ? { ...x, c: x.c.slice(0, 80) } : x);
  if (!cells.length) cells = (r.cells || []).map(c => ({ c: String(c ?? "").trim() })).filter(x => x.c);
  return cells.slice(0, 3).map(x => x.c).join(" · ").slice(0, 140);
}

function ReportCard({ m }) {
  const rep = m.rep;
  const def = REPORTS.find(r => r.id === rep.id) || (rep.id === "mentions" ? { icon: "search" } : null);
  const n = countOf(rep);
  const rows = rep.rows ? (rep.id === "deadlines" ? [...rep.rows].filter(r => r.date).sort((a, b) => Math.abs(a.date - Date.now()) - Math.abs(b.date - Date.now())).slice(0, 5) : rep.rows.slice(0, 5)) : [];
  const openFull = () => { panel.value = { type: "reports", preset: { ...rep, note: m.text || "", notes: m.notes || [] } }; if (narrow.value) bindexOpen.value = false; };
  return (
    <div class="bxrep">
      <div class="bxrept"><Icon n={def?.icon || "reports"} size={16} /><b>{rep.title}</b></div>
      <div class="bxwhere">{rep.where}</div>
      {m.figures && m.figures.length > 0 && (
        <div class="bxfig">{m.figures.slice(0, 3).map((f, i) => <span key={i} class={"bxf " + (f.st || "")}><b>{f.v}</b><small>{f.l}</small></span>)}</div>
      )}
      {m.text && <Rich text={m.text} hits={m.hits} />}
      {(m.notes || []).map((t, i) => <p key={i} class="bxnote">{t}</p>)}
      {rows.length > 0 && <ul class="bxrows">{rows.map((r, i) => <li key={i}><button onClick={() => go(r.go)} title={(r.cells || []).join(" · ")}>{rowText(r, rep)}</button></li>)}</ul>}
      {rep.tables && <ul class="bxrows">{rep.tables.slice(0, 4).map((t, i) => <li key={i}><button onClick={() => go(t.go)}>{(t.name || t.title || _t("Table")) + " · " + _t("{0} rows", t.rows.length)}</button></li>)}</ul>}
      {n > 0 && <button class="bxopen" onClick={openFull}>{_t("Open the whole report")} <small>({n.toLocaleString(loc)})</small><Icon n="right" size={15} /></button>}
    </div>
  );
}

function Busy({ text }) {
  return (
    <div class="bxbusy" role="status">
      <span class="bxdots" aria-hidden="true"><i /><i /><i /></span><span class="bxbt">{text}</span>
      <button class="bxstop" onClick={stop}>{_t("Stop")}</button>
    </div>
  );
}

// the answer as text, with where each fact comes from
function copyAnswer(m) {
  const lines = [];
  if (m.rep) { lines.push(m.rep.title, m.rep.where); if (m.text) lines.push(m.text); for (const r of (m.rep.rows || []).slice(0, 50)) lines.push((r.cells || []).join("\t")); }
  else {
    if (m.text) lines.push(String(m.text).replace(/\[(\d+)\]/g, (x, n) => { const h = (m.hits || [])[+n - 1]; return h ? ` (${h.fn}, ${_t("p. {0}", h.p + 1)})` : x; }));
    for (const x of m.extract || []) { const h = (m.hits || [])[x.i]; lines.push("“" + x.s + "”" + (h ? ` (${h.fn}, ${_t("p. {0}", h.p + 1)})` : "")); }
    for (const k of m.keyFacts || []) lines.push(`${k.l}: ${k.v}`);
  }
  navigator.clipboard?.writeText(lines.filter(Boolean).join("\n")).then(() => toast(_t("Copied.")), () => {});
}

// ---- 1.0: what Bindex did (skills.js): marks it can take away, a reminder, two documents compared, a test, its memory
function MarkedCard({ c }) {
  const [gone, setGone] = useState(false);
  const h = c.hits && c.hits[0];
  return (
    <div class="bxcard">
      <div class="bxch"><Icon n="highlighter" size={15} /><b>{(c.count || 0) === 1 ? _t("1 mark") : _t("{0} marks", c.count || 0)}</b><span class="grow" />
        {h && h.f && <button class="bxmini" onClick={() => go({ b: h.b, f: h.f, p: h.p })}><Icon n="right" size={13} />{_t("See them")}</button>}
        {c.markId && !gone && <button class="bxmini" onClick={async () => { const { unmark } = await import("../bindex/skills.js"); const n = await unmark(c.markId); setGone(true); toast(_t("{0} marks taken away.", n)); }}><Icon n="undo" size={13} />{_t("Take them away")}</button>}
        {gone && <span class="bxmini">{_t("Taken away")}</span>}
      </div>
    </div>
  );
}
function TaskCard({ c }) {
  const t = c.task || {};
  let when = "";
  try { when = t.due ? new Date(t.due + "T00:00").toLocaleDateString(loc, { weekday: "short", day: "numeric", month: "long", year: "numeric" }) : _t("No date"); } catch (e) {}
  return (
    <div class="bxcard">
      <div class="bxch"><Icon n="calendar" size={15} /><b>{t.text}</b></div>
      <div class="bxcs">{when}{t.file ? " · " + t.file + (t.page != null ? " · " + _t("p. {0}", t.page + 1) : "") : ""}</div>
      <div class="bxacts"><button class="bxmini" onClick={() => { panel.value = { type: "tasks" }; }}><Icon n="task" size={13} />{_t("My tasks")}</button></div>
    </div>
  );
}
function CompareCard({ c }) {
  const [all, setAll] = useState(false);
  const rows = all ? c.changes : c.changes.slice(0, 12);
  const lab = { changed: _t("Changed"), added: _t("Added"), removed: _t("Taken out") };
  const at = (d, x) => <button class="bxcite" title={d.fn} onClick={() => go({ b: d.b, f: d.f, p: x.p })}>{_t("p. {0}", x.p + 1)}</button>;
  return (
    <div class="bxcard">
      <div class="bxch"><Icon n="file" size={15} /><b class="ellipsis">{c.a.fn}</b><span class="bxarr">→</span><b class="ellipsis">{c.b.fn}</b></div>
      {rows.map((r, i) => (
        <div key={i} class={"bxdiff " + r.type}>
          <span class="bxbadge">{lab[r.type]}</span>
          {r.type !== "added" && <div class="bxold">{r.a.s} {at(c.a, r.a)}</div>}
          {r.type !== "removed" && <div class="bxnew">{r.b.s} {at(c.b, r.b)}</div>}
        </div>
      ))}
      {(c.changes.length > 12 && !all) && <button class="bxmini" onClick={() => setAll(true)}>{_t("Show all ({0})", c.changes.length + (c.more || 0))}</button>}
    </div>
  );
}
function QuizCard({ c }) {
  const [pick, setPick] = useState({});
  const qs = c.quiz || [];
  const done = Object.keys(pick).length;
  const right = qs.filter((q, i) => pick[i] === q.answer).length;
  return (
    <div class="bxcard bxquiz">
      {qs.map((q, i) => (
        <div key={i} class="bxq">
          <p class="bxqq"><b>{i + 1}.</b> {q.q}</p>
          <div class="bxopts">{q.options.map((o, k) => {
            const chosen = pick[i] === k, shown = pick[i] != null;
            return <button key={k} disabled={shown} class={"bxopt" + (shown && k === q.answer ? " ok" : "") + (chosen && k !== q.answer ? " bad" : "")} onClick={() => setPick({ ...pick, [i]: k })}>{o}</button>;
          })}</div>
          {pick[i] != null && <p class="bxwhy">{pick[i] === q.answer ? _t("Right.") : _t("Not quite.")} {q.why}{q.at && <> <button class="bxcite" title={q.at.fn} onClick={() => go({ b: q.at.b, f: q.at.f, p: q.at.p })}>{_t("p. {0}", q.at.p + 1)}</button></>}</p>}
        </div>
      ))}
      <div class="bxacts">{done === qs.length && qs.length ? <b class="bxscore">{_t("{0} of {1} right", right, qs.length)}</b> : <span class="bxcs">{_t("{0} of {1} answered", done, qs.length)}</span>}
        <span class="grow" />{done > 0 && <button class="bxmini" onClick={() => setPick({})}><Icon n="undo" size={13} />{_t("Again")}</button>}</div>
    </div>
  );
}
function MemoryCard({ c }) {
  const [notes, setNotes] = useState(c.notes || []);
  if (!notes.length) return null;
  return (
    <div class="bxcard">
      {notes.map(n => (
        <div class="bxmem" key={n.id}><Icon n="sparkle" size={13} /><span>{n.text}</span>
          <button class="bxrx" aria-label={_t("Forget it")} title={_t("Forget it")} onClick={async () => { const { dropMemory } = await import("../bindex/skills.js"); dropMemory(n.id); setNotes(notes.filter(x => x.id !== n.id)); }}><Icon n="close" size={13} /></button></div>
      ))}
    </div>
  );
}
// not sure what was meant: the likely meanings, as buttons (the same words, done the chosen way)
function ChooseCard({ c }) {
  const [done, setDone] = useState(false);
  return (
    <div class="bxchoose">
      {(c.choose || []).map(o => (
        <button key={o.intent || o.say} class="bxchip" disabled={done} onClick={() => { setDone(true); o.say ? send(o.say) : send(c.original, { force: o.intent }); }}>{o.label}</button>
      ))}
    </div>
  );
}
// a table of facts from many documents (Bindex the analyst): each row opens its document at the page
function TableCard({ c }) {
  const [all, setAll] = useState(false);
  const rows = all ? c.rows : c.rows.slice(0, 8);
  return (
    <div class="bxcard bxtab">
      {c.title && <b class="bxtabt">{c.title}</b>}
      <div class="bxtabw" tabIndex={0} role="region" aria-label={c.title || ""}>
        <table>
          <thead><tr>{c.columns.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i}>{r.cells.map((x, k) => <td key={k}>{k === 0 && r.go ? <button class="bxlink" onClick={() => go(r.go)}>{x}</button> : x}</td>)}</tr>
          ))}</tbody>
        </table>
      </div>
      {(c.rows.length > 8 && !all) && <button class="bxmini" onClick={() => setAll(true)}>{_t("Show all ({0})", c.rows.length + (c.more || 0))}</button>}
      {c.foot && <p class="bxtabf">{c.foot}</p>}
    </div>
  );
}
// what Bindex found by itself (radar.js): each finding, and what can be done about it
function RadarCard({ c }) {
  const [done, setDone] = useState({});
  const act = async (a, key) => {
    if (a.remind) { const { addReminders } = await import("../bindex/radar.js"); const n = await addReminders(a.remind); setDone({ ...done, [key]: SN(n, "Done: {0} reminder in your tasks.", "Done: {0} reminders in your tasks.", n) }); return; }
    if (a.go) { go(a.go); setTimeout(() => send(a.say), 700); return; }
    send(a.say);
  };
  const ics = async () => {
    const { calendarFile } = await import("../bindex/radar.js");
    const url = URL.createObjectURL(new Blob([calendarFile(c.cal)], { type: "text/calendar" }));
    const a = document.createElement("a"); a.href = url; a.download = "bindlens.ics"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  return (
    <div class="bxcard bxradar">
      {c.items.map((it, i) => (
        <div key={i} class={"bxri " + it.kind}>
          <span class="bxric" aria-hidden="true">{it.icon}</span>
          <div class="grow">
            <p>{it.go ? <button class="bxlink" onClick={() => go(it.go)}>{it.text}</button> : it.text}</p>
            {it.detail && it.detail.length ? <ul>{it.detail.map((d, k) => <li key={k}>{d}</li>)}</ul> : null}
            {it.actions && it.actions.length ? <div class="bxchoose">{it.actions.map((a, k) => done[i + ":" + k] ? <span key={k} class="bxtabf">{done[i + ":" + k]}</span> : <button key={k} class="bxchip" onClick={() => act(a, i + ":" + k)}>{a.label}</button>)}</div> : null}
          </div>
        </div>
      ))}
      {c.cal && c.cal.length ? <button class="bxmini" onClick={ics}><Icon n="calendar" size={13} /> {S("Put these dates in my calendar ({0})", c.cal.length)}</button> : null}
    </div>
  );
}
// the clear names Bindex proposes (organize.js): each can be left out or changed; nothing changes until a button
function OrganizeCard({ c }) {
  const [rows, setRows] = useState(c.rows);
  const [state, setState] = useState("");
  const [undo, setUndo] = useState(null);
  const n = rows.filter(r => r.on).length;
  const set = (i, o) => setRows(rows.map((x, k) => k === i ? { ...x, ...o } : x));
  const apply = async (withBooks) => {
    setState("working");
    const { organizeApply } = await import("../bindex/organize.js");
    setUndo(await organizeApply(rows.filter(r => r.on), { withBooks }));
    setState("done");
  };
  return (
    <div class="bxcard bxorg">
      <div class="bxtabw" tabIndex={0} role="region" aria-label={S("New name")}>
        <table>
          <thead><tr><th scope="col"><span class="sr">{S("Change")}</span></th><th scope="col">{S("Now")}</th><th scope="col">{S("New name")}</th>{c.multi && <th scope="col">{S("Book")}</th>}</tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={r.id} class={r.on ? "" : "off"}>
              <td><input type="checkbox" checked={r.on} disabled={!!state} onChange={(e) => set(i, { on: e.target.checked })} aria-label={r.from} /></td>
              <td class={r.unclear ? "bxold" : ""}>{r.from}</td>
              <td><input class="bxname" value={r.to} disabled={!!state || !r.on} onInput={(e) => set(i, { to: e.target.value })} aria-label={S("New name")} /></td>
              {c.multi && <td>{r.group || ""}</td>}
            </tr>
          ))}</tbody>
        </table>
      </div>
      {!state && <div class="bxchoose">
        <button class="bxchip on" disabled={!n} onClick={() => apply(false)}>{S("Give them these names ({0})", n)}</button>
        {c.multi && <button class="bxchip" disabled={!n} onClick={() => apply(true)}>{S("Names, and a book for each thing")}</button>}
      </div>}
      {state === "working" && <p class="bxtabf">{S("Working on it...")}</p>}
      {state === "done" && <p class="bxtabf">{S("Done: the documents have their new names.")} <button class="bxlink" onClick={async () => { const { organizeUndo } = await import("../bindex/organize.js"); await organizeUndo(undo || []); setState("undone"); }}>{S("Undo")}</button></p>}
      {state === "undone" && <p class="bxtabf">{S("Undone: everything is as it was.")}</p>}
    </div>
  );
}
// one part of a request with several parts: its number and its own result
function StepCard({ c }) {
  return <div class="bxstepr"><span class="bxstepn" aria-hidden="true">{c.n}</span><div class="grow"><Message m={c.m} /></div></div>;
}
// how Bindex is thinking: the steps, ticked as they are done; folded up under one line when it has finished
function Steps({ m }) {
  const st = m.steps || [];
  if (!st.length) return null;
  const working = !!m.busy || st.some(s => s.state === "doing");
  return (
    <details class="bxsteps" open={working || undefined}>
      <summary>{working ? S("Thinking...") : (m.stepsTitle || S("Thinking..."))}</summary>
      <ol>{st.map((s, i) => (
        <li key={i} class={"bxst " + s.state}><span class="bxsti" aria-hidden="true">{s.state === "done" ? "✓" : s.state === "fail" ? "!" : s.state === "doing" ? <i class="bxspin" /> : "·"}</span><span>{s.t}</span></li>
      ))}</ol>
    </details>
  );
}
const CARDS = { marked: MarkedCard, task: TaskCard, compare: CompareCard, quiz: QuizCard, memory: MemoryCard, choose: ChooseCard, table: TableCard, step: StepCard, radar: RadarCard, organize: OrganizeCard };
function Cards({ m }) {
  const list = [CARDS[m.kind] ? m : null, ...(m.cards || [])].filter(Boolean);
  return list.map((c, i) => { const C = CARDS[c.kind]; return C ? <C key={i} c={c} /> : null; });
}

function Message({ m }) {
  if (m.role === "me") return <div class="bxu">{m.text}</div>;
  return (
    <div class="bxm">
      {m.understood ? <p class="bxgot"><Icon n="sparkle" size={12} />{m.understood}</p> : null}
      <Steps m={m} />
      {m.kind === "report" && m.rep ? <ReportCard m={m} /> : null}
      {m.kind === "summary" && m.doc ? <div class="bxdoc"><Icon n="file" size={14} />{m.doc.f.name}<small>{_t("{0} pages", m.doc.pages)}</small></div> : null}
      {m.kind !== "report" && m.text ? <Rich text={m.text} hits={m.hits} terms={m.terms} /> : null}
      {m.extract && m.extract.length > 0 && (
        <div class="bxext">
          {m.extract.map((x, i) => (
            <blockquote key={i}>{x.s}{m.hits && x.i != null && m.hits[x.i] ? <button class="bxcite" onClick={() => { const h = m.hits[x.i]; go({ b: h.b, f: h.f, p: h.p, q: firstTerm(h, m.terms) }); }}>{x.i + 1}</button> : null}</blockquote>
          ))}
        </div>
      )}
      {m.keyFacts && m.keyFacts.length > 0 && <div class="bxkf">{m.keyFacts.map((k, i) => <div key={i}><b>{k.l}</b><span>{k.v}</span></div>)}</div>}
      <Cards m={m} />
      {m.aiOffer ? <AiOffer /> : null}
      {m.warn ? <p class="bxwarn" role="note"><Icon n="info" size={13} />{m.warn}</p> : null}
      {m.kind === "help" && <Help />}
      {m.kind === "answer" || m.kind === "summary" ? <Sources hits={m.hits} text={m.text} terms={m.terms} /> : null}
      {m.stopped && <p class="bxnote">{_t("Stopped.")}</p>}
      {!m.busy && (m.text || (m.extract && m.extract.length)) && m.kind !== "help" ? (
        <div class="bxacts"><button class="bxmini" onClick={() => copyAnswer(m)} title={_t("Copy the answer")}><Icon n="copy" size={13} />{_t("Copy")}</button></div>
      ) : null}
      {m.busy ? <Busy text={m.busy} /> : null}
    </div>
  );
}

// the examples in the language of the window, or (in an answer) in the language Bindex is speaking
const examples = (t = _t) => [t("Review my documents and tell me what matters"), t("Organise my library with clear names"), t("Make a report of the deadlines in this book"), t("Everyone with their email and phone"), t("Summarise this document")];

function Help() {
  return (
    <div class="bxhelp">
      <ul>
        <li>{S("Answer questions about your documents, with the page each answer comes from.")}</li>
        <li>{S("Make reports: deadlines, people and contacts, amounts, tables, personal data... for one book or all of them, and only the dates you say.")}</li>
        <li>{S("Summarise the document you have open.")}</li>
        <li>{S("Find where a name, a word or a number is.")}</li>
      </ul>
      <div class="bxtry">{examples(S).map(e => <button key={e} onClick={() => send(e)}>{e}</button>)}</div>
    </div>
  );
}

// the free AI in the cloud, asked for once (what is sent is said first)
async function askCloud() {
  const yes = await confirm(_t("Use the free AI in the cloud?"), _t("This device has no AI of its own. Bindex can use a free AI in the cloud (open models run by Cloudflare) to understand your questions and answer like an assistant. Only your question and the passages of your documents it needs are sent, through BindLens's helper; nothing is kept, and Cloudflare does not use them to train models. You can turn it off in Settings."));
  if (yes) allowCloud(true);
}
// under an answer that did not go well: the same offer, where it is needed
function AiOffer() {
  if (brain.value.state !== "cloud-offer") return null;
  return <div class="bxoffer"><Icon n="sparkle" size={13} /><span>{_t("With the free AI, Bindex understands any sentence.")}</span><button class="bxlink" onClick={askCloud}>{_t("Turn on the AI")}</button></div>;
}
// ---- what the AI of this computer is doing
function BrainLine() {
  const b = brain.value;
  const pct = Math.round((b.progress || 0) * 100);
  if (b.state === "downloading") return <div class="bxbrain"><span>{_t("Downloading the AI to this computer: {0}%", pct)}</span><span class="bxbar"><i style={{ width: pct + "%" }} /></span></div>;
  if (b.state === "loading" || b.state === "checking") return <div class="bxbrain muted">{_t("Getting the AI ready...")}</div>;
  if (b.state === "ready" && b.kind === "cloud") return <div class="bxbrain on"><Icon n="sparkle" size={13} />{_t("AI on, in the cloud (free): only your question and the passages it needs are sent.")}</div>;
  if (b.state === "ready") return <div class="bxbrain on"><Icon n="sparkle" size={13} />{_t("AI on: it runs on this computer")}</div>;
  if (b.state === "cloud-offer") return (
    <div class="bxbrain"><span>{_t("Basic mode. Bindex understands much more with the free AI in the cloud.")}</span>
      <button class="bxlink" onClick={askCloud}>{_t("Turn on the AI")}</button></div>
  );
  if (b.state === "cloud-limit") return <div class="bxbrain muted">{_t("Today's free AI is used up, so I work in basic mode until tomorrow.")}</div>;
  if (b.state === "cloud-failed") return (
    <div class="bxbrain muted"><span>{_t("The AI in the cloud did not answer, so I work in basic mode.")}</span>
      <button class="bxlink" onClick={() => detect()}>{_t("Try again")}</button></div>
  );
  if (b.kind === "chrome" && (b.state === "downloadable" || b.state === "idle")) return (
    <div class="bxbrain"><span>{_t("This browser has an AI that runs on this computer.")}</span>
      <button class="bxlink" onClick={() => prepare({ click: true })}>{_t("Turn it on")}</button></div>
  );
  if (b.state === "offer") return (
    <div class="bxbrain"><span>{_t("Basic mode: I find, answer with the exact sentences and make every report.")}</span>
      <button class="bxlink" onClick={async () => {
        if (await confirm(_t("Add Bindex's AI to this computer?"), _t("A private AI model (about 1.2 GB) is downloaded once into this browser and runs on this computer: your documents never leave it. It needs a recent graphics card. You can take it away in Settings."), { ok: _t("Download") })) prepare({ click: true });
      }}>{_t("Add the AI (1.2 GB)")}</button></div>
  );
  if (b.state === "failed") return <div class="bxbrain muted">{_t("The AI could not start here, so I work in basic mode.")}</div>;
  return <div class="bxbrain muted">{_t("Basic mode: I find, answer with the exact sentences and make every report. With Chrome on a computer I also write the answers.")}</div>;
}

function Empty() {
  const r = recent.value;
  return (
    <div class="bxempty">
      <span class="bxbig" dangerouslySetInnerHTML={html(mascotSvg(78))} />
      <h3>{_t("Ask about your documents")}</h3>
      <p>{_t("I answer, make reports and summarise. Every fact comes with its document and page.")}</p>
      {r.length > 0 ? (
        <div class="bxrecent">
          <div class="bxrh"><span>{_t("Recent")}</span><button class="bxlink" onClick={forgetAll}>{_t("Clear all")}</button></div>
          {r.slice(0, 6).map(x => (
            <div class="bxri" key={x.q}>
              <button class="bxrq" onClick={() => send(x.q)}><Icon n="clock" size={14} /><span>{x.q}</span></button>
              <button class="bxrx" aria-label={_t("Remove \"{0}\"", x.q)} title={_t("Remove")} onClick={() => forget(x.q)}><Icon n="close" size={14} /></button>
            </div>
          ))}
        </div>
      ) : (
        <div class="bxtry">{examples().map(e => <button key={e} onClick={() => send(e)}>{e}</button>)}</div>
      )}
      <BrainLine />
    </div>
  );
}

function scopeLabel() {
  const s = scopeSel.value;
  if (s === "auto") return view.value === "book" && currentBook.value ? currentBook.value.name : _t("All books");
  const pl = placeOf(s);
  return pl.kind === "all" ? _t("All books") : pl.label.replace(/^[^:]+:\s*/, "");
}
function scopeMenu(e) {
  const b = view.value === "book" && currentBook.value, f = b && currentFile.value;
  openMenu(e, [
    { title: _t("Where Bindex looks") },
    f && { label: _t("This document"), icon: "file", run: () => { scopeSel.value = "doc"; } },
    b && { label: _t("This book ({0})", b.name), icon: "book", run: () => { scopeSel.value = "book"; } },
    { label: _t("All books"), icon: "home", run: () => { scopeSel.value = "all"; } },
    { label: _t("The open book, or all books"), icon: "sparkle", run: () => { scopeSel.value = "auto"; } },
  ].filter(Boolean));
}

const IcMin = () => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>;
const IcUp = () => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3.5M3.8 7.5 8 3.3l4.2 4.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>;
const IcLock = () => <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="2.2" y="5.2" width="7.6" height="5.6" rx="1.4" fill="currentColor" /><path d="M3.9 5.2V3.9a2.1 2.1 0 0 1 4.2 0v1.3" fill="none" stroke="currentColor" stroke-width="1.3" /></svg>;

// ---- the window
function BindexWindow() {
  const [text, setText] = useState("");
  const body = useRef(null), input = useRef(null);
  const head = useRef(mascotSvg(28));
  const msgs = chat.value;
  const busy = msgs.some(m => m.busy);
  // on a phone, the window stays above the keyboard
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => { const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop); document.documentElement.style.setProperty("--bxkb", kb > 60 ? kb + "px" : "0px"); };
    vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit); fit();
    return () => { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); document.documentElement.style.removeProperty("--bxkb"); };
  }, []);
  useEffect(() => {
    input.current?.focus();
    (async () => {
      const b = brain.value.state === "checking" ? await detect() : brain.value;
      if ((b.kind === "chrome" && b.state === "idle") || (b.kind === "webllm" && b.state === "idle")) prepare();
      // the index gets ready while you write: only what is already read, nothing is downloaded for it
      try { warmUp(placeOf(scopeSel.value).list); } catch (e) {}
      import("../bindex/intent.js").catch(() => {});       // the understanding is ready before the first request
    })();
  }, []);
  useEffect(() => { const el = body.current; if (el) el.scrollTop = el.scrollHeight; }, [msgs]);
  const submit = (e) => { e && e.preventDefault(); const t = text.trim(); if (!t || busy) return; setText(""); if (input.current) input.current.style.height = "auto"; send(t); };
  const minimise = () => { bindexOpen.value = false; };
  const close = () => { stop(); chat.value = []; lastPlan = null; bindexOpen.value = false; };
  return (
    <div class="bxwin" role="dialog" aria-label="Bindex" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); minimise(); } }}>
      <div class="bxhead">
        <span class="bxhm" dangerouslySetInnerHTML={html(head.current)} />
        <b>Bindex</b>
        <span class="grow" />
        {msgs.length > 0 && <button class="bxib" title={_t("New conversation")} aria-label={_t("New conversation")} onClick={() => { stop(); chat.value = []; lastPlan = null; }}><Icon n="edit" size={16} /></button>}
        <button class="bxib" title={_t("Minimise")} aria-label={_t("Minimise")} onClick={minimise}><IcMin /></button>
        <button class="bxib" title={_t("Close")} aria-label={_t("Close")} onClick={close}><Icon n="close" size={16} /></button>
      </div>
      {brain.value.state === "downloading" && <span class="bxtopbar"><i style={{ width: Math.round((brain.value.progress || 0) * 100) + "%" }} /></span>}
      <div class="bxbody" ref={body}>
        {msgs.length ? msgs.map(m => <Message key={m.id} m={m} />) : <Empty />}
      </div>
      <form class="bxcomp" onSubmit={submit}>
        <div class="bxfield">
          <button type="button" class="bxib" title={_t("Where Bindex looks")} aria-label={_t("Where Bindex looks")} onClick={scopeMenu}><Icon n="plus" size={18} /></button>
          <textarea ref={input} rows={1} value={text} placeholder={msgs.length ? _t("Ask a follow-up...") : _t("Ask Bindex...")} aria-label={_t("Ask Bindex")}
            onInput={(e) => { setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = Math.min(112, e.target.scrollHeight) + "px"; }}
            onKeyDown={(e) => { if (enterKey(e) && !e.shiftKey) submit(e); }} />
          {busy ? <button type="button" class="bxsend stop" title={_t("Stop")} aria-label={_t("Stop")} onClick={stop}><span class="bxsq" /></button>
            : <button type="submit" class="bxsend" disabled={!text.trim()} title={_t("Send")} aria-label={_t("Send")}><IcUp /></button>}
        </div>
        <div class="bxfoot"><IcLock /><span>{brain.value.kind === "cloud" && brain.value.state === "ready" ? _t("With the AI in the cloud") : _t("On this computer")}</span><span aria-hidden="true">·</span>
          <button type="button" class="bxscope" onClick={scopeMenu}>{scopeLabel()}<Icon n="down" size={12} /></button></div>
      </form>
    </div>
  );
}

export function Bindex() {
  if (settings.value.bindexOff) return null;
  return bindexOpen.value ? <BindexWindow /> : <BindexButton />;
}
