# Operating the admin console

## Monitoring

| What | How |
|------|-----|
| Intake errors | Sentry alert on events tagged `area:intake` (the intake route reports storage failures there) |
| Legacy fallback usage | Sentry alert on the message `assistance_request_not_stored` (the visitor was served by the email path only — re-enter the request from the legacy contact-form email; the Sentry event carries no personal data) |
| Weekly backup | GitHub → Actions → "Weekly backup": turn on failure notifications for the workflow (a red Sunday run means there is no new backup) |
| Notification failures | Sentry tag `area:notifications` |
| Retention | `retention_dry_run` / `retention_run` rows in `/admin/audit` |
| Uptime | HTTP check on `https://www.rdcetudes.com/api/requests/health` (expects `{"ok":true}`; `jobs` gives the state of each scheduled job) |
| Plan limits | Supabase → Organization → Usage: email alert at **70 %** of database size, egress and storage |

## Delivery

- `master` is what production serves. The check `ci-ok` groups lint, types, tests, content, build, database and
  browser tests.
- **Site monitor** (GitHub Actions) tests the public site after each merge, once the new version is online, and twice a
  day. A failure is emailed by GitHub. By hand: `npm run smoke -- https://www.rdcetudes.com`.
- **Rollback:** Netlify, Deploys, choose the last good deploy, *Publish deploy*. Then revert the pull request. The
  database is never rolled back: correct it with a new migration.
- **Emergency:** if CI itself is broken, an admin may switch off the `master` rule in the repository settings, merge,
  and switch it back on the same day. Write why in the pull request.

## Secrets and keys

- `SUPABASE_SERVICE_ROLE_KEY` lives only in Netlify (server-side) and in the GitHub secrets used by the backup job.
  **Rotate it** (Supabase → Settings → API) when someone with access leaves, then update Netlify and GitHub and redeploy.
- `CRON_SECRET` protects the scheduled endpoints (`/api/cron/digest`, `/api/cron/retention`); rotate it the same way.
- GitHub secret scanning and push protection: enable them in the repository settings (Dependabot is already configured).
- Never paste real client data into issues, PRs, Sentry events or test fixtures — fixtures use synthetic people only.

## Roll-out switches

Who may change them: an admin for the console, the owner for Netlify. "Expected" is the state once the console is in use.

| Switch | Where | Default | Expected | Remove |
|--------|-------|---------|----------|--------|
| Store website requests | `ADMIN_INTAKE_ENABLED` (Netlify) | on; `false` = legacy email only | on | With the legacy email |
| Track information requests | `NEXT_PUBLIC_TRACK_INFORMATION_REQUESTS` (Netlify, needs a new build) | on; `false` = off | on | With the legacy email |
| Second factor mandatory | `/admin/parametres` → Sécurité | off until every admin/agent has enrolled | on | Never |
| Round-robin assignment | `/admin/parametres` | off | off while one person answers | Never |
| Automatic retention | `/admin/confidentialite` | off (dry run only) | on after one dry run is checked | Never |
| Emails and digest | `RESEND_API_KEY`, `NOTIFY_FROM`, `CRON_SECRET` | not configured = no email | configured | Never |
| AI assistants | `/admin/ia`, and `SUPABASE_JWT_SECRET` or `SUPABASE_JWT_PRIVATE_JWK` (Netlify) | off | on after the privacy text is published | Never |
| AI direct actions | `/admin/ia` | off | on after gate B of the plan | Never |
| Publishing proposed content | `GITHUB_CONTENT_TOKEN` (Netlify) | absent = refused | present | Never |

## Cleaning up once the console is trusted

After a few stable weeks: remove the legacy `contact-form` call from `src/components/AssistanceForm/utils.js` (and the
AWS Lambda in `aws/`), and the `NEXT_PUBLIC_TRACK_INFORMATION_REQUESTS` flag. Do it in its own PR.

## AI assistants

Everything is in [`ai-access.md`](ai-access.md): switches on `/admin/ia`, journal, set-up, how to cut access. The state of the scheduled
jobs is on the same page and in the health route; the site monitor fails when a job failed or is late.
