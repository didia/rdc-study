import Link from 'next/link';

import {AiDecisionForm, type MessageTarget} from '@/components/admin/AiForms';
import styles from '@/components/admin/admin.module.scss';
import {requireStaff} from '@/lib/admin/auth';
import {formatDateTime, timeAgo} from '@/lib/admin/format';
import {t} from '@/lib/admin/i18n';
import {isAdmin} from '@/lib/admin/roles';
import {ADMIN_KINDS, describeProposal, PROPOSAL_KINDS, type ProposalKind} from '@/lib/ai/proposals';

const SELECT = '*, staff:staff_profiles!ai_proposals_staff_id_fkey(full_name), request:service_requests(id, reference, client:clients(first_name, last_name, email, phone_e164))';

export default async function ProposalsPage() {
  const {supabase, profile} = await requireStaff('agent');
  const now = new Date().toISOString();
  const [pending, decided] = await Promise.all([
    supabase.from('ai_proposals').select(SELECT).eq('status', 'pending').gt('expires_at', now).order('created_at').limit(100),
    supabase.from('ai_proposals').select(SELECT).neq('status', 'pending').order('decided_at', {ascending: false}).limit(20),
  ]);
  const stale = await supabase.rpc('ai_stale_proposals');
  if (pending.error || decided.error || stale.error) throw new Error('Proposals could not be read');
  const outdated = new Set(stale.data as string[]);
  // Two people may share a name: a merge shows what tells them apart.
  const merged = pending.data.filter((p) => p.kind === 'client_merge').flatMap((p) => [(p.payload as any).keep, (p.payload as any).drop] as string[]);
  const clients = merged.length ? await supabase.from('clients').select('id, first_name, last_name, email, phone, origin_country, created_at, requests:service_requests(reference)').in('id', merged) : null;
  if (clients?.error) throw new Error('Clients could not be read');
  const identity = (id: string) => {
    const c = clients?.data.find((row) => row.id === id);
    return c ? [`${c.first_name} ${c.last_name}`, c.email, c.phone, c.origin_country, formatDateTime(c.created_at), c.requests.map((r) => r.reference).join(', ')].filter(Boolean).join(' · ') : '?';
  };
  const kindLabel = (kind: string) => PROPOSAL_KINDS[kind as ProposalKind] ?? kind;

  return (
    <>
      <div className={styles.pageHeader}><h1>{t('admin.ai.proposals')}</h1></div>
      {pending.data.length === 0 && <p className={styles.muted}>{t('admin.ai.no-proposals')}</p>}
      {pending.data.map((p) => {
        const payload = p.payload as Record<string, any>;
        const request = p.request as unknown as {id: string; reference: string; client: {first_name: string; last_name: string; email: string | null; phone_e164: string | null} | null} | null;
        const name = request?.client ? `${request.client.first_name} ${request.client.last_name}` : '';
        const stale = outdated.has(p.id);
        if (p.kind === 'client_merge') Object.assign(payload, {keep_name: identity(payload.keep), drop_name: identity(payload.drop)});
        const message: MessageTarget | undefined = p.kind === 'message' && request
          ? {channel: payload.channel, phoneE164: request.client?.phone_e164 ?? null, email: request.client?.email ?? null, reference: request.reference, clientName: name}
          : undefined;
        return (
          <section key={p.id} id={p.id} className={styles.card}>
            <h2>{kindLabel(p.kind)}{request && <> · <Link href={`/admin/demandes/${request.id}`}>{request.reference}</Link> {name}</>}</h2>
            <p className={styles.muted}>{(p.staff as {full_name: string} | null)?.full_name}, via {p.via} · {timeAgo(p.created_at)}</p>
            <dl className={styles.facts}>
              {describeProposal(p.kind, payload).map((line) => (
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
