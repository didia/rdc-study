import * as Sentry from '@sentry/nextjs';

import {createSupabaseServiceClient} from '@/lib/admin/db/server';
import {sendEmail, staffEmail} from '@/lib/admin/notify';
import {OAUTH_HEADERS, originOf, preflight} from '@/lib/ai/http';
import {issueTokens} from '@/lib/ai/oauth';
import {isAiConfigured} from '@/lib/ai/session';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (!isAiConfigured()) return Response.json({error: 'temporarily_unavailable'}, {status: 503, headers: OAUTH_HEADERS});
  const origin = originOf(request);
  const service = createSupabaseServiceClient();
  try {
    const result = await issueTokens(new URLSearchParams(await request.text()), origin, async (name, args) => {
      const {data, error} = await service.rpc(name as any, args as any);
      if (error) throw new Error(error.message);
      return data;
    });
    if (result.connected) {
      // The person is told about every new connection, in case it was not them.
      try {
        const to = await staffEmail(result.connected.staffId);
        const lead = 'Une application vient d’être connectée à la console RDC Études avec votre compte.';
        const link = `${origin}/admin/ia`;
        if (to) await sendEmail({to, subject: 'RDC Études : nouvelle connexion d’un assistant', text: `${lead}\n\nSi ce n’est pas vous, coupez-la : ${link}`, html: `<p>${lead}</p><p>Si ce n’est pas vous, <a href="${link}">coupez-la ici</a>.</p>`});
      } catch (error) {
        Sentry.captureException(error, {tags: {area: 'notifications'}});
      }
    }
    return Response.json(result.body, {status: result.status, headers: OAUTH_HEADERS});
  } catch (error) {
    Sentry.captureException(error, {tags: {area: 'ai'}});
    return Response.json({error: 'temporarily_unavailable'}, {status: 503, headers: OAUTH_HEADERS});
  }
}
export {preflight as OPTIONS};
