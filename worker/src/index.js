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
// passages of their documents that Bindex picked go to an AI model and the answer comes back. Nothing is kept here.
// Free: Workers AI (open models run by Cloudflare), within its free 10,000 Neurons a day - past that it says "free limit"
// and Bindex works without it until the next day (on the Workers Free plan nothing is ever charged).
// Only BindLens users (their Google / Microsoft sign-in, or their licence key) can ask.
// 1.0: the best answers for the fewest Neurons (9,091 in / 27,273 out per million tokens), then two cheap ones if it is busy
const BX_MODELS = ["@cf/google/gemma-4-26b-a4b-it", "@cf/qwen/qwen3-30b-a3b-fp8", "@cf/zai-org/glm-4.7-flash"];
const RERANKERS = ["@cf/baai/bge-reranker-v2-m3", "@cf/baai/bge-reranker-base"];
const EMBEDDERS = ["@cf/google/embeddinggemma-2", "@cf/baai/bge-m3"];
const who = new Map();     // proof -> {id, at}: so a question does not ask Google (or Dodo) every time
const per = new Map();     // user -> times of their last calls
async function bxWho(env, body) {
  // without an account: a small share of the free AI for each connection (the person said yes to it in the app)
  if (body.anon && !body.token && !body.key) return body.ip ? "ip:" + body.ip : "";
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
  const now = Date.now(), w = (per.get(id) || []).filter(t => now - t < 86400000);
  w.push(now); per.set(id, w); if (per.size > 5000) per.clear();
  // a fair share of the free AI: 60 calls an hour and 150 a day for one person (a question is 2-3 calls);
  // without an account, 15 an hour and 40 a day for one connection
  if (id.startsWith("ip:")) return w.filter(t => now - t < 3600000).length > 15 || w.length > 40;
  return w.filter(t => now - t < 3600000).length > 60 || w.length > 150;
}

