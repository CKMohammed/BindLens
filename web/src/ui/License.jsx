// "My licence": what you have, clearly - your plan, its state, the next payment, whether it renews by itself - and
// one button to manage it (card, invoices, cancel). Without a plan: the plans, and "I already paid" (found by your
// account). A licence key or a gift code can still be typed, folded away below.
import { Fragment } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Dialog } from "./dialogs.jsx";
import { Icon } from "./icons.jsx";
import { panel, settings, setSetting, store, toast } from "../state.js";
import { PLANS, plan, trialLeft, activate, release, readGift, GIFT_PUBLIC_KEY, hasYear, SHOP_TEST, SHOP_OPEN,
  checkoutUrl, findMine, refreshSub, manageSubscription } from "../license.js";
import { _t, loc } from "../i18n.js";

const day = (d) => { try { return new Date(d).toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric" }); } catch (e) { return ""; } };
const money = (cents, cur) => { try { return new Intl.NumberFormat(loc, { style: "currency", currency: cur || "EUR", minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100); } catch (e) { return (cents / 100) + " " + (cur || "€"); } };
const idOf = (url) => (String(url || "").match(/pdt_[A-Za-z0-9]+/) || [""])[0];
// which plan, and monthly or yearly, a product is
function planInfo(L) {
  const pid = L.product || "";
  for (const p of PLANS) {
    if ([p.buyYear, p.testYear].some(u => idOf(u) && idOf(u) === pid)) return { p, yearly: true };
    if ([p.buyMonth, p.testMonth].some(u => idOf(u) && idOf(u) === pid) || (p.product || []).includes(pid)) return { p, yearly: false };
  }
  const p = PLANS.find(x => x.id === L.plan) || (L.inst ? PLANS.find(x => x.inst) : PLANS[0]);
  return { p, yearly: false };
}

function SubCard({ L, onFree }) {
  const [busy, setBusy] = useState(false);
  const { p, yearly } = planInfo(L);
  const s = L.sub || null;
  const name = p && p.inst ? _t("Institution {0}", p.size) : _t("Individual");
  const yr = s ? s.every === "Year" : yearly;
  const price = s && s.amount != null ? money(s.amount, s.currency) : p ? (yr ? p.year : p.month) + " €" : "";
  const st = s ? s.status : "active";
  const ending = s && (s.cancelAtEnd || st === "cancelled");
  const [tone, state] = st === "active" && !ending ? ["ok", _t("Active")]
    : ending && st !== "expired" ? ["warn", _t("Ends on {0}", day(s.next))]
    : st === "on_hold" || st === "past_due" || st === "failed" ? ["bad", _t("Payment problem")]
    : st === "paused" ? ["warn", _t("Paused")] : st === "expired" ? ["bad", _t("Ended")] : ["ok", _t("Active")];
  const rows = [
    [_t("Price"), price ? price + (yr ? _t("/year") : _t("/month")) + (s && s.taxIncluded === false ? " " + _t("+ VAT") : "") : ""],
    s && s.next && !ending ? [_t("Next payment"), day(s.next)] : null,
    [_t("Renews by itself"), s ? (ending ? _t("No - it ends on {0}", day(s.next)) : _t("Yes, until you cancel")) : _t("Yes, until you cancel")],
    [_t("Account"), L.email || ""],
    [_t("Devices"), _t("Up to {0}", L.limit || (p && p.devices) || 2)],
    L.since ? [_t("Since"), day(L.since)] : null,
  ].filter(r => r && r[1]);
  const manage = async () => { setBusy(true); try { await manageSubscription(); } finally { setBusy(false); } };
  return (
    <div class="subcard">
      <div class="subtop">
        <span class="subbadge"><Icon n="star" size={13} />PRO</span>
        <b class="grow">BindLens Pro · {name}</b>
        <span class={"substate " + tone}>{state}</span>
      </div>
      {(st === "on_hold" || st === "past_due" || st === "failed") && <p class="small" style={{ margin: "4px 0 8px" }}>{_t("The last payment did not go through. Update your card in \"Manage subscription\" to keep BindLens Pro.")}</p>}
      <dl class="subgrid">{rows.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
      <div class="row wrap" style={{ gap: 8, marginTop: 12 }}>
        <button class="btn" disabled={busy} onClick={manage}><Icon n="money" size={16} />{busy ? _t("Opening...") : _t("Manage subscription")}</button>
        <span class="grow" />
        <button class="btn plain small" onClick={onFree}>{_t("Free this device")}</button>
      </div>
      <p class="tiny muted" style={{ margin: "8px 0 0" }}>{_t("Manage subscription opens Dodo Payments: change your card, download your invoices, cancel or turn renewal back on.")}</p>
    </div>
  );
}

export function License({ why, welcome, note }) {
  const [key, setKey] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(note || "");
  const [yearly, setYearly] = useState(true);
  const [more, setMore] = useState(false);
  const [plans, setPlans] = useState(false);
  const p = plan(), L = settings.value.license, left = trialLeft();
  const close = () => { panel.value = null; };
  const em = (store.value && store.value.user && store.value.user.email) || "";
  const viaKey = (p === "pro" || p === "inst") && L && L.key && L.status === "active";
  const gift = !viaKey && (p === "pro" || p === "inst") ? readGift(settings.value.gift) : null;
  // the newest state of the subscription each time the window opens (quietly; the last one known shows meanwhile)
  useEffect(() => { if (viaKey) refreshSub(false); }, []);
  const buy = (pl) => {
    const url = checkoutUrl(pl, yearly);
    if (!url) { toast(_t("The shop opens very soon.")); return; }
    window.open(url, "_blank", "noopener");
    setMsg(_t("When the payment is done, BindLens Pro turns on here by itself."));
  };
  const status = p === "trial" ? _t("Trial: {0} days left - everything is on.", left) : p === "demo" ? _t("Example library: everything is on.")
    : p === "free" ? _t("Your 7 days are over. You can still open your books, read and see your marks.") : "";
  const doKey = async () => { setBusy("key"); const r = await activate(key); setBusy(""); setMsg(r.msg); if (r.ok) { setKey(""); toast(r.msg, "ok"); } };
  const doFind = async () => {
    setBusy("find");
    const r = await findMine(true);
    setBusy("");
    if (r && r.ok) { setMsg(""); toast(_t("Thank you! BindLens Pro is on."), "ok"); }
    else setMsg((r && r.msg) || _t("It could not be checked now. Try again in a moment, or use the licence key from your email."));
  };
  const doGift = () => {
    const g = readGift(code);
    if (!g) { setMsg(_t("This code is not valid.")); return; }
    if (g.email && g.email !== em.toLowerCase()) { setMsg(_t("This code is for another account.")); return; }
    if (g.until && Date.parse(g.until + "T23:59:59") < Date.now()) { setMsg(_t("This code has expired.")); return; }
    setSetting("gift", code.trim()); setCode(""); setMsg(_t("Thank you! BindLens Pro is on.")); toast(_t("Thank you! BindLens Pro is on."), "ok");
  };
  const free = async () => { await release(); toast(_t("This device is free again.")); };
  const title = (pl) => pl.inst ? _t("Institution {0}", pl.size) : _t("Individual");
  const showPlans = !viaKey && !gift ? true : plans;
  return (
    <Dialog title={_t("My licence")} icon="star" onClose={close} cls="mid">
      {welcome && viaKey && <div class="subwelcome"><b>{_t("Thank you! BindLens Pro is on.")}</b> {_t("Everything is unlocked on this account, on your devices.")}</div>}
      {why && p === "free" && <p style={{ marginTop: 0 }}><b>{_t("This is part of BindLens Pro.")}</b></p>}
      {status && <p class="small muted" style={{ marginTop: 0 }}>{status}</p>}
      {SHOP_TEST && <p class="tiny" style={{ marginTop: -4, color: "#B8860B" }}>TEST MODE · Dodo test cards, no real money</p>}

      {viaKey && <SubCard L={L} onFree={free} />}
      {gift && (
        <div class="subcard">
          <div class="subtop"><span class="subbadge"><Icon n="star" size={13} />PRO</span><b class="grow">{_t("BindLens Pro - a gift")}</b><span class="substate ok">{_t("Active")}</span></div>
          <dl class="subgrid"><dt>{_t("Until")}</dt><dd>{gift.until ? day(gift.until + "T12:00:00") : _t("No end date")}</dd>
            <dt>{_t("Payments")}</dt><dd>{_t("None - nothing renews")}</dd>{em && <><dt>{_t("Account")}</dt><dd>{em}</dd></>}</dl>
        </div>
      )}
      {(viaKey || gift) && <button class="btn plain small" style={{ marginTop: 6 }} onClick={() => setPlans(!plans)}>{plans ? _t("Hide the plans") : _t("See all plans")}</button>}

      {showPlans && <>
        <div class="seg" style={{ display: "inline-flex", margin: "8px 0 10px" }}>
          <button class={!yearly ? "on" : ""} onClick={() => setYearly(false)}>{_t("Monthly")}</button>
          <button class={yearly ? "on" : ""} onClick={() => setYearly(true)}>{_t("Yearly · 2 months free")}</button>
        </div>
        <div class="lic-grid">
          {PLANS.map(pl => {
            const y = yearly && hasYear(pl);
            const mine = viaKey && planInfo(L).p === pl;
            return (
              <div key={pl.id} class={"lic-card" + (pl.inst ? "" : " main")}>
                <b>{title(pl)}</b>
                <span class="tiny muted">{_t("{0} devices", pl.devices)}{pl.inst ? " · " + _t("your logo and colours") : ""}</span>
                <span class="lic-price">{y ? pl.year : pl.month} €<small>{y ? _t("/year") : _t("/month")}</small></span>
                {mine ? <span class="substate ok" style={{ alignSelf: "flex-start" }}>{_t("Your plan")}</span>
                  : <button class={"btn small" + (pl.inst ? " ghost" : "")} onClick={() => buy(pl)}>{_t("Choose")}</button>}
              </div>
            );
          })}
        </div>
        {!viaKey && SHOP_OPEN && store.value && store.value.kind !== "demo" && (
          <div class="row wrap lic-paid">
            <span class="small grow">{_t("Already paid?")} <span class="muted">{_t("BindLens finds your purchase by your account ({0}).", em)}</span></span>
            <button class="btn soft small" disabled={busy === "find"} onClick={doFind}>{busy === "find" ? _t("Checking...") : _t("Find my purchase")}</button>
          </div>
        )}
      </>}

      {!viaKey && <button class="btn plain small lic-more" onClick={() => setMore(!more)}>
        <Icon n={more ? "up" : "down"} size={14} />{_t("I have a licence key or a gift code")}</button>}
      {!viaKey && more && <>
        <div class="lic-row">
          <label class="small muted">{_t("Licence key (in the email from Dodo Payments)")}</label>
          <div class="row" style={{ gap: 8 }}>
            <input class="field grow" value={key} placeholder="XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX" onInput={(e) => setKey(e.target.value)} />
            <button class="btn" disabled={busy === "key" || !key.trim()} onClick={doKey}>{busy === "key" ? _t("Checking...") : _t("Activate")}</button>
          </div>
        </div>
        {GIFT_PUBLIC_KEY && <div class="lic-row">
          <label class="small muted">{_t("Gift code")}</label>
          <div class="row" style={{ gap: 8 }}>
            <input class="field grow" value={code} placeholder="BL1...." onInput={(e) => setCode(e.target.value)} />
            <button class="btn ghost" disabled={!code.trim()} onClick={doGift}>{_t("Use it")}</button>
          </div>
        </div>}
      </>}
      {msg && <p class="small" style={{ marginBottom: 0 }}>{msg}</p>}
      <p class="tiny muted" style={{ marginBottom: 0 }}>{_t("Payments by Dodo Payments, with VAT. Cancel any time. Reading your books is always free.")}
        {" "}<a href="refund.html" target="_blank" rel="noopener">{_t("Refunds and cancelling")}</a></p>
    </Dialog>
  );
}
