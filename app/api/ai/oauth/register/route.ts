import {randomBytes} from 'crypto';

import {createSupabaseServiceClient} from '@/lib/admin/db/server';
import {OAUTH_HEADERS, preflight} from '@/lib/ai/http';
import {readRegistration} from '@/lib/ai/oauth';
import {isAiConfigured} from '@/lib/ai/session';
import {hashSecret} from '@/lib/ai/tokens';

export const runtime = 'nodejs';
const reply = (body: unknown, status: number) => Response.json(body, {status, headers: OAUTH_HEADERS});

// Anyone may register an application: it gives no access until a staff member consents.
export async function POST(request: Request) {
  if (!isAiConfigured()) return reply({error: 'temporarily_unavailable'}, 503);
  const service = createSupabaseServiceClient();
  const {data: settings} = await service.from('ai_settings').select('enabled').maybeSingle();
  if (!settings?.enabled) return reply({error: 'temporarily_unavailable'}, 503);
  const address = request.headers.get('x-nf-client-connection-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  const {data: allowed} = await service.rpc('check_rate_limit', {p_key: `ai-register:${hashSecret(address).slice(0, 32)}`, p_limit: 10, p_window_seconds: 3600});
  if (!allowed) return reply({error: 'temporarily_unavailable'}, 429);
  const input = readRegistration(await request.json().catch(() => null));
  if (!input) return reply({error: 'invalid_redirect_uri'}, 400);
  const id = randomBytes(18).toString('base64url');
  const {error} = await service.from('ai_oauth_clients').insert({id, name: input.name, redirect_uris: input.redirectUris});
  if (error) return reply({error: 'temporarily_unavailable'}, 503);
  return reply({client_id: id, client_name: input.name, redirect_uris: input.redirectUris, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none'}, 201);
}
export {preflight as OPTIONS};
