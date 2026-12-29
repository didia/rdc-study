// Read-only check of a running site: `npm run smoke -- https://www.rdcetudes.com [commit]`.
// With a commit, waits until that version is served (after a merge, Netlify needs a few minutes).
const base = (process.argv[2] ?? 'https://www.rdcetudes.com').replace(/\/$/, '');
const expected = process.argv[3];
const get = (path, redirect = 'manual') => fetch(base + path, {redirect, signal: AbortSignal.timeout(20_000)});

if (expected) {
  const until = Date.now() + 12 * 60_000;
  for (;;) {
    const body = await get('/api/requests/health').then((r) => r.json()).catch(() => null);
    if (body?.version === expected) break;
    if (Date.now() > until) {
      console.error(`Version ${expected} is still not online (serving ${body?.version ?? 'unknown'}).`);
      process.exit(1);
    }
    await new Promise((resolve) => setTimeout(resolve, 15_000));
  }
}

const checks = [
  ['/', 200, 'RDC'],
  ['/bourses', 200, 'Trouver une bourse'],
  ['/guides', 200, 'guide'],
  ['/accompagnement', 200, null],
  ['/nos-services', 200, 'Consultation'],
  ['/cms', 200, 'sveltia-cms', 'follow'], // Netlify redirects to /cms/, a local server does not
  ['/admin/login', 200, 'console'],
  ['/admin', 307, null],
  ['/api/requests/health', 200, '"ok":true'],
  ['/sitemap.xml', 200, 'sitemap']
];
const results = await Promise.all(
  checks.map(async ([path, status, text, redirect]) => {
    try {
      const response = await get(path, redirect);
      const body = await response.text();
      const problem = response.status !== status ? `status ${response.status}, expected ${status}` : text && !body.includes(text) ? `"${text}" not found` : null;
      return {path, problem};
    } catch (error) {
      return {path, problem: error.message};
    }
  })
);
for (const {path, problem} of results) console.log(`${problem ? 'FAILED' : 'ok    '} ${path}${problem ? `: ${problem}` : ''}`);

// Scheduled jobs: only a state, no detail. "unconfigured" is expected until the console has its database.
const health = await get('/api/requests/health').then((r) => r.json()).catch(() => ({}));
const late = Object.entries(health.jobs ?? {}).filter(([, state]) => state === 'failed' || state === 'late');
for (const [job, state] of late) console.log(`FAILED job ${job}: ${state}`);

process.exit(results.some((r) => r.problem) || late.length ? 1 : 0);
