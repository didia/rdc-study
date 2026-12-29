# Access for AI assistants

Claude, ChatGPT, Claude Code and Codex reach the console through `https://www.rdcetudes.com/api/mcp` (Model Context
Protocol). Plan and reasons: `specs/todo/ai-first-2027.md`.

## What an assistant can do

| Level | Tools |
| --- | --- |
| Read | `get_brief`, `list_requests`, `get_request`, `find_client`, `get_options`, `get_pipeline`, `get_content_status`, `get_content`, `get_platform_health`, `list_proposals`; with their own permission: `get_revenue`, `get_contact` |
| Act, reversible and internal | `add_note`, `log_contact`, `set_follow_up`, `assign_request`, `move_request` (open statuses), `tick_delivery_step` |
| Propose, a person decides on `/admin/ia/propositions` | `prepare_message`, `propose_close`, `propose_agreed_price`, `propose_payment`, `propose_price_change`, `propose_template`, `propose_client_merge`, `propose_document`, `propose_content` (its own permission, off by default), `withdraw_proposal`. One waiting proposal of each kind per target, so nothing is sent or recorded twice |
| Never | Staff and roles, second factor, refund or void, anonymise, delete, export, files, its own permissions |

## How the lock works

1. The assistant holds an opaque token (`rdc_…`). Only its hash is stored. It is useless anywhere else.
2. For each call the server checks the token, the switches, the person and the daily limit, writes the journal, then signs a
   60 second session for the Postgres role **`ai_assistant`**. This session never leaves the server.
3. `ai_assistant` owns nothing and inherits nothing. Tables, **columns** and functions are granted one by one in
   `20270101000000_ai_access.sql`. Phone, email, address, notes and form answers are not granted, so no code can leak
   them by mistake. `ai_can()` is checked on every statement: switching off is immediate.
4. A trigger limits updates to open statuses and valid people. Another writes "via Claude" in the history.
5. A proposal is carried out with the approver's own rights (second factor), once. For everything that lives in the database,
   `ai_apply_proposal` does it in **one transaction**: lock the target, compare it with the version the assistant saw, apply,
   close. If someone changed the target in between, nothing happens and the proposal must be prepared again. The values shown
   as "before" are read by the database, never supplied by the assistant.
   Messages, generated documents and content end outside the database, so a person takes them first. The WhatsApp or e-mail
   link appears only then, for the person who took it, who says afterwards whether it was sent. Something interrupted stays
   under "À terminer" and blocks a second one until a person says how it ended.
   The link disappears if the client or their contact changes after the approval. A contract or a receipt is made from the
   exact values that were approved (`ai_document_inputs`), returned by the database at that moment.
   A document can no longer be added for an anonymised client, and a refused PDF is removed. Anonymising
   also deletes files that were sent but never registered.
   Lock order everywhere: clients, then requests, then proposals. An anonymised client loses their proposals and gets no new
   one.
6. Content proposed by an assistant stays **private** in the proposal. The public GitHub pull request is opened only when a
   person approves, after a check that it names no client.
7. An assistant sees and withdraws only the proposals of its own connection.
8. When an application asks to connect, the page shows the full address that will receive the access and warns when it is not
   Claude or ChatGPT. Reconnecting the same application cuts its previous connection.
9. Visitors' text is returned as `untrusted_text` with contacts masked.

A new table, column or function is **closed** to assistants. `supabase/tests/11_ai_access.sql` compares the exact list
of what is open and fails if it grows. Limits and labels: `lib/ai/policy.ts`.

Known limit: masking recognises usual phone and email formats in free text. Someone can still write a contact in a way it
does not recognise. The same masking is applied to the names and countries visitors type. That is why names and messages must be treated as personal data by the AI provider's settings.

## Setting up (once)

1. Netlify, **production only**, server-side: `SUPABASE_JWT_SECRET` (Supabase, Settings, JWT keys, legacy secret). If the project only
   has asymmetric keys: import your own ES256 key in the signing keys and set `SUPABASE_JWT_PRIVATE_JWK` with it.
2. Optional: `GITHUB_CONTENT_TOKEN`, a fine-grained token for this repository only, with *Contents* and *Pull requests* read and
   write. Needed to publish an approved `propose_content`.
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

`npm run db:test` (lock and attacks), `npm run db:test:concurrency` (two people or connections at the same moment), `npm run test:e2e` (connect, read, act, approve, OAuth, cut).
