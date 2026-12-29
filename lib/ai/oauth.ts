import {PERMISSION_CODES} from './policy';
import {challengeOf, hashSecret, isSecret, newSecret} from './tokens';

// OAuth 2.1 for public clients: dynamic registration, authorization code with PKCE, refresh tokens that work once.
// The person consents on /admin/ia/connecter, so the console's sign-in and second factor apply.

type Rpc = (name: string, args: Record<string, unknown>) => Promise<any>;
export type OAuthResult = {status: number; body: Record<string, unknown>};
const failure = (error: string, description: string, status = 400): OAuthResult => ({status, body: {error, error_description: description}});

export const authorizationServerMetadata = (origin: string) => ({
  issuer: origin,
  authorization_endpoint: `${origin}/admin/ia/connecter`,
  token_endpoint: `${origin}/api/ai/oauth/token`,
  registration_endpoint: `${origin}/api/ai/oauth/register`,
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
  authorization_response_iss_parameter_supported: true,
  scopes_supported: PERMISSION_CODES,
});

export const protectedResourceMetadata = (origin: string) => ({
  resource: `${origin}/api/mcp`,
  resource_name: 'RDC Études',
  authorization_servers: [origin],
  bearer_methods_supported: ['header'],
  scopes_supported: PERMISSION_CODES,
});

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/** https, a loopback address (command line tools), or the scheme of an application we support. */
export function isAllowedRedirect(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 500) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.hash || url.username || url.password) return false;
  if (url.protocol === 'https:') return true;
  if (url.protocol === 'http:') return LOOPBACK.has(url.hostname);
  return ['claude:', 'cursor:', 'vscode:'].includes(url.protocol);
}

const KNOWN_HOSTS: Record<string, string> = {'claude.ai': 'Claude', 'claude.com': 'Claude', 'chatgpt.com': 'ChatGPT', 'chat.openai.com': 'ChatGPT'};

/** Who really receives the access. The name an application gives itself proves nothing: only the address does. */
export function receiver(redirect: string): {known: string | null; local: boolean} {
  const url = new URL(redirect);
  return {known: url.protocol === 'https:' && !url.port ? KNOWN_HOSTS[url.hostname] ?? null : null, local: url.protocol === 'http:'};
}

/** RFC 8252: a command line tool picks a new port each time, so the port of a loopback address is not compared. */
export function redirectMatches(registered: string[], asked: string): boolean {
  if (registered.includes(asked)) return true;
  const loose = (value: string) => {
    const url = new URL(value);
    return url.protocol === 'http:' && LOOPBACK.has(url.hostname) ? `${url.hostname}${url.pathname}${url.search}` : null;
  };
  try {
    const wanted = loose(asked);
    return wanted !== null && registered.some((r) => loose(r) === wanted);
  } catch {
    return false;
  }
}

export const cleanName = (value: unknown) =>
  (typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) : '') || 'Assistant';

export function readRegistration(body: unknown): {name: string; redirectUris: string[]} | null {
  const input = (body ?? {}) as {client_name?: unknown; redirect_uris?: unknown};
  const uris = input.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every(isAllowedRedirect)) return null;
  const name = cleanName(input.client_name);
  return {name: name.length < 2 ? 'Assistant' : name, redirectUris: uris};
}

/** The resource asked for must be ours: a token for this server is not for another one. */
export const resourceOk = (resource: string | null, origin: string) => !resource || resource.replace(/\/$/, '') === `${origin}/api/mcp` || resource.replace(/\/$/, '') === origin;

export async function issueTokens(form: URLSearchParams, origin: string, rpc: Rpc): Promise<OAuthResult & {connected?: {staffId: string; grantId: string}}> {
  const client = form.get('client_id') ?? '';
  const invalid = () => failure('invalid_grant', 'The code or refresh token is not valid.');
  if (!/^[A-Za-z0-9_-]{10,60}$/.test(client)) return failure('invalid_client', 'Unknown client.', 401);
  if (!resourceOk(form.get('resource'), origin)) return failure('invalid_target', 'Unknown resource.');
  const access = newSecret();
  const refresh = newSecret();
  let result: any;

  if (form.get('grant_type') === 'authorization_code') {
    const code = form.get('code');
    const verifier = form.get('code_verifier') ?? '';
    if (!isSecret(code) || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return invalid();
    result = await rpc('ai_exchange_code', {
      p_hash: hashSecret(code), p_client: client, p_redirect: form.get('redirect_uri') ?? '', p_challenge: challengeOf(verifier),
      p_access: hashSecret(access), p_refresh: hashSecret(refresh),
    });
  } else if (form.get('grant_type') === 'refresh_token') {
    const old = form.get('refresh_token');
    if (!isSecret(old)) return invalid();
    result = await rpc('ai_refresh', {p_hash: hashSecret(old), p_client: client, p_access: hashSecret(access), p_refresh: hashSecret(refresh)});
  } else {
    return failure('unsupported_grant_type', 'Use authorization_code or refresh_token.');
  }
  if (!result) return invalid();
  return {
    status: 200,
    body: {access_token: access, token_type: 'Bearer', expires_in: 3600, refresh_token: refresh, scope: result.permissions.join(' ')},
    ...(result.grant_id ? {connected: {staffId: result.staff_id, grantId: result.grant_id}} : {}),
  };
}
