import {redirect} from 'next/navigation';

import {AiConsentForm} from '@/components/admin/AiForms';
import {AuthCard} from '@/components/admin/AuthCard';
import styles from '@/components/admin/admin.module.scss';
import {getStaffContext} from '@/lib/admin/auth';
import {t} from '@/lib/admin/i18n';
import {getRequestOrigin} from '@/lib/admin/origin';
import {hasRole} from '@/lib/admin/roles';
import {isAllowedRedirect, receiver, redirectMatches, resourceOk} from '@/lib/ai/oauth';
import {PERMISSIONS, requestedPermissions} from '@/lib/ai/policy';

// An application (Claude, ChatGPT) sends its user here to ask for access. Sign-in and second factor come first.
export default async function ConnectPage({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const raw = await searchParams;
  const problem = (key: string) => (
    <AuthCard title={t('admin.ai.consent-title')}><p className={styles.alertError} role="alert">{t(key)}</p></AuthCard>
  );
  // A parameter given twice has no single meaning: refused, never read as absent.
  if (Object.values(raw).some(Array.isArray)) return problem('admin.ai.consent-invalid');
  const one = (key: string) => (typeof raw[key] === 'string' ? (raw[key] as string) : '');
  const here = `/admin/ia/connecter?${new URLSearchParams(Object.entries(raw).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : [])))}`;

  const ctx = await getStaffContext();
  if (ctx.status === 'anonymous') redirect(`/admin/login?next=${encodeURIComponent(here)}`);
  if (ctx.status === 'mfa_required') redirect(`/admin/mfa?next=${encodeURIComponent(here)}`);
  if (ctx.status === 'mfa_setup_required') redirect('/admin/securite?obligatoire=1');
  if (ctx.status !== 'ok' || !hasRole(ctx.profile.role, 'agent')) redirect('/admin/acces-refuse?raison=role');

  const {data: aal} = await ctx.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== 'aal2') return problem('admin.ai.second-factor');
  const [{data: settings}, {data: access}, {data: client}] = await Promise.all([
    ctx.supabase.from('ai_settings').select('enabled').maybeSingle(),
    ctx.supabase.from('ai_access').select('staff_id').eq('staff_id', ctx.profile.id).maybeSingle(),
    ctx.supabase.rpc('ai_client_info', {p_client: one('client_id')}),
  ]);
  if (!settings?.enabled || !access) return problem('admin.ai.closed');

  const target = one('redirect_uri');
  const valid = client?.[0] && isAllowedRedirect(target) && redirectMatches(client[0].redirect_uris, target) && one('response_type') === 'code'
    && one('code_challenge_method') === 'S256' && /^[A-Za-z0-9_-]{43}$/.test(one('code_challenge')) && resourceOk(one('resource') || null, await getRequestOrigin());
  if (!valid) return problem('admin.ai.consent-invalid');
  const requested = requestedPermissions(one('scope'), ctx.profile.role);
  if (!requested.length) return problem('admin.ai.consent-scope');

  const to = receiver(target);
  return (
    <AuthCard title={t('admin.ai.consent-title')} lead={t('admin.ai.consent-lead', {app: to.known ?? client[0].name, account: ctx.profile.full_name})}>
      <p className={to.known ? styles.alertInfo : styles.alertError}>
        {t(to.known ? 'admin.ai.consent-known' : to.local ? 'admin.ai.consent-local' : 'admin.ai.consent-unknown', {app: to.known ?? client[0].name})}
      </p>
      <p>{t('admin.ai.consent-address')} <strong style={{overflowWrap: 'anywhere'}}>{target}</strong></p>
      <AiConsentForm
        request={{client: one('client_id'), redirect: target, challenge: one('code_challenge'), state: one('state')}}
        options={requested.map((code) => ({code, label: PERMISSIONS[code].label, byDefault: PERMISSIONS[code].byDefault}))}
      />
    </AuthCard>
  );
}
