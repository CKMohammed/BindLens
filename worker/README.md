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

### Bindex in the cloud (free)

On a device without an AI of its own (phones, most office PCs), Bindex can use an AI in the cloud, only when the person
allows it: it sends the question and the passages of their documents that Bindex picked (a whole document only when they
ask to summarise or read it), and nothing is kept here.

It uses **Workers AI** (open models run by Cloudflare: Gemma 4 26B, and GLM 4.7 Flash if that one fails), through the
`[ai]` binding in `wrangler.toml`: no key, nothing to set. It is free up to 10,000 Neurons a day (about 100 questions);
past that Workers AI refuses, the helper answers `"free limit"` and Bindex works in basic mode until 01:00 (Madrid).
**Stay on the Workers Free plan** and nothing is ever charged. Check: `https://api.bindlens.com/health` says
`"bindex":true`.

Optional, paid: Claude instead - a secret `ANTHROPIC_API_KEY` and a variable `BINDEX_PROVIDER` = `claude`.

`POST /bindex` `{provider, token}` or `{key, key_id}`, and `{system, messages, tools?, tool_choice?, max_tokens?}` →
the answer as server-sent events (in Claude's shape, whatever the model). Only BindLens users, at most 60 calls an hour
and 150 a day each; the model is chosen here (`BINDEX_MODEL` can change it), never by the page.
