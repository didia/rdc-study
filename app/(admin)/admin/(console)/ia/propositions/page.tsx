import Link from 'next/link';

import {AiDecisionForm, AiFinishForm, type MessageTarget} from '@/components/admin/AiForms';
import styles from '@/components/admin/admin.module.scss';
import {requireStaff} from '@/lib/admin/auth';
import {packageLabel} from '@/lib/admin/catalogue';
import {nextFollowUpOnStatusChange} from '@/lib/admin/followup';
import {formatDate, formatDateTime, timeAgo} from '@/lib/admin/format';
import {t} from '@/lib/admin/i18n';
import {effectivePrice, formatCents, kindLabel as paymentLabel} from '@/lib/admin/money';
import {isAdmin} from '@/lib/admin/roles';
import {serviceLabel} from '@/lib/admin/vocab';
import {ADMIN_KINDS, describeProposal, PROPOSAL_KINDS, type ProposalContext, type ProposalKind} from '@/lib/ai/proposals';

const SELECT = '*, staff:staff_profiles!ai_proposals_staff_id_fkey(full_name), decider:staff_profiles!ai_proposals_decided_by_fkey(full_name), request:service_requests(id, reference, service_type, package_slug, next_follow_up_at, quoted_price_cents, agreed_price_cents, agreed_currency, client:clients(first_name, last_name, email, phone_e164))';

