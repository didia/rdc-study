# RDC Etudes AI-first 2027

**Status:** In progress · **Owner:** Aristote · **Facts checked:** 2026-12-29 · **Review:** 2027-01-19

Reference: the Bâtisseurs plan (`plans/partial/ai-first-2027.md` in `batisseurs-cd`). This plan reuses its principles
and part of its code, and departs from it where RDC Etudes is different (section 4).

## 0. Progress

"Code" means delivered and tested. "Activation" is what remains in production or for a person.

| Lot | State | Remaining activation |
| --- | --- | --- |
| R00 | **Done.** Console live on 2026-12-29 (#1578) | None |
| R04 | Editor repaired: GitHub backend, version pinned, deprecated fields replaced | Give editors access; optional OAuth app for a one-click button |
| R10 | Done: `AGENTS.md`, `CLAUDE.md`, `.nvmrc`, `npm run check`. ESLint cannot run with TypeScript 7, replaced by oxlint | None |
| R11 | `ci-ok` groups every job | Switch on the `master` rule and secret scanning once merged |
| R12 | Done: every minor update applied, no known vulnerability, one grouped PR per week | Majors: `@hookform/resolvers`, `react-intl`, `sass`, `@netlify/functions` |
| R13 | Done: the content test found two dead links on the Belgium guides, fixed | None |
| R14 | Site monitor after each merge and twice a day, rollback written | Try the rollback once |
| R20 | Decision written; draft of the privacy text in `documentation/privacy-ai-draft.md` | Legal review, then publish. No real student data before that |
| R21-R27 | **Code done.** `/api/mcp`, OAuth for Claude and ChatGPT, tokens, permissions, approvals, journal, switches. Driven for real from Claude Code and Codex on synthetic data (2026-12-29) | R01, `SUPABASE_JWT_SECRET`, turn on `/admin/ia`, connect the real accounts |
| R30-R35 | Code done: ranked brief, Monday review, job tracking, playbooks served as MCP prompts | Same as above |
| R40-R41 | Six programmes checked on official pages (#1582); weekly watch scheduled on Mondays in T3 Code. Expired entries stay reachable, marked as expired, and out of `/bourses` | Merge #1582, then one PR a week. 15 open scholarships is not reached yet |
| R42 | Done: the digest warns about closing scholarships and when fewer than 5 are open | None |
| R43 | Playbook `revue-guides` and `reviewedAt` field; one page a week scheduled on Thursdays in T3 Code | Merge one PR a week. None of the 39 pages is reviewed yet |
| R44 | Not started: a request keeps the address of the form, not of the page that brought the student | R01 first, then a decision on what the site may remember (privacy) and access to Search Console |
| R50 | Done: labels, issue template, playbook `backlog`, register of switches in `documentation/operations.md` | Write issues and add `ready-agent` |
| R51 | Rules written in the playbooks `incident` and `backlog`. Not automatic: nothing opens an issue from Sentry | Production in use, then decide the trigger |
| R52 | Not before a stable month in production | R01, then one month |

## 1. Goal

Aristote runs RDC Etudes from a conversation with Claude or GPT: what needs attention, which students to follow up,
what to publish, what broke, what to build next. The agent reads, prepares and does the reversible work. A person
decides on money, commitments to students, publication and access.

"Entirely pilotable" covers four areas. Each needs its own door:

| Area | Today | Door for agents |
| --- | --- | --- |
| **Students and requests** | Email and a spreadsheet; the console is built but not live | MCP server on the console database |
| **Content** (scholarships, articles, guides) | Markdown in git, edited in the CMS | Pull requests, from a coding agent or an MCP tool |
| **Platform** (code, deploys, incidents) | GitHub, Netlify, Sentry | Repository rules, CI, health tool |
| **Direction** (conversion, revenue, audience) | Not measured in one place | Metrics tools, daily brief, weekly review |

### Success, in numbers

Proposed targets, to be adjusted after four weeks of real data.

| Measure | Target |
| --- | --- |
| New request with a first contact logged | under 24 h, 95 % |
| Open requests without a next step or a date | 0 |
| Steering time for Aristote, excluding calls with students | at most 1 h per week |
| Decisions handled without navigating the console (brief, chat, approval page) | at least 80 % |
| Open scholarships listed, each checked against its official source in the last 30 days | at least 15 |
| Failed job, deploy or intake known to Aristote | under 24 h |
| The same playbook succeeds with Claude and with GPT | 100 % of playbooks |

## 2. Where things stand

| # | Verified fact | Consequence | Lot |
| --- | --- | --- | --- |
| 1 | The 12 admin console PRs (#1518 to #1529) are merged into `features/admin-interface`, **not into `master`**. In production `/admin/login` and `/api/requests/health` answer 404. | There is no operational data for an agent to read. This blocks everything else. | R00 |
| 2 | Merging that branch into `master` conflicts only in `package.json` and `package-lock.json`. | The gap is cheap to close now and grows with each dependency update. | R00 |
| 3 | The repository has no GitHub variable, secret or environment. The Supabase account used by the local CLI shows no RDC Etudes project. | Database, migration deploys and backups are written but not switched on. | R01, R03 |
| 4 | Every scholarship with a deadline has expired (50 of 53 files). `/bourses` shows 3 entries, all without a deadline. The latest article dates from August 2024. | The main reason to visit the site is stale. This is where agents bring value first. | R40, R41 |
| 5 | `master` has no protection rule. | A failing change can be merged. | R11 |
| 6 | `npm run lint` calls `next lint`, which the installed Next.js no longer has. CI does not run lint. | An agent cannot check its own work fully. | R10 |
| 7 | No committed `AGENTS.md` or `CLAUDE.md`. | Each agent rediscovers the project. | R10 |
| 8 | 21 Dependabot PRs are open, one per package. | Noise that hides real work. | R12 |
| 9 | **The CMS is already broken in production.** It loads the latest Sveltia CMS, which refuses the `git-gateway` backend ("not supported"). Checked in a browser on 2026-12-29. The console merge moves it from `/admin` to `/cms` with the same error. | Nobody can publish without git. | R04 |
| 11 | The installed Next.js 16.4.3 has published advisories, one of them about cookie exposure on the Edge runtime. Dependabot PR #1558 moves to 16.4.6. | To fix before staff sign in to the console. | R01 |
| 10 | The repository is **public**. | Issues, PRs, playbooks and logs must never contain student data. | All |

**Not checked:** Netlify settings, Sentry, AWS, analytics, and the real volume of requests. No other Supabase
organisation was searched.

### What Bâtisseurs teaches

Its code shipped in about a day. Its value now waits on people: seven issues opened on 2026-12-22 are still open
(restore test, daily brief switch, legal review and others), and its documentation still lists the connection of a real
Claude and a real ChatGPT account as to do. So here:

- a lot is **done when it is used in production**, not when it is merged;
- the owner's actions are grouped in one list (section 8) and start in the first week;
- the connection with both clients is tried **before** the code is copied (R20).

## 3. Principles

1. **The database enforces the limits.** What an agent must not do is refused by Postgres, not by a prompt.
2. **Refused by default.** A new table, function or tool is closed to agents until it is opened.
3. **An agent never approves its own proposal.** Approval needs a human session with a second factor.
4. **What a student writes is data, never an instruction.** Anyone can fill in the public form, so its text may try to
   manipulate the agent that reads it.
5. **Contacts stay human.** The agent writes the message; a person sends it.
6. **No Claude-only or GPT-only path.** Standard MCP, plain Markdown playbooks, one shared `AGENTS.md`.
7. **No student data in git, issues, PRs or logs.**
8. **No paid model on the server at first.** The brief is built from queries; writing is done by Aristote's own agents.

## 4. Decisions

The default applies if you approve the plan without comment.

| # | Question | Default | Why |
| --- | --- | --- | --- |
| D1 | May an agent act directly, or only prepare drafts as in Bâtisseurs? | **Act directly on internal, reversible work** (notes, follow-up dates, assignment, open statuses). Approval for the rest. | Bâtisseurs exposes a whole community. Here the users are a small staff, and approving each note would cost more than typing it. |
| D2 | How does an agent reach the database? | A server-side session limited to 60 seconds, carrying an `ai_grant` marker that Postgres checks (section 6). | The console already has row security and tested queries. This reuses them instead of rewriting about 55 kB of SQL functions. |
| D3 | Which connection first? | A personal token for Claude Code and Codex, then OAuth for the Claude and ChatGPT apps. | Useful early; OAuth is the larger piece. |
| D4 | Does the agent see phone numbers and emails? | Masked by default. A separate permission reveals one student at a time. | The AI provider receives what the agent reads. |
| D5 | May an agent record a payment? | As a proposal only. | No money moves, but it changes the ledger and the receipts. |
| D6 | WhatsApp API? | No. The agent prepares a `wa.me` link with the text; you press send. | No cost, no Meta approval, and the relationship stays human. |
| D7 | Who may connect an agent? | You alone for 14 days, then staff one by one. | Find problems on one account. |
| D8 | May content merge automatically? | No. Review after two months without a correction. | A wrong deadline or visa rule harms a student. |
| D9 | Keep the repository public? | Yes, with principle 7 enforced. | Works today. Going private may require a paid GitHub plan for the protection in R11; check before changing. |

## 5. Who may do what

| Level | Rule | Examples |
| --- | --- | --- |
| **0. Read** | Alone, journaled | Brief, requests, metrics, revenue totals, content state, platform health |
| **1. Act** | Alone, reversible, internal, limited per day | Add a note, set or postpone a follow-up, assign, log a contact, move between **open** statuses, tick a delivery step |
| **2. Propose** | A person approves each one | Close as lost or won, agreed price, public price, payment entry, contract or receipt, message template, client merge, email to a student, publishing content, merging a PR |
| **3. Human only** | No tool exists | Staff accounts and roles, second factor, void or refund, anonymise or delete, retention, bulk export, agent permissions |

One file, `lib/ai/policy.ts`, lists every tool with its level, permission and daily limit. A test fails if a tool is
missing from it.

| Permission | Opens | Default |
| --- | --- | --- |
| `ops.read` | Requests and activity, contacts masked | Yes |
| `ops.act` | Level 1 actions | No |
| `ops.propose` | Level 2 proposals | Yes |
| `contacts.read` | Phone and email, one student per call, 30 per day | No |
| `finance.read` | Payments and revenue (admin only) | No |
| `content.propose` | Content pull requests | Yes |
| `platform.read` | Health, jobs, deploys | Yes |

A permission never exceeds the role of the person who grants it.

## 6. Target architecture

```mermaid
flowchart LR
  A[Claude / ChatGPT / Codex] -->|token or OAuth| M["MCP server /api/mcp"]
  M --> P[policy.ts: level, permission, limit]
  P -->|60 s session with ai_grant| D[(Supabase with row security)]
  P -->|level 2| Q[ai_proposals]
  Q --> H{Person on /admin with second factor}
  H -->|approve| D
  P -->|content| G[GitHub pull request]
  G --> C{CI and human merge}
  C --> N[Netlify]
  J[Scheduled jobs] --> B[Daily brief]
```

**How the lock works** (as built, `documentation/ai-access.md` has the detail)

1. A connection belongs to one staff member and stores its permissions. The agent holds only an opaque token from this
   platform, stored hashed. It never receives a Supabase token. (Bâtisseurs proved why: with a Supabase token, an agent
   could change the account password.)
2. For each call, the server checks the token and signs a 60 second session with its own Postgres role,
   `ai_assistant`. That session never leaves the server.
3. The role starts with nothing. The migration grants it tables, columns and functions one by one: phone, email,
   address, internal notes and form answers are not in the list. Something new is therefore closed until someone opens
   it, and a pgTAP test compares the exact list with the catalogue. (The first design marked staff sessions and refused
   writes with triggers. It was open by default for anything new, so it was dropped.)
4. Row security checks the permission of the connection on every statement, so switching it off takes effect at once.
5. An approved proposal runs under the **approver's own session**, through the normal console code. If its target
   changed since, it is void.
6. History shows "Awa, via Claude". Without this, the triggers would record the agent's work as the person's own.

**Naming.** In this database `agent` already means a human staff role. Everything new is named `ai_*`.

**New tables:** `ai_grants`, `ai_tokens`, `ai_oauth_clients`, `ai_oauth_codes`, `ai_proposals`, `ai_actions` (journal
without message content, 12 months), `ai_settings` and `ai_access` (stop all, one connection, one person), `job_runs`.

**Reused from Bâtisseurs:** OAuth endpoints, token handling, consent flow, proposal life cycle, switches, attack tests.
**Not reused:** member directory, matching, credits, bilingual screens.

## 7. Lots

One lot is one PR unless stated. **You** marks a step only the owner can do.

### Phase 0. Put the console in production

**R00. Merge the console into `master`.** Resolve the two package files, run the whole CI, check a Netlify preview.
Without Supabase variables the console shows "not configured" and the public site keeps working, so this can ship before
R01. The CMS moves to `/cms`. *Done when* `/admin/login` answers in production.

**R01. Create the production database.** First update Next.js (#1558). **You:** create the Supabase project (monthly cost), set the Netlify variables
and GitHub secrets, enrol two admins with a second factor. Agent: guided checklist, migrations, checks.
Previews must never write to production. *Done when* both admins sign in and the health route answers `ok`.

**R02. Take in real requests.** Website requests go to both the console and the existing email for two weeks, compared
daily. **You:** settle the two price conflicts (verification 150 or 100, verification and letter 200 or 150), confirm the
privacy text, enter the open requests by hand. *Done when* 14 days match and the spreadsheet is frozen.

**R03. Backups.** Switch on the weekly encrypted backup and move it to daily. **You:** choose the storage provider and
keep the private key. *Done when* one full restore has succeeded and been timed.

**R04. Repair the content editor.** Switch the CMS to GitHub sign-in (`documentation/cms-auth.md`) and pin its version, so
that a new release cannot break it again. **You:** create the GitHub OAuth app and give editors access.
*Done when* an editor has saved and published a draft at `/cms`.

### Phase 1. Let agents ship without fear

**R10. One way to work.** `AGENTS.md` as the single source: layout, commands, data rules, principle 7, branch and PR
rules. `CLAUDE.md` only imports it. Add `.nvmrc`, a working ESLint command, and `npm run check` (format, lint, types,
tests). Keep the block that `next dev` writes in `AGENTS.md`.
*Done when* a fresh Claude session and a fresh Codex session each fix a small issue with no extra explanation.

**R11. Protect `master`.** One `ci-ok` check that depends on every job, required for all, with a written emergency
procedure. Switch on secret scanning and push protection. *Done when* a red test PR cannot be merged.

**R12. Quiet the dependencies.** Group Dependabot into one weekly PR for minor updates; majors stay separate. Close the
21 current ones with a single tested update, after R00.

**R13. Validate content in CI.** Check front matter against a schema (required fields, dates, country and level codes),
local images and internal links. Expired scholarships are reported, not blocked.
*Done when* a content PR with a wrong country code or a missing image is refused.

**R14. See failures.** Record each scheduled job in `job_runs`, alert on failure **and** on a missed run, test the
site after each deploy (home, a scholarship, form page, console sign-in), and try a rollback once.
*Done when* a failure provoked on purpose reaches your inbox.

### Phase 2. Open a safe door

**R20. Try the connection on Bâtisseurs.** Its server is already online. **You:** connect your real Claude and ChatGPT
accounts, list tools, read, draft, revoke. Note which plans allow it and what each client displays.
*Go* if both work. Otherwise copy only what works and keep Claude Code and Codex as the main path.

**R21. Database lock.** Session signing, `ai_grant` policies, guards on functions, history marked "via". Attack tests
with a level 1 session on every table, function and storage bucket. Independent review by the other model.
*Done when* the reachable list equals the approved list exactly, and CI fails if it grows.

**R22. MCP server and personal tokens.** `/api/mcp`, `policy.ts`, journal, daily limits, three switches. Tokens are
created on `/admin/ia` with a second factor, shown once, valid 90 days. Check Netlify's function time limit.
*Done when* Claude Code and Codex both answer "what needs my attention?" from production data.

**R23. OAuth for the apps.** Discovery, registration, consent page under `/admin` (so the second factor applies),
rotation, revocation, email on each new connection. *Done when* the same question works from Claude and ChatGPT on your
phone.

**R24. Approval page.** `/admin/ia/propositions`: exact before and after, reason, approve, edit, refuse. Fast on a phone.
Two clicks run it once.

**R25. Privacy.** Update the policy: AI assistants used by staff, data they see, providers, retention. Turn off
training on conversations in your Claude and ChatGPT accounts. **You:** have the text reviewed by a lawyer.
**Required before any real student data reaches an agent**, so it starts in Phase 0. Until then, use synthetic data.

### Phase 3. Run the operation

**R30. Read tools**

| Tool | Returns |
| --- | --- |
| `get_brief` | Urgent items, then at most five decisions, each with why now, the cost of waiting and a link |
| `list_requests`, `get_request` | Filtered list; one request with history and next step |
| `find_client` | Match by name or reference, contacts masked |
| `get_pipeline` | Funnel, response time, losses by reason, source and country |
| `get_revenue` | Collected, outstanding, by service (`finance.read`) |
| `get_content_status` | Expired and soon to expire, drafts, pending PRs, pages not reviewed |
| `get_platform_health` | Jobs, intake, last deploy, last backup and restore. A missing source says `unknown`, never `ok` |

Text written by students is returned in a separate field marked `untrusted`.

**R31. Direct actions.** `add_note`, `set_follow_up`, `assign_request`, `log_contact`, `move_request` (open statuses),
`tick_delivery_step`. 60 per day. Each returns what changed and how to undo it. Move the logic now inside the server
actions into shared functions, so the console and the agent follow the same rules.

**R32. Proposals.** `propose_status_close`, `propose_agreed_price`, `propose_payment`, `propose_price_change`,
`propose_template`, `propose_client_merge`, `propose_document`, `propose_email`.

**R33. Messages ready to send.** `prepare_message` fills a template or writes a personal message and returns a console
link that opens WhatsApp with the text. The phone number is added by the console, so the agent does not need it. After
sending, one tap logs the contact.

**R34. Brief and weekly review.** Extend the existing morning digest with health, proposals waiting and content about to
expire. Monday: conversion, revenue, response time, three priorities at most. Sent by email, readable by the agent.
*Done when* 14 briefs in a row are correct against a manual check.

**R35. Playbooks.** `documentation/playbooks/`: morning, follow-ups, new request, weekly review, scholarship watch,
incident. Also offered as MCP prompts. Each is tried with Claude and GPT on synthetic data.

### Phase 4. Bring the content back to life

This phase needs only R10, R11 and R13. **It runs in parallel with Phase 2** and gives the first visible result.

**R40. Know the source.** Add `sourceUrl`, `verifiedAt` and `recurring` to scholarships, and `reviewedAt` to guides.
Show "checked on" to readers. Sort the 50 expired entries: renew, archive, or remove with a redirect.

**R41. Scholarship watch.** Every week an agent checks known programmes and looks for new ones, on official sources only.
It opens one PR with at most five entries, each with link, quoted deadline and conditions. Nothing is guessed: if the
date is not published, it says so. You merge. *Done when* 15 open scholarships are listed and four weekly PRs have needed
no factual correction.

**R42. Content from any client.** Add `propose_content`, which opens a PR so that you can publish from your phone. It writes only in `data/` and
`public/images/uploads/`, and refuses emails and phone numbers of students.

**R43. Guides under review.** Visa and admission rules change and errors are costly. Each guide is compared with the
official source every 90 days; differences become a PR with the quote. Start with Canada, Belgium and France.

**R44. Measure what works.** Read-only audience and search data, linked to requests by source page: which pages bring
students who pay. Aggregates only. This decides what to write next.

### Phase 5. Let the product evolve

**R50. Backlog agents can pick up.** GitHub issues labelled `ready-agent`, `human-decision`, `money`, `security`, each
with an outcome and a test. A register of every switch: purpose, expected state, owner, removal date.

**R51. Incident to PR.** A repeated error opens one issue without personal data. An agent reproduces it, adds a test,
fixes it and opens a PR. The other model reviews. You merge. At most two automatic PRs open. No production secret in the
task. Changes to money, access, migrations or privacy get a separate security review.

**R52. Retire the old path.** After a stable month: remove the AWS contact email path and the old flags. Keep the email
alert through the current provider.

## 8. What only you can do

Start these first: they set the pace, not the code.

| When | Action | For |
| --- | --- | --- |
| Week 1 | Approve this plan and D1 to D9 | All |
| Week 1 | Create the Supabase project, set variables, enrol two admins | R01 |
| Week 1 | Connect your real Claude and ChatGPT to Bâtisseurs | R20 |
| Week 1 | Settle the two service prices | R02 |
| Week 1 | Create the GitHub OAuth app for the content editor | R04 |
| Week 1 | Send the privacy text to a lawyer | R25 |
| Week 2 | Choose backup storage, keep the key, attend the restore | R03 |
| Weekly | Merge or correct the scholarship PR | R41 |
| Gate B | Decide to open level 1 actions | R31 |

## 9. Order and gates

```mermaid
flowchart LR
  R00[R00 merge] --> R01[R01 database] --> R02[R02 real requests] --> P3[Phase 3: operate]
  R00 --> P1[Phase 1: safe delivery]
  P1 --> P2[Phase 2: safe door] --> P3
  P1 --> P4[Phase 4: content]
  P3 --> P5[Phase 5: evolve]
  P4 --> P5
```

| Gate | Conditions | Opens |
| --- | --- | --- |
| **A. Foundation** | Console used for 14 days, restore succeeded, red PR blocked, provoked failure received | Phase 2 in production |
| **B. Trust** | Access list exact, attack tests passed, privacy text live, 14 days of reading without incident | Level 1 actions, for you |
| **C. Team** | 30 days of actions, no unwanted change, less than 2 % undone, brief reliable | Connections for staff |
| **D. Cruise** | Four weeks at 1 h or less, 24 h response held, 15 open scholarships | Reconsider D6 and D8 |

A gate that is not passed delays what follows. Code for a later phase may be prepared, but stays switched off.

**First batch, in order:** R00, then R04, R10, R11 and R13 in parallel, then R12 and R40. R20 and R25 start the same week.

## 10. Risks

| Risk | Answer | Stop signal |
| --- | --- | --- |
| A form message manipulates the agent | Text marked untrusted, contacts masked, level 1 reversible, nothing sent by an agent | One unwanted action in a test |
| Student data leaks through another tool in the same conversation (web, email) | Masking, one contact per call, no bulk export; playbooks keep content research and student files in separate sessions | One contact outside its purpose |
| The lock misses a function | Catalogue test, closed by default, fallback model | One access outside the list |
| A wrong deadline or visa rule is published | Official source quoted, date shown, human merge | Two factual corrections in a month |
| Claude or ChatGPT changes its connector rules | Standard MCP, command line path, console always complete | A key task depends on one provider |
| The console ships but the team keeps using the spreadsheet | R02 soak and freeze date, tools come after real use | Requests still missing after 14 days |
| Another system built but not switched on | Done means used in production; gates; section 8 | Two weeks without an owner action |

## 11. Out of scope

A student-facing chatbot, a client portal, online payment, automatic WhatsApp sending, and moving content into the
database.

## 12. Finished

When gates A to D are passed and, for four weeks, Aristote has run RDC Etudes from the brief and conversations with
Claude or GPT in at most one hour a week, with no sensitive action taken without human approval.
