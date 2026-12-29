import 'server-only';
import {createHmac, createPrivateKey, sign} from 'crypto';
import {createClient} from '@supabase/supabase-js';

import type {Database} from '../admin/db/types';
import {getServiceRoleKey, getSupabasePublicConfig} from '../admin/env';

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Signing needs the project's JWT secret, or an ES256 private key (JWK) added to its signing keys. */
export const isAiConfigured = () =>
  !!getSupabasePublicConfig() && !!getServiceRoleKey() && !!(process.env.SUPABASE_JWT_SECRET || process.env.SUPABASE_JWT_PRIVATE_JWK);

/** A 60 second session for the Postgres role `ai_assistant`. It never leaves the server. */
export function signSession(staffId: string, grantId: string, now = Math.floor(Date.now() / 1000)): string {
  const claims = {sub: staffId, role: 'ai_assistant', aud: 'authenticated', aal: 'aal2', ai_grant: grantId, iat: now, exp: now + 60};
  const jwkText = process.env.SUPABASE_JWT_PRIVATE_JWK;
  if (jwkText) {
    const jwk = JSON.parse(jwkText);
    const body = `${encode({alg: 'ES256', typ: 'JWT', kid: jwk.kid})}.${encode(claims)}`;
    const signature = sign('sha256', Buffer.from(body), {key: createPrivateKey({key: jwk, format: 'jwk'}), dsaEncoding: 'ieee-p1363'});
    return `${body}.${signature.toString('base64url')}`;
  }
  const secret = process.env.SUPABASE_JWT_SECRET;
  if (!secret) throw new Error('AI access is not configured');
  const body = `${encode({alg: 'HS256', typ: 'JWT'})}.${encode(claims)}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}

/** Database client of an assistant: row security and column grants of `ai_assistant` decide everything. */
export function createAiClient(staffId: string, grantId: string) {
  const config = getSupabasePublicConfig();
  if (!config) throw new Error('Supabase is not configured');
  return createClient<Database>(config.url, config.anonKey, {accessToken: async () => signSession(staffId, grantId)});
}
export type AiClient = ReturnType<typeof createAiClient>;
