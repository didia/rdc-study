import {NextResponse} from 'next/server';

import {createSupabaseServiceClient} from '@/lib/admin/db/server';
import {getServiceRoleKey, isAdminConfigured} from '@/lib/admin/env';
import {jobStates} from '@/lib/admin/jobs';

export const dynamic = 'force-dynamic';

// Uptime probe. `ok` only says that the site answers. `jobs` gives the state of the scheduled jobs (a word each, no
// personal data) so that the site monitor also sees a job that failed or did not run.
export async function GET() {
  let jobs: Record<string, string> | 'unconfigured' | 'unknown' = 'unconfigured';
  if (isAdminConfigured() && getServiceRoleKey()) {
    try {
      jobs = Object.fromEntries(Object.entries(await jobStates(createSupabaseServiceClient())).map(([job, {state}]) => [job, state]));
    } catch {
      jobs = 'unknown';
    }
  }
  return NextResponse.json({ok: true, version: process.env.APP_VERSION || null, jobs}, {headers: {'Cache-Control': 'no-store'}});
}