export default async function ProposalsPage() {
  const {supabase, profile} = await requireStaff('agent');
  const now = new Date().toISOString();
  const [pending, running, decided] = await Promise.all([
    supabase.from('ai_proposals').select(SELECT).eq('status', 'pending').gt('expires_at', now).order('created_at').limit(100),
    supabase.from('ai_proposals').select(SELECT).eq('status', 'running').order('decided_at').limit(100),
    supabase.from('ai_proposals').select(SELECT).not('status', 'in', '(pending,running)').order('decided_at', {ascending: false}).limit(20),
  ]);
  const [stale, addresses] = await Promise.all([supabase.rpc('ai_stale_proposals'), supabase.rpc('ai_message_addresses', {p_ids: (running.data ?? []).map((p) => p.id)})]);
  if (pending.error || running.error || decided.error || stale.error || addresses.error) throw new Error('Proposals could not be read');
  const outdated = new Set(stale.data as string[]);
  // Only what the database confirmed: this person took the message, and the address is still the approved one.
  const confirmed = new Map(addresses.data.map((a) => [a.id, a.address as string | null]));
  // Two people may share a name: a merge shows what tells them apart.
  const merged = pending.data.filter((p) => p.kind === 'client_merge').flatMap((p) => [(p.payload as any).keep, (p.payload as any).drop] as string[]);
  const clients = merged.length ? await supabase.from('clients').select('id, first_name, last_name, email, phone, origin_country, created_at, requests:service_requests(reference)').in('id', merged) : null;
  if (clients?.error) throw new Error('Clients could not be read');
  const identity = (id: string) => {
    const c = clients?.data.find((row) => row.id === id);
    return c ? [`${c.first_name} ${c.last_name}`, c.email, c.phone, c.origin_country, formatDateTime(c.created_at), c.requests.map((r) => r.reference).join(', ')].filter(Boolean).join(' · ') : '?';
  };
  // What each decision also does, read now: the follow-up it moves, the payments already there, the terms of a contract.
  const ofKind = (kind: string) => pending.data.filter((p) => p.kind === kind);
  const paid = ofKind('payment').map((p) => p.request_id!);
  const [stages, payments, deposit, template] = await Promise.all([
    supabase.from('request_statuses').select('code, stage'),
    paid.length ? supabase.from('payments').select('request_id, kind, amount_cents, currency, paid_at').in('request_id', paid).is('voided_at', null).order('paid_at') : null,
    supabase.from('app_settings').select('value').eq('key', 'deposit_share').maybeSingle(),
    supabase.from('document_templates').select('title, version').eq('kind', 'contract').order('version', {ascending: false}).limit(1).maybeSingle(),
  ]);
  if (stages.error || payments?.error || deposit.error || template.error) throw new Error('Context could not be read');
  const contextOf = (p: (typeof pending.data)[number], request: any): ProposalContext => {
    if (p.kind === 'payment') return {payments: payments!.data.filter((x) => x.request_id === p.request_id).map((x) => `${formatDate(x.paid_at)} : ${paymentLabel(x.kind)} de ${formatCents(x.amount_cents, x.currency)}`)};
    if (p.kind === 'close') {
      const status = (p.payload as any).status;
      const next = nextFollowUpOnStatusChange(stages.data.find((s) => s.code === status)?.stage, status, 'auto');
      const day = (at: string | Date | null) => (at ? formatDate(new Date(at).toISOString()) : 'aucune');
      return next.set && (next.value || request?.next_follow_up_at) ? {followUp: {before: day(request?.next_follow_up_at ?? null), after: day(next.value)}} : {};
    }
    if (p.kind === 'document' && request) {
      const price = effectivePrice(request);
      return {contract: {
        client: `${request.client?.first_name} ${request.client?.last_name}`, package: request.package_slug ? packageLabel(request.package_slug) : serviceLabel(request.service_type),
        price: price == null ? 'aucun' : formatCents(price, request.agreed_currency), deposit: `${Math.round(Number(deposit.data?.value ?? 0.5) * 100)} %`,
        template: template.data ? `${template.data.title}, version ${template.data.version}` : 'aucun',
      }};
    }
    return {};
  };
  const messageOf = (p: {kind: string; payload: unknown}, request: any): MessageTarget | undefined => p.kind === 'message' && request
    ? {channel: (p.payload as any).channel, phoneE164: request.client?.phone_e164 ?? null, email: request.client?.email ?? null, reference: request.reference, clientName: request.client ? `${request.client.first_name} ${request.client.last_name}` : ''}
    : undefined;
  // Seconds are normal for a document or a pull request; two minutes mean it was interrupted.
  const unfinished = running.data.filter((p) => p.kind === 'message' || Date.parse(p.decided_at!) < Date.parse(now) - 120_000);
  const kindLabel = (kind: string) => PROPOSAL_KINDS[kind as ProposalKind] ?? kind;

  return (
    <>
      <div className={styles.pageHeader}><h1>{t('admin.ai.proposals')}</h1></div>
      {unfinished.length > 0 && (
        <section className={styles.card} aria-label={t('admin.ai.to-finish')}>
          <h2>{t('admin.ai.to-finish')}</h2>
          {unfinished.map((p) => {
            const request = p.request as any;
            return (
              <div key={p.id} id={p.id} className={styles.field}>
                <h3>{kindLabel(p.kind)}{request && <> · <Link href={`/admin/demandes/${request.id}`}>{request.reference}</Link> {request.client?.first_name} {request.client?.last_name}</>}</h3>
                <p className={styles.muted}>{t('admin.ai.taken-by', {name: (p.decider as {full_name: string} | null)?.full_name ?? '?', ago: timeAgo(p.decided_at)})}</p>
                {/* Only the person who took a message can send it: two links would be two messages. */}
                <AiFinishForm
                  proposalId={p.id} body={(p.payload as any).body} message={messageOf(p, request)} address={confirmed.get(p.id) ?? null}
                  link={confirmed.has(p.id) ? 'yes' : p.decided_by === profile.id ? 'changed' : 'other'}
                />
              </div>
            );
          })}
        </section>
      )}
      {pending.data.length === 0 && unfinished.length === 0 && <p className={styles.muted}>{t('admin.ai.no-proposals')}</p>}
      {pending.data.map((p) => {
        const payload = p.payload as Record<string, any>;
        const request = p.request as unknown as {id: string; reference: string; client: {first_name: string; last_name: string; email: string | null; phone_e164: string | null} | null} | null;
        const name = request?.client ? `${request.client.first_name} ${request.client.last_name}` : '';
        const stale = outdated.has(p.id);
        if (p.kind === 'client_merge') Object.assign(payload, {keep_name: identity(payload.keep), drop_name: identity(payload.drop)});
        const message = messageOf(p, request);
        return (
          <section key={p.id} id={p.id} className={styles.card}>
            <h2>{kindLabel(p.kind)}{request && <> · <Link href={`/admin/demandes/${request.id}`}>{request.reference}</Link> {name}</>}</h2>
            <p className={styles.muted}>{(p.staff as {full_name: string} | null)?.full_name}, via {p.via} · {timeAgo(p.created_at)}</p>
            <dl className={styles.facts}>
              {describeProposal(p.kind, payload, contextOf(p, request)).map((line) => (
                <div key={line.label} style={{display: 'contents'}}>
                  <dt>{line.label}</dt>
                  <dd style={{whiteSpace: 'pre-wrap'}}>{line.before !== undefined && <><s>{line.before}</s><br /></>}<strong>{line.after}</strong></dd>
                </div>
              ))}
              <dt>{t('admin.ai.why')}</dt>
              <dd style={{whiteSpace: 'pre-wrap'}}>{p.reason}</dd>
            </dl>
            {stale && <p className={styles.alertInfo}>{t('admin.ai.changed')}</p>}
            <AiDecisionForm proposalId={p.id} message={message} body={payload.body} outdated={stale} canApprove={(isAdmin(profile.role) || !ADMIN_KINDS.includes(p.kind as ProposalKind))} />
          </section>
        );
      })}

      <section className={styles.card}>
        <h2>{t('admin.ai.recent')}</h2>
        <ul className={styles.countList}>
          {decided.data.map((p) => {
            const request = p.request as unknown as {id: string; reference: string} | null;
            return (
              <li key={p.id}>
                <span>{formatDateTime(p.decided_at)} · {kindLabel(p.kind)}{request && <> · <Link href={`/admin/demandes/${request.id}`}>{request.reference}</Link></>}</span>
                <span className={styles.muted}>{t(`admin.ai.status.${p.status}`)}{p.status === 'failed' && p.result ? ` : ${p.result}` : ''}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
