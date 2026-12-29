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

### Bindex in the cloud (optional)

On a device without an AI of its own (phones, most office PCs), Bindex can ask a cloud AI, only when the person allows
it: it sends the question and the passages of their documents that Bindex picked (a whole document only when they ask
to summarise or read it), and nothing is kept here.

1. **Anthropic**: the Claude Console (platform.claude.com) → *API Keys* → *Create key*. Add a little credit (Billing).
   Claude Haiku 5.5 costs $0.10 per million tokens read and $0.50 per million written: a question with its passages
   is about 5,000-20,000 tokens, so roughly $0.001-0.003 each.
2. The Worker → *Settings* → *Variables and Secrets* → *Add* → type **Secret**, name `ANTHROPIC_API_KEY`, value: the
   key → *Deploy*.
3. Check: `https://api.bindlens.com/health` says `"bindex":true`.

`POST /bindex` `{provider, token}` or `{key, key_id}`, and `{system, messages, tools?, tool_choice?, max_tokens?}` →
Claude's answer as it comes (server-sent events). Only BindLens users, at most 150 calls an hour each; the model is
chosen here (`BINDEX_MODEL` can change it), never by the page.
