import * as Sentry from '@sentry/nextjs';
import {NextResponse, type NextRequest} from 'next/server';

import {createSupabaseServiceClient} from '@/lib/admin/db/server';
import {isAdminConfigured} from '@/lib/admin/env';
import {recordJob} from '@/lib/admin/jobs';
import {drainStorageQueue, getRetentionSettings, retentionFailed, runRetention} from '@/lib/admin/retention';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Monthly retention sweep (scheduled function). Until `retention_auto` is switched on in /admin/confidentialite it only
// records how many clients *would* be anonymised (dry run), so the first real run is never a surprise.
// A failure answers 500 (and records nothing as a clean month) so the scheduled run turns red.
export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return new NextResponse('Unauthorized', {status: 401});
  if (!isAdminConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ok: true, skipped: 'not configured'});

  const service = createSupabaseServiceClient();
  try {
    return await recordJob(service, 'retention', () => sweep(service), (response) => ({ok: response.ok}));
  } catch (error) {
    Sentry.captureException(error, {tags: {area: 'retention'}});
    return NextResponse.json({ok: false, error: 'retention failed'}, {status: 500});
  }
}

async function sweep(service: ReturnType<typeof createSupabaseServiceClient>) {
  // Journal of the assistants (12 months), dead tokens, old proposals.
  const {error: cleanupError} = await service.rpc('ai_cleanup');
  if (cleanupError) throw cleanupError;
  const {months, auto} = await getRetentionSettings(service);
  if (!auto) {
    const {data, error} = await service.rpc('fn_retention_candidates', {p_months: months});
    if (error) throw error;
    // Nobody is anonymised, but the files of those a person already anonymised must go.
    const files = await drainStorageQueue(service);
    await service.from('audit_events').insert({type: 'retention_dry_run', metadata: {months, candidates: (data ?? []).length, ...files}});
    return NextResponse.json({ok: files.failed === 0, dryRun: true, candidates: (data ?? []).length, ...files}, {status: files.failed ? 500 : 200});
  }
  const result = await runRetention(service, months);
  await service.from('audit_events').insert({type: 'retention_run', metadata: {months, ...result}});
  return NextResponse.json({ok: !retentionFailed(result), ...result}, {status: retentionFailed(result) ? 500 : 200});
}
