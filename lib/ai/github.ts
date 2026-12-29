import 'server-only';

const REPO = process.env.GITHUB_REPOSITORY_NAME || 'didia/rdc-study';

export const canProposeContent = () => !!process.env.GITHUB_CONTENT_TOKEN;

async function api(path: string, init: RequestInit = {}) {
  const token = process.env.GITHUB_CONTENT_TOKEN;
  const response = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'rdcetudes-console',
      ...(token ? {Authorization: `Bearer ${token}`} : {}),
    },
    signal: AbortSignal.timeout(10_000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`GitHub ${response.status}`);
  return response.json();
}

/** One branch, one file, one pull request. CI checks it and a person merges. */
export async function openContentPullRequest(args: {path: string; content: string; title: string; body: string; branch: string}): Promise<{url: string; number: number}> {
  const base = await api('/git/ref/heads/master');
  await api('/git/refs', {method: 'POST', body: JSON.stringify({ref: `refs/heads/${args.branch}`, sha: base.object.sha})});
  let sha: string | undefined;
  try {
    sha = (await api(`/contents/${encodeURI(args.path)}?ref=${args.branch}`)).sha;
  } catch {
    // new file
  }
  await api(`/contents/${encodeURI(args.path)}`, {
    method: 'PUT',
    body: JSON.stringify({message: args.title, content: Buffer.from(args.content).toString('base64'), branch: args.branch, sha}),
  });
  const pull = await api('/pulls', {method: 'POST', body: JSON.stringify({title: args.title, body: args.body, head: args.branch, base: 'master'})});
  return {url: pull.html_url, number: pull.number};
}

export type WorkflowState = {conclusion: string; at: string; url: string} | 'unknown';
export async function lastWorkflowRun(file: string): Promise<WorkflowState> {
  try {
    const run = (await api(`/actions/workflows/${file}/runs?branch=master&status=completed&per_page=1`)).workflow_runs?.[0];
    return run ? {conclusion: run.conclusion, at: run.updated_at, url: run.html_url} : 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function openContentPulls(): Promise<{title: string; url: string; since: string}[] | 'unknown'> {
  try {
    const pulls = await api('/pulls?state=open&per_page=50');
    return pulls.filter((p: any) => /^(content|contenu)\//.test(p.head.ref)).map((p: any) => ({title: p.title, url: p.html_url, since: p.created_at}));
  } catch {
    return 'unknown';
  }
}
