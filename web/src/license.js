// BindLens Pro: 7 days to try everything, then a licence (Dodo Payments) or a gift code. Without one you can still
// open your books, read and see your marks. No server of ours: the licence is checked with Dodo Payments itself,
// and a gift code carries its own signature (made with a private key only its owner has).
import { effect } from "@preact/signals";
import nacl from "tweetnacl";
import { settings, setSetting, store, phase, panel, tool, toast } from "./state.js";
import { _t } from "./i18n.js";

export const TRIAL_DAYS = 7;
// the payment links of each plan (Dodo Payments) - set when the shop is open; product: its Dodo product ids (month, year)
export const PLANS = [
  { id: "pro", size: "", devices: 2, month: 7, year: 70, buyMonth: "https://checkout.dodopayments.com/buy/pdt_0NsxIRiRnavCzL4EQpClc?quantity=1", buyYear: "https://checkout.dodopayments.com/buy/pdt_0NsxIR97iSSKTSSfY2Bt0?quantity=1",
    testMonth: "https://test.checkout.dodopayments.com/buy/pdt_0NsxAJgiJDl0OrD1T9VWM?quantity=1",
    testYear: "https://test.checkout.dodopayments.com/buy/pdt_0NsxBATdzpqAUZ7LzLhUT?quantity=1",
    product: ["pdt_0NsxAJgiJDl0OrD1T9VWM", "pdt_0NsxBATdzpqAUZ7LzLhUT", "pdt_0NsxIRiRnavCzL4EQpClc", "pdt_0NsxIR97iSSKTSSfY2Bt0"] },
  { id: "inst-s", size: "S", devices: 10, month: 30, year: 300, buyMonth: "https://checkout.dodopayments.com/buy/pdt_0NsxIQJvDTcUXCqvukfCO?quantity=1", buyYear: "", inst: true,
    testMonth: "https://test.checkout.dodopayments.com/buy/pdt_0NsxDnLzzqPFXQRKG9HTJ?quantity=1", product: ["pdt_0NsxDnLzzqPFXQRKG9HTJ", "pdt_0NsxIQJvDTcUXCqvukfCO"] },
  { id: "inst-m", size: "M", devices: 25, month: 65, year: 650, buyMonth: "https://checkout.dodopayments.com/buy/pdt_0NsxIPXq6fwYmH8AFNoQB?quantity=1", buyYear: "", inst: true,
    testMonth: "https://test.checkout.dodopayments.com/buy/pdt_0NsxErEu1P3NGXNDexCuo?quantity=1", product: ["pdt_0NsxErEu1P3NGXNDexCuo", "pdt_0NsxIPXq6fwYmH8AFNoQB"] },
  { id: "inst-l", size: "L", devices: 50, month: 110, year: 1100, buyMonth: "https://checkout.dodopayments.com/buy/pdt_0NsxIOfDKfcvCauzepRiY?quantity=1", buyYear: "", inst: true,
    testMonth: "https://test.checkout.dodopayments.com/buy/pdt_0NsxFJdYH7jldyYOcxpJA?quantity=1", product: ["pdt_0NsxFJdYH7jldyYOcxpJA", "pdt_0NsxIOfDKfcvCauzepRiY"] },
];
// 1.0: the shop in TEST mode (Dodo's test cards, no real money) only on a browser that opened BindLens with ?shoptest=1
// (?shoptest=0 turns it off). Everyone else: nothing changes until the live links are in.
export const SHOP_TEST = (() => {
  try {
    const q = new URLSearchParams(location.search).get("shoptest");
    if (q === "1") localStorage.setItem("bl-shop-test", "1");
    if (q === "0") localStorage.removeItem("bl-shop-test");
    return localStorage.getItem("bl-shop-test") === "1";
  } catch (e) { return false; }
})();
// the link to pay a plan: monthly or yearly (institutions: monthly for now)
export const linkOf = (p, yearly) => SHOP_TEST ? (yearly && p.testYear ? p.testYear : p.testMonth || "") : !LIVE ? "" : (yearly && p.buyYear ? p.buyYear : p.buyMonth || "");
export const hasYear = (p) => !!(SHOP_TEST ? p.testYear : p.buyYear);
// the public key of the gift codes (its private key stays on its owner's computer); empty = no codes yet
export const GIFT_PUBLIC_KEY = "XlQdf3mV59YNOTW6h1O1ecwjjgtU-mmHQqZ2I4JGM1E";
// 1.0: Dodo Payments (Lemon Squeezy closed). Its licence calls are public: no secret key in the app
const API = SHOP_TEST ? "https://test.dodopayments.com/licenses/" : "https://live.dodopayments.com/licenses/";
// what a licence is needed for, once the 7 days are over (reading, finding and seeing your marks stay free)
const PAID_PANELS = new Set(["reports", "scan", "signature", "write", "addpages", "sheetedit"]);
const FREE_TOOLS = new Set(["select", "hand", "pan", "read"]);

