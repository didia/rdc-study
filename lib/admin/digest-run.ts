import 'server-only';
import * as Sentry from '@sentry/nextjs';

import type {createSupabaseServiceClient} from './db/server';
import {contentStatus, readContentItems} from '../content-status';
import {jobStates} from './jobs';
import {formatCents} from './money';
import {buildDigest, DIGEST_ROLES, digestEmail, digestIsEmpty, type DigestNote, type DigestRequest} from './digest';
import {sendEmail, siteBaseUrl, staffEmail} from './notify';

type Service = ReturnType<typeof createSupabaseServiceClient>;

// PostgREST caps every response at `max_rows` (1 000), so the open requests are read page by page.
const PAGE = 1000;
const MAX_PAGES = 10;

async function readOpenRequests(service: Service, open: string[]): Promise<DigestRequest[]> {
  const requests: DigestRequest[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const {data, error} = await service
      .from('service_requests')
      .select('id, reference, status, assigned_to, next_follow_up_at, last_activity_at, client:clients(first_name, last_name)')
      .in('status', open)
      .order('id')
      .range(page * PAGE, (page + 1) * PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as any[];
    requests.push(
      ...rows.map((r) => ({
        id: r.id,
        reference: r.reference,
        status: r.status,
        assigned_to: r.assigned_to,
        next_follow_up_at: r.next_follow_up_at,
        last_activity_at: r.last_activity_at,
        clientName: r.client ? `${r.client.first_name} ${r.client.last_name}` : '',
      })),
    );
    if (rows.length < PAGE) return requests;
  }
  // A truncated list mailed as if complete is worse than a failed run.
  throw new Error(`Digest: more than ${MAX_PAGES * PAGE} open requests`);
}

const DAY = 86_400_000;

/** Notes for admins: scheduled jobs in trouble, scholarships about to close. */
async function platformNotes(service: Service, now: number): Promise<DigestNote[]> {
  const notes: DigestNote[] = [];
  const jobs = await jobStates(service);
  // The digest is running right now: only the other jobs can be late.
  if (jobs.retention.state === 'failed' || jobs.retention.state === 'late') notes.push({text: 'La tâche mensuelle de conservation des données est en échec ou en retard', path: '/admin/ia'});
  const content = contentStatus(readContentItems(), now);
  for (const item of content.expiringSoon.filter((i) => i.deadline! <= new Date(now + 7 * DAY).toISOString().slice(0, 10))) {
    notes.push({text: `Bourse bientôt close (${item.deadline}) : ${item.title}`, path: `/bourses/${item.slug}`});
  }
  if (content.open < 5) notes.push({text: `Seulement ${content.open} bourse(s) ouverte(s) sur le site, ${content.expired.length} expirée(s)`, path: '/admin/contenu'});
  return notes;
}

/** Monday only: the last seven days in a few lines. */
async function weeklyReview(service: Service, now: number): Promise<string[]> {
  if (new Date(now).getUTCDay() !== 1) return [];
  const range = {p_from: new Date(now - 7 * DAY).toISOString(), p_to: new Date(now).toISOString()};
  const [created, won, speed, revenue] = await Promise.all([
    service.from('service_requests').select('id', {count: 'exact', head: true}).gte('submitted_at', range.p_from),
    service.from('request_events').select('request_id').eq('type', 'status_change').eq('to_status', 'deposit_paid').gte('created_at', range.p_from).limit(1000),
    service.rpc('fn_speed', range),
    service.rpc('fn_revenue_by', {p_dimension: 'month', ...range}),
  ]);
  const error = created.error ?? won.error ?? speed.error ?? revenue.error;
  if (error) throw error;
  const money: Record<string, number> = {};
  for (const row of revenue.data ?? []) money[row.currency] = (money[row.currency] ?? 0) + Number(row.net_cents);
  const hours = speed.data?.[0]?.median_hours_to_contact;
  return [
    `${created.count ?? 0} nouvelle(s) demande(s)`,
    `${new Set((won.data ?? []).map((e) => e.request_id)).size} acompte(s) obtenu(s)`,
    hours == null ? 'Délai de première réponse : pas de donnée' : `Délai médian de première réponse : ${hours} h (objectif 24 h)`,
    `Encaissé : ${Object.entries(money).map(([currency, cents]) => formatCents(cents, currency)).join(' + ') || 'rien'}`,
  ];
}

/**
 * Sends the morning digest. Throws when a read fails (nothing is mailed from partial data); a failure for
 * one recipient is reported and counted, and the others still get theirs.
 */
export async function runDigest(service: Service, now = Date.now()): Promise<{sent: number; failed: number}> {
  const [{data: statuses, error: statusError}, {data: staff, error: staffError}] = await Promise.all([
    service.from('request_statuses').select('code, stage'),
    service.from('staff_profiles').select('id, full_name, role').eq('active', true).eq('notify_digest', true).in('role', [...DIGEST_ROLES]),
  ]);
  if (statusError) throw statusError;
  if (staffError) throw staffError;

  const open = (statuses ?? []).filter((s) => s.stage === 'open').map((s) => s.code);
  if (open.length === 0) throw new Error('Digest: no open request status found');
  const requests = await readOpenRequests(service, open);

  // Extras never stop the digest: they are reported and left out.
  const extra = async <T>(read: () => Promise<T[]>): Promise<T[]> => {
    try {
      return await read();
    } catch (error) {
      Sentry.captureException(error, {tags: {area: 'notifications'}});
      return [];
    }
  };
  const [notes, review, waiting] = await Promise.all([
    extra(() => platformNotes(service, now)),
    extra(() => weeklyReview(service, now)),
    extra(async () => {
      const {data, error} = await service.from('ai_proposals').select('staff_id').eq('status', 'pending').gt('expires_at', new Date(now).toISOString());
      if (error) throw error;
      return data;
    }),
  ]);

  let sent = 0;
  let failed = 0;
  for (const person of staff ?? []) {
    try {
      const digest = buildDigest(requests, person.id, person.role);
      const mine = waiting.filter((p) => person.role === 'admin' || p.staff_id === person.id).length;
      digest.notes = [...(mine ? [{text: `${mine} proposition(s) d’un assistant à décider`, path: '/admin/ia/propositions'}] : []), ...(person.role === 'admin' ? notes : [])];
      digest.review = person.role === 'admin' ? review : [];
      if (digestIsEmpty(digest)) continue;
      const to = await staffEmail(person.id);
      if (to && (await sendEmail({to, ...digestEmail(person.full_name.split(' ')[0], digest, siteBaseUrl())}))) sent += 1;
    } catch (error) {
      failed += 1;
      Sentry.captureException(error, {tags: {area: 'notifications'}});
    }
  }
  return {sent, failed};
}
