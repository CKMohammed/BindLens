// BindLens Pro - the small helper on Cloudflare (api.bindlens.com) that asks Dodo Payments about a customer's purchase.
// The app has no server of its own; this is the one piece that must keep a secret: the Dodo API key, set in Cloudflare
// as the secret DODO_API_KEY (DODO_TEST_KEY for the test shop). It is never sent anywhere but to Dodo.
//
// It answers three questions, and only about the person asking:
//   POST /find    {provider: "google"|"microsoft", token}   -> the licence bought with this account's email
//   POST /status  {key, key_id}                             -> the subscription behind a licence (plan, next payment...)
//   POST /portal  {key, key_id} | {provider, token}         -> a link to Dodo's customer portal (card, invoices, cancel)
// Who is asking is proved by their own Google or Microsoft sign-in (checked with Google / Microsoft), or by the
// licence key itself (only its owner has it). Add "test": true to ask the test shop.

const ORIGINS = ["https://bindlens.com", "https://www.bindlens.com", "http://localhost:5197", "http://localhost:5198"];

const json = (obj, status, origin) => new Response(JSON.stringify(obj), {
  status: status || 200,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
  },
});

// a few requests a minute from one address is plenty for a person (this copy of the helper only - a gentle brake)
const hits = new Map();
function tooMany(ip) {
  const now = Date.now(), w = hits.get(ip) || [];
  const recent = w.filter(t => now - t < 60000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > 30;
}

function dodo(env, test) {
  const key = test ? env.DODO_TEST_KEY : env.DODO_API_KEY;
  if (!key) return null;
  const base = test ? "https://test.dodopayments.com" : "https://live.dodopayments.com";
  return async (path, opts = {}) => {
    const r = await fetch(base + path, { ...opts, headers: { Authorization: "Bearer " + key, Accept: "application/json", ...(opts.headers || {}) } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error("dodo " + r.status); e.status = r.status; e.body = j; throw e; }
    return j;
  };
}

// the email of the person signed in to BindLens: their Google or Microsoft token, checked by Google or Microsoft
async function whoIs(env, provider, token) {
  if (!token || typeof token !== "string" || token.length > 5000) return "";
  if (provider === "google") {
    // the token must be one Google gave to BindLens (not to another app)
    const ti = await fetch("https://oauth2.googleapis.com/tokeninfo?access_token=" + encodeURIComponent(token));
    if (!ti.ok) return "";
    const t = await ti.json();
    if (env.GOOGLE_CLIENT_ID && t.aud !== env.GOOGLE_CLIENT_ID && t.azp !== env.GOOGLE_CLIENT_ID) return "";
    const r = await fetch("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", { headers: { Authorization: "Bearer " + token } });
    if (!r.ok) return "";
    const j = await r.json();
    return String((j.user && j.user.emailAddress) || "").trim().toLowerCase();
  }
  if (provider === "microsoft") {
    const r = await fetch("https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName", { headers: { Authorization: "Bearer " + token } });
    if (!r.ok) return "";
    const j = await r.json();
    return String(j.mail || j.userPrincipalName || "").trim().toLowerCase();
  }
  return "";
}

function subOut(s) {
  if (!s) return null;
  return {
    status: s.status,
    next: s.next_billing_date || null,
    cancelAtEnd: !!s.cancel_at_next_billing_date,
    cancelledAt: s.cancelled_at || null,
    every: s.payment_frequency_interval || "Month",
    everyN: s.payment_frequency_count || 1,
    amount: typeof s.recurring_pre_tax_amount === "number" ? s.recurring_pre_tax_amount : null,
    taxIncluded: !!s.tax_inclusive,
    currency: s.currency || "EUR",
    product: s.product_id || "",
    productName: s.product_name || "",
    since: s.created_at || null,
  };
}

function keyOut(k) {
  return { key: k.key, id: k.id, product: k.product_id, status: k.status, limit: k.activations_limit ?? null,
    used: k.instances_count ?? 0, expires: k.expires_at || null, subscription: k.subscription_id || null, customer: k.customer_id, business: k.business_id };
}

// every licence of the customers with this email, the best first (active, then newest)
async function licencesOf(api, email) {
  const cs = await api("/customers?page_size=100&email=" + encodeURIComponent(email));
  const mine = (cs.items || []).filter(c => String(c.email || "").trim().toLowerCase() === email);
  const out = [];
  for (const c of mine) {
    const ks = await api("/license_keys?page_size=100&customer_id=" + encodeURIComponent(c.customer_id));
    for (const k of ks.items || []) out.push(k);
  }
  out.sort((a, b) => (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1) || String(b.created_at).localeCompare(String(a.created_at)));
  return { customers: mine, keys: out };
}

async function subOf(api, k) {
  if (!k || !k.subscription_id) return null;
  try { return subOut(await api("/subscriptions/" + encodeURIComponent(k.subscription_id))); } catch (e) { return null; }
}

// the licence behind a key, if the key is really its own (the key is the proof)
async function byKey(api, key, keyId) {
  if (!key || !keyId || typeof key !== "string" || typeof keyId !== "string" || keyId.length > 100) return null;
  const k = await api("/license_keys/" + encodeURIComponent(keyId)).catch(() => null);
  if (!k || k.key !== key.trim()) return null;
  return k;
}

// ---- Bindex in the cloud (only when the device has no AI of its own, and the person allowed it): the question and the
// passages of their documents that Bindex picked go to Claude (Anthropic) and the answer comes back, word by word.
// Nothing is kept here. Only BindLens users (their Google / Microsoft sign-in, or their licence key) can ask.
const BX_MODEL = "claude-haiku-5-5";
const who = new Map();     // proof -> {id, at}: so a question does not ask Google (or Dodo) every time
const per = new Map();     // user -> times of their last questions
async function bxWho(env, body) {
  const proof = body.token ? "t:" + body.token : body.key ? "k:" + body.key + ":" + body.key_id : "";
  if (!proof || proof.length > 5200) return "";
  const c = who.get(proof);
  if (c && Date.now() - c.at < 10 * 60000) return c.id;
  let id = "";
  if (body.token) id = await whoIs(env, body.provider, body.token);
  else { const api = dodo(env, false); const k = api ? await byKey(api, body.key, body.key_id) : null; id = k && k.status === "active" ? "licence:" + k.id : ""; }
  if (id) { who.set(proof, { id, at: Date.now() }); if (who.size > 3000) who.clear(); }
  return id;
}
function bxTooMany(id) {
  const now = Date.now(), w = (per.get(id) || []).filter(t => now - t < 3600000);
  w.push(now); per.set(id, w); if (per.size > 5000) per.clear();
  return w.length > 150;   // 150 calls an hour for one person: far more than anyone asks
}
async function bindex(env, body, origin) {
  if (!env.ANTHROPIC_API_KEY) return json({ error: "not ready" }, 503, origin);
  const id = await bxWho(env, body);
  if (!id) return json({ error: "sign in again" }, 401, origin);
  if (bxTooMany(id)) return json({ error: "slow down" }, 429, origin);
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const size = JSON.stringify(messages).length, tools = Array.isArray(body.tools) ? body.tools.slice(0, 8) : undefined;
  if (!messages.length || size > 200000 || (tools && JSON.stringify(tools).length > 16000)) return json({ error: "bad request" }, 400, origin);
  const req = { model: env.BINDEX_MODEL || BX_MODEL, max_tokens: Math.min(1500, Math.max(64, body.max_tokens | 0 || 700)),
    system: String(body.system || "").slice(0, 8000), messages, stream: true };
  if (tools && tools.length) { req.tools = tools; if (body.tool_choice && typeof body.tool_choice === "object") req.tool_choice = body.tool_choice; }
  const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", body: JSON.stringify(req),
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" } });
  if (!r.ok || !r.body) return json({ error: "ai did not answer", status: r.status }, r.status === 429 || r.status === 529 ? 503 : 502, origin);
  // Claude's own events, as they come (text, tool calls, the end)
  return new Response(r.body, { status: 200, headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": origin, "Vary": "Origin", "X-Content-Type-Options": "nosniff" } });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const o = req.headers.get("Origin") || "";
    const origin = ORIGINS.includes(o) ? o : ORIGINS[0];
    if (req.method === "OPTIONS") return json({}, 204, origin);
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/health"))
      return json({ ok: true, live: !!env.DODO_API_KEY, test: !!env.DODO_TEST_KEY, bindex: !!env.ANTHROPIC_API_KEY }, 200, origin);
    if (req.method !== "POST") return json({ error: "not found" }, 404, origin);
    if (tooMany(req.headers.get("CF-Connecting-IP") || "?")) return json({ error: "slow down" }, 429, origin);
    let body = {};
    try { body = await req.json(); } catch (e) { return json({ error: "bad request" }, 400, origin); }
    if (url.pathname === "/bindex") {
      try { return await bindex(env, body, origin); } catch (e) { return json({ error: "ai did not answer" }, 502, origin); }
    }
    const api = dodo(env, !!body.test);
    if (!api) return json({ error: "not ready" }, 503, origin);
    try {
      if (url.pathname === "/find") {
        const email = await whoIs(env, body.provider, body.token);
        if (!email) return json({ error: "sign in again" }, 401, origin);
        const { keys } = await licencesOf(api, email);
        const best = keys[0] || null;
        return json({ email, found: !!best, licence: best ? keyOut(best) : null, sub: await subOf(api, best),
          others: keys.slice(1, 6).map(keyOut).map(k => ({ ...k, key: undefined })) }, 200, origin);
      }
      if (url.pathname === "/status") {
        const k = await byKey(api, body.key, body.key_id);
        if (!k) return json({ error: "unknown licence" }, 404, origin);
        return json({ licence: { ...keyOut(k), key: undefined }, sub: await subOf(api, k) }, 200, origin);
      }
      if (url.pathname === "/portal") {
        let customer = "";
        if (body.key) { const k = await byKey(api, body.key, body.key_id); customer = k ? k.customer_id : ""; }
        else {
          const email = await whoIs(env, body.provider, body.token);
          if (email) { const { customers } = await licencesOf(api, email); customer = customers[0] ? customers[0].customer_id : ""; }
        }
        if (!customer) return json({ error: "no purchase" }, 404, origin);
        const back = "https://bindlens.com/app/";
        const s = await api("/customers/" + encodeURIComponent(customer) + "/customer-portal/session?return_url=" + encodeURIComponent(back), { method: "POST" });
        return json({ link: s.link }, 200, origin);
      }
      return json({ error: "not found" }, 404, origin);
    } catch (e) {
      return json({ error: "dodo did not answer", status: e.status || 0 }, 502, origin);
    }
  },
};