const day = 86400000;
const email = () => ((store.value && store.value.user && store.value.user.email) || "").trim().toLowerCase();

// until the shop is open nobody is stopped, and the 7 days have not started
// 1.0: the live links are in; the shop opens for everyone when Dodo has verified the account (LIVE = true)
export const LIVE = false;
export const SHOP_OPEN = SHOP_TEST || (LIVE && PLANS.some(p => p.buyMonth || p.buyYear));

export function trialLeft() {
  const t = settings.value.trialStart;
  if (!t) return TRIAL_DAYS;
  return Math.max(0, TRIAL_DAYS - Math.floor((Date.now() - t) / day));
}

function b64u(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}

// a gift code: BL1.<data>.<signature> - data {e: email, x: "2027-10-31" or "", p: "pro" | "inst"}
export function readGift(code) {
  try {
    if (!GIFT_PUBLIC_KEY || !code) return null;
    const [v, d, s] = String(code).trim().split(".");
    if (v !== "BL1" || !d || !s) return null;
    const data = b64u(d);
    if (!nacl.sign.detached.verify(data, b64u(s), b64u(GIFT_PUBLIC_KEY))) return null;
    const g = JSON.parse(new TextDecoder().decode(data));
    return { email: String(g.e || "").toLowerCase(), until: g.x || "", plan: g.p === "inst" ? "inst" : "pro" };
  } catch (e) { return null; }
}

function giftOk(g) { return g && (!g.email || g.email === email()) && (!g.until || Date.parse(g.until + "T23:59:59") > Date.now()); }

function licOk(L) {
  if (!L || !L.key || L.status !== "active") return false;
  if (L.email && email() && L.email !== email()) return false;              // a licence is for its own account
  if (L.expires && Date.parse(L.expires) < Date.now()) return false;
  return Date.now() - (L.checked || 0) < 21 * day;                          // checked again at least every 3 weeks
}

// "demo" (the example library) | "pro" | "inst" | "trial" | "free"
export function plan() {
  const s = store.value;
  if (!s || s.kind === "demo") return "demo";
  if (!SHOP_OPEN) return "trial";
  const L = settings.value.license;
  if (licOk(L)) return L.inst ? "inst" : "pro";
  const g = readGift(settings.value.gift);
  if (giftOk(g)) return g.plan;
  return trialLeft() > 0 ? "trial" : "free";
}
export const paidOk = () => plan() !== "free";
export const instOk = () => ["demo", "trial", "inst"].includes(plan());

// a Pro feature: true when it can be used, otherwise the licence window opens
export function need(why) {
  if (paidOk()) return true;
  panel.value = { type: "license", why: why || "" };
  return false;
}
export function needPanel(type) { return !PAID_PANELS.has(type) || paidOk(); }

