# BindLens Pro helper (Cloudflare Worker)

A small helper at `https://api.bindlens.com` that lets BindLens find a customer's purchase by itself, show the
subscription (state, next payment, renewal) and open Dodo's customer portal. Everything else in BindLens works
without it.

## Set it up (once, about 10 minutes)

1. **Dodo Payments**: Developer → API Keys → *Add API key* (Live mode). Copy it. It is a secret: it never goes in
   this repository, an email or a chat.
2. **Cloudflare** (the account with bindlens.com): Workers & Pages → *Create* → *Import a repository* → GitHub →
   `CKMohammed/BindLens`.
   - Project name: `bindlens-api`
   - Root directory / path: `worker`
   - Build command: *(empty)* · Deploy command: `npx wrangler deploy`
3. When it is deployed: the Worker → *Settings* → *Variables and Secrets* → *Add* → type **Secret**, name
   `DODO_API_KEY`, value: the key from step 1 → *Deploy*.
4. Check: open `https://api.bindlens.com/health` - it says `{"ok":true,"live":true,...}`.

Every push to `worker/` updates it by itself. The custom domain `api.bindlens.com` comes from `wrangler.toml`; if
Cloudflare does not add it, add it by hand: the Worker → *Settings* → *Domains & Routes* → *Add* → *Custom domain*.

Optional: `DODO_TEST_KEY` (a Test-mode API key) for the test shop (`?shoptest=1`).

## What it answers

| Path | Body | Answer |
|---|---|---|
| `POST /find` | `{provider: "google" \| "microsoft", token}` | the licence bought with this signed-in account's email |
| `POST /status` | `{key, key_id}` | the subscription behind a licence |
| `POST /portal` | `{key, key_id}` or `{provider, token}` | a link to Dodo's customer portal |

Who is asking is proved by their own Google / Microsoft sign-in (checked with Google / Microsoft) or by the licence
key itself. It keeps nothing.