// the messages as Bindex sends them (Claude's shape) -> the usual chat shape of open models
function toChat(system, messages) {
  const out = system ? [{ role: "system", content: system }] : [];
  for (const m of messages) {
    if (typeof m.content === "string") { out.push({ role: m.role, content: m.content }); continue; }
    const blocks = Array.isArray(m.content) ? m.content : [];
    if (m.role === "assistant") {
      const text = blocks.filter(b => b.type === "text").map(b => b.text).join("\n");
      const calls = blocks.filter(b => b.type === "tool_use").map(b => ({ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input || {}) } }));
      out.push(calls.length ? { role: "assistant", content: text || "", tool_calls: calls } : { role: "assistant", content: text });
    } else {
      for (const b of blocks) {
        if (b.type === "tool_result") out.push({ role: "tool", tool_call_id: b.tool_use_id, content: typeof b.content === "string" ? b.content : JSON.stringify(b.content) });
        else if (b.type === "text") out.push({ role: "user", content: b.text });
      }
    }
  }
  return out;
}
// what the model said -> Claude's shape: {text, calls: [{id, name, input}]}
function fromChat(r) {
  const msg = r && r.choices && r.choices[0] && r.choices[0].message;
  let text = msg ? (msg.content || "") : (typeof r?.response === "string" ? r.response : "");
  const raw = (msg && msg.tool_calls) || r?.tool_calls || [];
  const calls = raw.map((c, i) => {
    const f = c.function || c;
    let input = f.arguments ?? f.parameters ?? {};
    if (typeof input === "string") { try { input = JSON.parse(input); } catch (e) { input = {}; } }
    return { id: c.id || "call_" + i + "_" + Date.now().toString(36), name: f.name, input };
  }).filter(c => c.name);
  text = String(text || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  return { text, calls };
}
// the answer as the same events Claude sends (Bindex reads one kind)
function asEvents(text, calls) {
  const ev = [{ type: "message_start", message: { role: "assistant", content: [] } }];
  let i = 0;
  if (text) {
    ev.push({ type: "content_block_start", index: i, content_block: { type: "text", text: "" } });
    for (let k = 0; k < text.length; k += 400) ev.push({ type: "content_block_delta", index: i, delta: { type: "text_delta", text: text.slice(k, k + 400) } });
    ev.push({ type: "content_block_stop", index: i++ });
  }
  for (const c of calls) {
    ev.push({ type: "content_block_start", index: i, content_block: { type: "tool_use", id: c.id, name: c.name, input: {} } });
    ev.push({ type: "content_block_delta", index: i, delta: { type: "input_json_delta", partial_json: JSON.stringify(c.input || {}) } });
    ev.push({ type: "content_block_stop", index: i++ });
  }
  ev.push({ type: "message_delta", delta: { stop_reason: calls.length ? "tool_use" : "end_turn" } }, { type: "message_stop" });
  return ev.map(e => "event: " + e.type + "\ndata: " + JSON.stringify(e) + "\n\n").join("");
}

async function freeAI(env, req) {
  const tools = req.tools && req.tool_choice?.type !== "none" ? req.tools.map(t => ({ type: "function", function: { name: t.name, description: t.description || "", parameters: t.input_schema || { type: "object", properties: {} } } })) : undefined;
  const one = req.tool_choice?.type === "tool" ? req.tool_choice.name : "";
  const messages = toChat(req.system + (one ? `\n\nAnswer by calling the tool "${one}".` : ""), req.messages);
  const models = env.BINDEX_MODEL ? [env.BINDEX_MODEL, ...BX_MODELS] : BX_MODELS;
  let last = null;
  for (const model of models) {
    try {
      const r = await env.AI.run(model, { messages, tools: one && tools ? tools.filter(t => t.function.name === one) : tools, max_tokens: req.max_tokens, temperature: 0.2 });
      const out = fromChat(r);
      // a plan asked for as a tool, written as plain JSON instead
      if (one && !out.calls.length && out.text) { const m = out.text.match(/\{[\s\S]*\}/); if (m) { try { out.calls = [{ id: "call_0", name: one, input: JSON.parse(m[0]) }]; out.text = ""; } catch (e) {} } }
      if (out.text || out.calls.length) return out;
      last = new Error("empty answer");
    } catch (e) {
      last = e;
      if (/neuron|quota|limit|3036|4006|daily/i.test(String(e && e.message || e))) { const x = new Error("free limit"); x.limit = true; throw x; }
    }
  }
  throw last || new Error("ai did not answer");
}

// 1.0: an answer without tools comes word by word (the model's stream, turned into the same events as above)
async function streamAI(env, req) {
  const messages = toChat(req.system, req.messages);
  const models = env.BINDEX_MODEL ? [env.BINDEX_MODEL, ...BX_MODELS] : BX_MODELS;
  let last = null;
  for (const model of models) {
    let src;
    try { src = await env.AI.run(model, { messages, max_tokens: req.max_tokens, temperature: 0.2, stream: true }); }
    catch (e) {
      last = e;
      if (/neuron|quota|limit|3036|4006|daily/i.test(String(e && e.message || e))) { const x = new Error("free limit"); x.limit = true; throw x; }
      continue;
    }
    if (!src || typeof src.getReader !== "function") { last = new Error("no stream"); continue; }
    const enc = new TextEncoder(), dec = new TextDecoder();
    const ev = (type, data) => enc.encode("event: " + type + "\ndata: " + JSON.stringify({ type, ...data }) + "\n\n");
    let buf = "", think = false, started = false;
    const out = new ReadableStream({
      async start(ctl) {
        ctl.enqueue(ev("message_start", { message: { role: "assistant", content: [] } }));
        const emit = (t) => {
          // reasoning written as <think>...</think> is not shown
          let s = "";
          for (let i = 0; i < t.length; i++) {
            if (!think && t.startsWith("<think>", i)) { think = true; i += 6; continue; }
            if (think && t.startsWith("</think>", i)) { think = false; i += 7; continue; }
            if (!think) s += t[i];
          }
          if (!s) return;
          if (!started) { started = true; ctl.enqueue(ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } })); }
          ctl.enqueue(ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: s } }));
        };
        const rd = src.getReader();
        try {
          for (;;) {
            const { value, done } = await rd.read();
            if (done) break;
            buf += typeof value === "string" ? value : dec.decode(value, { stream: true });
            let i;
            while ((i = buf.indexOf("\n")) >= 0) {
              const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
              if (!line.startsWith("data:")) continue;
              const d = line.slice(5).trim();
              if (!d || d === "[DONE]") continue;
              let j; try { j = JSON.parse(d); } catch (e) { continue; }
              const t = (j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content) || (typeof j.response === "string" ? j.response : "");
              if (t) emit(t);
            }
          }
        } catch (e) {}
        if (!started) { ctl.enqueue(ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } })); }
        ctl.enqueue(ev("content_block_stop", { index: 0 }));
        ctl.enqueue(ev("message_delta", { delta: { stop_reason: "end_turn" } }));
        ctl.enqueue(ev("message_stop", {}));
        ctl.close();
      },
    });
    return out;
  }
  throw last || new Error("ai did not answer");
}

