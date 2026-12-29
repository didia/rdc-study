import 'server-only';

import type {createSupabaseServiceClient} from './db/server';

type Service = ReturnType<typeof createSupabaseServiceClient>;

// Longest normal silence of each scheduled job, in hours. Beyond that it is late: a missed run is a failure too.
export const JOBS = {digest: 26, retention: 32 * 24} as const;
export type JobName = keyof typeof JOBS;
export type JobState = 'ok' | 'failed' | 'late' | 'unknown';

/** Records the run whatever happens. `result` decides if it went well. */
export async function recordJob<T>(service: Service, job: JobName, run: () => Promise<T>, summary: (result: T) => {ok: boolean; detail?: Record<string, number | boolean>}): Promise<T> {
  const {data} = await service.from('job_runs').insert({job}).select('id').single();
  const finish = async (ok: boolean, detail: Record<string, unknown> = {}) => {
    if (data) await service.from('job_runs').update({ok, detail: detail as any, finished_at: new Date().toISOString()}).eq('id', data.id);
  };
  try {
    const result = await run();
    const {ok, detail} = summary(result);
    await finish(ok, detail);
    return result;
  } catch (error) {
    await finish(false);
    throw error;
  }
}

export function jobState(job: JobName, last: {started_at: string; ok: boolean | null} | undefined, now = Date.now()): JobState {
  if (!last) return 'unknown';
  const age = (now - new Date(last.started_at).getTime()) / 3_600_000;
  if (age > JOBS[job]) return 'late';
  if (last.ok === null) return age > 1 ? 'failed' : 'ok'; // still running, or cut in the middle
  return last.ok ? 'ok' : 'failed';
}

export async function jobStates(db: {from: Service['from']}): Promise<Record<JobName, {state: JobState; last: string | null}>> {
  const entries = await Promise.all(
    (Object.keys(JOBS) as JobName[]).map(async (job) => {
      const {data, error} = await db.from('job_runs').select('started_at, ok').eq('job', job).order('started_at', {ascending: false}).limit(1);
      return [job, {state: error ? 'unknown' : jobState(job, data?.[0]), last: data?.[0]?.started_at ?? null}] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<JobName, {state: JobState; last: string | null}>;
}
