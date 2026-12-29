import * as Sentry from '@sentry/nextjs';

import {challenge, OAUTH_HEADERS, originOf, preflight} from '@/lib/ai/http';
import {authenticate, mcpHandlerFor} from '@/lib/ai/server';
import {isAiConfigured} from '@/lib/ai/session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Access for AI assistants (Model Context Protocol). See documentation/ai-access.md.
async function handle(request: Request) {
  if (!isAiConfigured()) return Response.json({error: 'not_configured'}, {status: 503});
  const origin = originOf(request);
  try {
    const grant = await authenticate(request);
    if (!grant) return Response.json({error: 'invalid_token'}, {status: 401, headers: {...OAUTH_HEADERS, 'WWW-Authenticate': challenge(origin)}});
    return await mcpHandlerFor(grant, origin)(request);
  } catch (error) {
    Sentry.captureException(error, {tags: {area: 'ai'}});
    return Response.json({error: 'unavailable'}, {status: 503});
  }
}

export {handle as GET, handle as POST, handle as DELETE, preflight as OPTIONS};
