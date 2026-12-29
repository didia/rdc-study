# Content editor sign-in

The content editor (Sveltia CMS at `/cms`) signs editors in with **GitHub** and opens one pull request per change.
It used Netlify Identity and Git Gateway until December 2026; Sveltia dropped that backend and the editor stopped
working. The CMS version is now pinned in `public/cms/index.html`.

## Signing in today

1. The editor needs a GitHub account with **Write** access to the repository.
2. On `/cms`, choose *Sign In with Token* and paste a fine-grained token limited to this repository, with
   *Contents* and *Pull requests* in read and write.

The steps below replace the token with a "Sign in with GitHub" button.

> The console (`/admin`) and the CMS (`/cms`) use two different logins.

## One-time setup

1. **GitHub OAuth App** (GitHub → Settings → Developer settings → OAuth Apps → New):
   - Homepage URL: `https://www.rdcetudes.com`
   - Authorization callback URL: `https://<authenticator-host>/callback`
   Note the *Client ID* and generate a *Client secret*.
2. **Deploy the Sveltia CMS Authenticator** (https://github.com/sveltia/sveltia-cms-auth) as a Cloudflare Worker
   (recommended, free tier) with the variables `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and
   `ALLOWED_DOMAINS=www.rdcetudes.com`. Its URL is the `base_url` below.
3. **Collaborators**: every editor needs a GitHub account added to the repository (*Settings → Collaborators*).
   Minimum permission for the editorial workflow: **Write** (it creates branches and pull requests). Prefer giving
   editors Write and keeping `master` protected so nothing is published without the PR being merged.
4. In `public/cms/config.yml` add `base_url: https://<authenticator-host>` under `backend`.

## Dry run before switching everyone

On a preview branch with the new backend: sign in with GitHub, create and publish an article, upload an image, edit an
existing guide, delete a draft. Check the PRs appear (the console's *Contenu* page lists them when `GITHUB_REPO` and
`GITHUB_TOKEN` are set).

## Switching over

1. Merge the change, ask each editor to sign in once with the button.
2. Netlify, Site configuration, Identity: *Disable*. Nothing uses it any more.

## Read-only integrations used by the console

| Variable | Used for |
|----------|----------|
| `GITHUB_REPO` (`owner/name`), `GITHUB_TOKEN` (fine-grained, read-only: *Pull requests* and *Metadata*) | pending CMS pull requests and the "Accès à l'éditeur" list on `/admin/equipe` |
| `NETLIFY_API_TOKEN`, `NETLIFY_SITE_ID` | last production deploy status on `/admin/contenu` |

None of them is required; each section shows "Non configuré" without its variables.