// 1.0: how well each passage answers the question, by meaning (a reranker, or else embeddings) - very cheap in Neurons
async function scores(env, query, docs) {
  for (const model of RERANKERS) {
    try {
      const r = await env.AI.run(model, { query, contexts: docs.map(text => ({ text })), top_k: docs.length });
      const list = r && (r.response || r.data || r.result);
      if (Array.isArray(list) && list.length) {
        const out = new Array(docs.length).fill(0);
        for (const x of list) { const i = x.id ?? x.index; if (Number.isInteger(i) && i < docs.length) out[i] = +x.score || 0; }
        return out;
      }
    } catch (e) { if (/neuron|quota|limit|3036|4006|daily/i.test(String(e && e.message || e))) throw Object.assign(new Error("free limit"), { limit: true }); }
  }
  for (const model of EMBEDDERS) {
    try {
      const r = await env.AI.run(model, { text: [query, ...docs] });
      const v = r && (r.data || r.embeddings);
      if (!Array.isArray(v) || v.length !== docs.length + 1) continue;
      const norm = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0)) || 1;
      const q = v[0], nq = norm(q);
      return v.slice(1).map(a => { let d = 0; for (let i = 0; i < a.length; i++) d += a[i] * q[i]; return d / (norm(a) * nq); });
    } catch (e) { if (/neuron|quota|limit|3036|4006|daily/i.test(String(e && e.message || e))) throw Object.assign(new Error("free limit"), { limit: true }); }
  }
  return null;
}
const rr = new Map();      // user -> reranks in the last hour (cheap, but not without end)
async function bindexRerank(env, body, origin) {
  if (!env.AI) return json({ error: "not ready" }, 503, origin);
  const id = await bxWho(env, body);
  if (!id) return json({ error: "sign in again" }, 401, origin);
  const now = Date.now(), w = (rr.get(id) || []).filter(t => now - t < 3600000); w.push(now); rr.set(id, w); if (rr.size > 5000) rr.clear();
  if (w.length > 120) return json({ error: "slow down" }, 429, origin);
  const query = String(body.query || "").slice(0, 600);
  const docs = (Array.isArray(body.docs) ? body.docs : []).slice(0, 32).map(d => String(d || "").slice(0, 1500));
  if (!query || !docs.length) return json({ error: "bad request" }, 400, origin);
  try {
    const sc = await scores(env, query, docs);
    return sc ? json({ scores: sc }, 200, origin) : json({ error: "ai did not answer" }, 503, origin);
  } catch (e) { return json({ error: e.limit ? "free limit" : "ai did not answer" }, 503, origin); }
}

async function bindex(env, body, origin) {
  const claude = env.ANTHROPIC_API_KEY && env.BINDEX_PROVIDER === "claude";
  if (!claude && !env.AI) return json({ error: "not ready" }, 503, origin);
  const id = await bxWho(env, body);
  if (!id) return json({ error: "sign in again" }, 401, origin);
  if (bxTooMany(id)) return json({ error: "slow down" }, 429, origin);
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const size = JSON.stringify(messages).length, tools = Array.isArray(body.tools) ? body.tools.slice(0, 16) : undefined;
  if (!messages.length || size > 200000 || (tools && JSON.stringify(tools).length > 24000)) return json({ error: "bad request" }, 400, origin);
  const req = { max_tokens: Math.min(1500, Math.max(64, body.max_tokens | 0 || 700)), system: String(body.system || "").slice(0, 8000), messages,
    tools: tools && tools.length ? tools : undefined, tool_choice: body.tool_choice && typeof body.tool_choice === "object" ? body.tool_choice : undefined };
  const sse = { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "Access-Control-Allow-Origin": origin, "Vary": "Origin", "X-Content-Type-Options": "nosniff" };
  if (!claude) {
    if (!req.tools || req.tool_choice?.type === "none" && !req.tools) {
      try { return new Response(await streamAI(env, req), { status: 200, headers: sse }); }
      catch (e) { if (e.limit) return json({ error: "free limit" }, 503, origin); }
    }
    try { const out = await freeAI(env, req); return new Response(asEvents(out.text, out.calls), { status: 200, headers: sse }); }
    catch (e) { return json({ error: e.limit ? "free limit" : "ai did not answer" }, 503, origin); }
  }
  // optional: Claude (Anthropic), only if its key is set and BINDEX_PROVIDER is "claude" (it costs a little per question)
  const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST",
    body: JSON.stringify({ model: env.BINDEX_MODEL || "claude-haiku-5-5", stream: true, ...req }),
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" } });
  if (!r.ok || !r.body) return json({ error: "ai did not answer", status: r.status }, r.status === 429 || r.status === 529 ? 503 : 502, origin);
  return new Response(r.body, { status: 200, headers: sse });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const o = req.headers.get("Origin") || "";
    const origin = ORIGINS.includes(o) ? o : ORIGINS[0];
    if (req.method === "OPTIONS") return json({}, 204, origin);
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/health"))
      return json({ ok: true, live: !!env.DODO_API_KEY, test: !!env.DODO_TEST_KEY, bindex: !!(env.AI || env.ANTHROPIC_API_KEY) }, 200, origin);
    if (req.method !== "POST") return json({ error: "not found" }, 404, origin);
    if (tooMany(req.headers.get("CF-Connecting-IP") || "?")) return json({ error: "slow down" }, 429, origin);
    let body = {};
    try { body = await req.json(); } catch (e) { return json({ error: "bad request" }, 400, origin); }
    body.ip = req.headers.get("CF-Connecting-IP") || "";
    if (url.pathname === "/bindex/rerank") {
      try { return await bindexRerank(env, body, origin); } catch (e) { return json({ error: "ai did not answer" }, 502, origin); }
    }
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
