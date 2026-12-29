import Link from 'next/link';

import {AiAccessForm, AiRevokeForm, AiSwitchesForm, AiTokenForm} from '@/components/admin/AiForms';
import styles from '@/components/admin/admin.module.scss';
import {requireStaff} from '@/lib/admin/auth';
import {formatDate, formatDateTime, timeAgo} from '@/lib/admin/format';
import {t} from '@/lib/admin/i18n';
import {jobStates} from '@/lib/admin/jobs';
import {getRequestOrigin} from '@/lib/admin/origin';
import {listStaff} from '@/lib/admin/queries/requests';
import {isAdmin, ROLE_LABELS} from '@/lib/admin/roles';
import {isAiConfigured} from '@/lib/ai/session';
import {PERMISSIONS, permissionsForRole, type AiPermission} from '@/lib/ai/policy';

export default async function AiPage() {
  const {supabase, profile} = await requireStaff('agent');
  const admin = isAdmin(profile.role);
  const [origin, settings, access, grants, actions, staff, jobs, {data: aal}] = await Promise.all([
    getRequestOrigin(),
    supabase.from('ai_settings').select('*').maybeSingle(),
    supabase.from('ai_access').select('staff_id'),
    supabase.from('ai_grants').select('*, staff:staff_profiles(full_name)').is('revoked_at', null).gt('expires_at', new Date().toISOString()).order('created_at', {ascending: false}),
    supabase.from('ai_actions').select('*, staff:staff_profiles(full_name), request:service_requests(id, reference)').order('created_at', {ascending: false}).limit(50),
    admin ? listStaff(supabase) : Promise.resolve([]),
    jobStates(supabase as any),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);
  const enabled = settings.data?.enabled === true;
  const allowed = new Set((access.data ?? []).map((a) => a.staff_id));
  const secondFactor = aal?.currentLevel === 'aal2';
  const options = permissionsForRole(profile.role).map((code) => ({code, label: PERMISSIONS[code].label, byDefault: PERMISSIONS[code].byDefault}));

  return (
    <>
      <div className={styles.pageHeader}>
        <h1>{t('admin.ai.title')}</h1>
        <Link href="/admin/ia/propositions" className={styles.button}>{t('admin.ai.proposals')}</Link>
      </div>
      <p className={styles.muted} style={{marginBottom: 16}}>{t('admin.ai.lead')}</p>
      {!isAiConfigured() && <p className={styles.alertInfo}>{t('admin.ai.not-configured')}</p>}
      {!secondFactor && <p className={styles.alertInfo}>{t('admin.ai.second-factor')} <Link href="/admin/securite">{t('admin.nav.security')}</Link></p>}

      {admin && (
        <section className={styles.card}>
          <h2>{t('admin.ai.switches')}</h2>
          <AiSwitchesForm enabled={enabled} actions={settings.data?.actions_enabled === true} />
        </section>
      )}

      {admin && (
        <section className={styles.card}>
          <h2>{t('admin.ai.people')}</h2>
          <ul className={styles.countList}>
            {staff.filter((s) => s.role === 'admin' || s.role === 'agent').map((s) => (
              <li key={s.id}>
                <span>{s.full_name} <span className={styles.muted}>({ROLE_LABELS[s.role]})</span></span>
                <AiAccessForm staffId={s.id} name={s.full_name} allowed={allowed.has(s.id)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={styles.card}>
        <h2>{t('admin.ai.connect')}</h2>
        {!enabled || !allowed.has(profile.id) ? (
          <p className={styles.muted}>{t('admin.ai.closed')}</p>
        ) : (
          <>
            <p>{t('admin.ai.connect-app')} <strong>{origin}/api/mcp</strong></p>
            <details className={styles.details}>
              <summary>{t('admin.ai.connect-cli')}</summary>
              <AiTokenForm options={options} endpoint={`${origin}/api/mcp`} />
            </details>
          </>
        )}
      </section>

      <section className={styles.card}>
        <h2>{t('admin.ai.connections')}</h2>
        {(grants.data ?? []).length === 0 && <p className={styles.muted}>{t('admin.ai.none')}</p>}
        <ul className={styles.countList}>
          {(grants.data ?? []).map((g) => (
            <li key={g.id}>
              <span>
                <strong>{g.name}</strong> · {(g.staff as {full_name: string} | null)?.full_name}
                <br />
                <span className={styles.muted}>
                  {g.permissions.map((p) => PERMISSIONS[p as AiPermission]?.label ?? p).join(' · ')}
                  <br />
                  {t('admin.ai.last-used', {ago: g.last_used_at ? timeAgo(g.last_used_at) : '—', date: formatDate(g.expires_at)})}
                </span>
              </span>
              <AiRevokeForm grantId={g.id} name={g.name} />
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.card}>
        <h2>{t('admin.ai.jobs')}</h2>
        <ul className={styles.countList}>
          {Object.entries(jobs).map(([job, s]) => (
            <li key={job}><span>{t(`admin.ai.job.${job}`)}</span><span>{t(`admin.ai.state.${s.state}`)}{s.last ? ` · ${timeAgo(s.last)}` : ''}</span></li>
          ))}
        </ul>
      </section>

      <section className={styles.card}>
        <h2>{t('admin.ai.journal')}</h2>
        <p className={styles.muted}>{t('admin.ai.journal-hint')}</p>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead><tr><th>{t('admin.ai.when')}</th><th>{t('admin.ai.who')}</th><th>{t('admin.ai.tool')}</th><th>{t('admin.requests.reference')}</th><th>{t('admin.ai.outcome')}</th></tr></thead>
            <tbody>
              {(actions.data ?? []).map((a) => {
                const request = a.request as {id: string; reference: string} | null;
                return (
                  <tr key={a.id}>
                    <td>{formatDateTime(a.created_at)}</td>
                    <td>{(a.staff as {full_name: string} | null)?.full_name}, via {a.via}</td>
                    <td>{a.tool}</td>
                    <td>{request ? <Link href={`/admin/demandes/${request.id}`}>{request.reference}</Link> : '—'}</td>
                    <td>{t(`admin.ai.outcome.${a.outcome}`)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
