import 'server-only';

// Discovery and token endpoints are called by applications, not by a page with cookies: open CORS is expected.
export const OAUTH_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, MCP-Protocol-Version',
  'Cache-Control': 'no-store',
};
export const preflight = () => new Response(null, {status: 204, headers: OAUTH_HEADERS});

/** Public origin of a request (Netlify and local proxies forward the original host). */
export function originOf(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? url.host;
  const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(host);
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0] ?? (local ? 'http' : 'https');
  return `${proto}://${host}`;
}

export const MCP_PATH = '/api/mcp';
export const challenge = (origin: string) => `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource${MCP_PATH}"`;