async function call(what, body) {
  const r = await fetch(API + what, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  return { ...j, __status: r.status };
}

function instanceName() {
  const ua = navigator.userAgent || "";
  const dev = /Android|iPhone|iPad/i.test(ua) ? (/iPad/i.test(ua) ? "tablet" : "phone") : "computer";
  return "BindLens Web · " + dev;
}

// which plan a product is: by its id in PLANS, else by its name
function planOf(productId, name) {
  const p = PLANS.find(x => (x.product || []).includes(productId));
  if (p) return p;
  return /instituci|institution/i.test(name || "") ? PLANS.find(x => x.inst) : PLANS[0];
}

// "Activate": the key bought in the shop - for this account, on this device (a licence has room for 2, 10, 25 or 50)
export async function activate(key) {
  key = String(key || "").trim();
  if (!key) return { ok: false, msg: _t("Paste the licence key from your email.") };
  let j;
  try { j = await call("activate", { license_key: key, name: instanceName() }); }
  catch (e) { return { ok: false, msg: _t("No connection. Try again in a moment.") }; }
  if (!j.id) {
    return { ok: false, msg: j.__status === 422 ? _t("This licence is already used on all its devices. Free one in \"My licence\" on another device, or choose a plan with more devices.") : _t("This key is not valid.") };
  }
  const em = String((j.customer && j.customer.email) || "").toLowerCase();
  if (em && email() && em !== email()) {
    try { await call("deactivate", { license_key: key, license_key_instance_id: j.id }); } catch (e) {}
    return { ok: false, msg: _t("This licence belongs to another account. Sign in with the email you used to pay.") };
  }
  const prod = j.product || {};
  const pl = planOf(prod.product_id, prod.name);
  setSetting("license", { key, instance: j.id, email: em, status: "active", expires: "", limit: pl ? pl.devices : 0, used: 0,
    name: prod.name || "BindLens Pro", inst: !!(pl && pl.inst), checked: Date.now() });
  return { ok: true, msg: _t("Thank you! BindLens Pro is on.") };
}

export async function release() {
  const L = settings.value.license;
  if (!L) return;
  try { await call("deactivate", { license_key: L.key, license_key_instance_id: L.instance }); } catch (e) {}
  setSetting("license", null);
}

async function recheck() {
  const L = settings.value.license;
  if (!L || !L.key || Date.now() - (L.checked || 0) < 3 * day) return;
  try {
    const j = await call("validate", { license_key: L.key, license_key_instance_id: L.instance || undefined });
    if (j && typeof j.valid === "boolean") setSetting("license", { ...L, status: j.valid ? "active" : "inactive", checked: Date.now() });
  } catch (e) { /* offline: the last check stands for 3 weeks */ }
}

// the 7 days start the first time you open your own library; a quiet reminder in the last days
let started = false;
effect(() => {
  if (phase.value !== "ready" || started) return;
  const s = store.value;
  if (!s || s.kind === "demo") return;
  started = true;
  setTimeout(() => {
    if (!SHOP_OPEN) return;
    if (!settings.value.trialStart) setSetting("trialStart", Date.now());
    recheck();
    const p = plan(), left = trialLeft();
    const k = "bl-trial-note-" + new Date().toISOString().slice(0, 10);
    let seen = false;
    try { seen = !!localStorage.getItem(k); localStorage.setItem(k, "1"); } catch (e) {}
    if (!seen && p === "trial" && left <= 3) toast(_t("Your BindLens Pro trial: {0} days left. See plans in \"My licence\".", left));
    if (!seen && p === "free") toast(_t("Your 7 days are over: you can still read. BindLens Pro unlocks everything again."));
  }, 1500);
});

// the Pro tools (highlighter, pen, text, stamps, signature, changing the text...) once the 7 days are over
effect(() => {
  const t = tool.value;
  if (FREE_TOOLS.has(t) || phase.value !== "ready") return;
  if (!paidOk()) { setTimeout(() => { tool.value = "select"; need("tools"); }, 0); }
});

// your institution's name, logo and colours: in the institution plans (and while trying)
globalThis.__blInstOk = instOk;
