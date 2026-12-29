# Access for AI assistants

Claude, ChatGPT, Claude Code and Codex reach the console through `https://www.rdcetudes.com/api/mcp` (Model Context
Protocol). Plan and reasons: `specs/todo/ai-first-2027.md`.

## What an assistant can do

| Level | Tools |
| --- | --- |
| Read | `get_brief`, `list_requests`, `get_request`, `find_client`, `get_options`, `get_pipeline`, `get_content_status`, `get_content`, `get_platform_health`, `list_proposals`; with their own permission: `get_revenue`, `get_contact` |
| Act, reversible and internal | `add_note`, `log_contact`, `set_follow_up`, `assign_request`, `move_request` (open statuses), `tick_delivery_step` |
| Propose, a person decides on `/admin/ia/propositions` | `prepare_message`, `propose_close`, `propose_agreed_price`, `propose_payment`, `propose_price_change`, `propose_template`, `propose_client_merge`, `propose_document`, `propose_content` (GitHub pull request), `withdraw_proposal`. One waiting proposal of each kind per request, so nothing is sent or recorded twice |
| Never | Staff and roles, second factor, refund or void, anonymise, delete, export, files, its own permissions |

## How the lock works

1. The assistant holds an opaque token (`rdc_…`). Only its hash is stored. It is useless anywhere else.
2. For each call the server checks the token, the switches, the person and the daily limit, writes the journal, then signs a
   60 second session for the Postgres role **`ai_assistant`**. This session never leaves the server.
3. `ai_assistant` owns nothing and inherits nothing. Tables, **columns** and functions are granted one by one in
   `20270101000000_ai_access.sql`. Phone, email, address, notes and form answers are not granted, so no code can leak
   them by mistake. `ai_can()` is checked on every statement: switching off is immediate.
4. A trigger limits updates to open statuses and valid people. Another writes "via Claude" in the history.
5. A proposal is carried out by the approver's own session (second factor), through the console's normal actions, once, and
   only if its target has not changed.
6. Visitors' text is returned as `untrusted_text` with contacts masked.

A new table, column or function is **closed** to assistants. `supabase/tests/11_ai_access.sql` compares the exact list
of what is open and fails if it grows. Limits and labels: `lib/ai/policy.ts`.

Known limit: masking recognises usual phone and email formats in free text. Someone can still write a contact in a way it
does not recognise. That is why names and messages must be treated as personal data by the AI provider's settings.

## Setting up (once)

1. Netlify, **production only**, server-side: `SUPABASE_JWT_SECRET` (Supabase, Settings, JWT keys, legacy secret). If the project only
   has asymmetric keys: import your own ES256 key in the signing keys and set `SUPABASE_JWT_PRIVATE_JWK` with it.
2. Optional: `GITHUB_CONTENT_TOKEN`, a fine-grained token for this repository only, with *Contents* and *Pull requests* read and
   write. Needed for `propose_content` from a phone.
3. `/admin/ia`, signed in with the second factor: switch on, then authorise yourself. Leave direct actions off for the first two weeks.
4. Turn off training on conversations in your Claude and ChatGPT accounts. Real student data only after the privacy text is
   published (`documentation/privacy-ai-draft.md`).

## Connecting

- **Claude app** (web, phone, desktop): Settings, Connectors, add a custom connector with the address above, then authorise.
- **ChatGPT**: Settings, developer mode, create an app with the same address and OAuth.
- **Claude Code / Codex**: create a token on `/admin/ia`; the page shows the command. Keep the token in your shell's secret store.

`SUPABASE_JWT_SECRET` can sign any session: treat it like the service role key. Rotating it cuts every session at once.

## Cutting access

`/admin/ia`: one connection, one person, direct actions only, or everything. No redeploy needed.

## Testing

`npm run db:test` (lock and attacks), `npm run test:e2e` (connect, read, act, approve, OAuth, cut).
