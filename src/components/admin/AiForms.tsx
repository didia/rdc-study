'use client';

import {useActionState, useState} from 'react';

import {answerAiConsent, createAiToken, decideAiProposal, revokeAiGrant, setAiAccess, setAiSwitches} from '@/lib/admin/actions/ai';
import {t} from '@/lib/admin/i18n';
import {NEEDS_READING} from '@/lib/ai/policy';
import styles from './admin.module.scss';
import {Feedback} from './Feedback';

export type PermissionOption = {code: string; label: string; byDefault: boolean};

export function AiSwitchesForm({enabled, actions}: {enabled: boolean; actions: boolean}) {
  const [state, action, pending] = useActionState(setAiSwitches, undefined);
  return (
    <form key={`${enabled}:${actions}`} action={action} className={styles.form}>
      <label className={styles.checkLine}><input type="checkbox" name="enabled" defaultChecked={enabled} /> {t('admin.ai.switch-enabled')}</label>
      <label className={styles.checkLine}><input type="checkbox" name="actions" defaultChecked={actions} /> {t('admin.ai.switch-actions')}</label>
      <p className={styles.hint}>{t('admin.ai.switch-hint')}</p>
      <Feedback state={state} />
      <div><button type="submit" className={styles.button} disabled={pending}>{t('admin.requests.save')}</button></div>
    </form>
  );
}

export function AiAccessForm({staffId, name, allowed}: {staffId: string; name: string; allowed: boolean}) {
  const [state, action, pending] = useActionState(setAiAccess, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="staff" value={staffId} />
      <input type="hidden" name="allowed" value={String(!allowed)} />
      <button type="submit" className={styles.buttonSecondary} disabled={pending} aria-label={`${t(allowed ? 'admin.ai.access-remove' : 'admin.ai.access-give')} : ${name}`}>
        {t(allowed ? 'admin.ai.access-remove' : 'admin.ai.access-give')}
      </button>
      {state?.error && <Feedback state={state} />}
    </form>
  );
}

function PermissionChoices({options}: {options: PermissionOption[]}) {
  const [chosen, setChosen] = useState(() => options.filter((p) => p.byDefault).map((p) => p.code));
  // Reading goes with the rights that need it, in both directions and in view of the person.
  const toggle = (code: string, on: boolean) => setChosen((before) => {
    if (!on) return before.filter((c) => c !== code && !(code === 'ops.read' && NEEDS_READING.some((n) => n === c)));
    return [...before, code, ...(NEEDS_READING.some((n) => n === code) && !before.includes('ops.read') ? ['ops.read'] : [])];
  });
  return (
    <fieldset style={{border: 0, padding: 0, margin: 0}}>
      <legend className={styles.label}>{t('admin.ai.permissions')}</legend>
      {options.map((p) => (
        <label key={p.code} className={styles.checkLine}><input type="checkbox" name="permission" value={p.code} checked={chosen.includes(p.code)} onChange={(e) => toggle(p.code, e.target.checked)} /> {p.label}</label>
      ))}
    </fieldset>
  );
}

export function AiTokenForm({options, endpoint}: {options: PermissionOption[]; endpoint: string}) {
  const [state, action, pending] = useActionState(createAiToken, undefined);
  return (
    <form action={action} className={styles.form}>
      <div className={styles.field}>
        <label htmlFor="ai-name">{t('admin.ai.token-name')}</label>
        <input id="ai-name" name="name" required minLength={2} maxLength={60} placeholder="Claude Code" className={styles.input} />
      </div>
      <PermissionChoices options={options} />
      <Feedback state={state} />
      {state?.token && (
        <div className={styles.field}>
          <label htmlFor="ai-token">{t('admin.ai.token-once')}</label>
          <input id="ai-token" readOnly value={state.token} onFocus={(e) => e.currentTarget.select()} className={styles.input} />
          <p className={styles.hint}>{t('admin.ai.token-use')}</p>
          <pre className={styles.message}>{`# Claude Code\nclaude mcp add --transport http rdc-etudes ${endpoint} --header "Authorization: Bearer $RDC_ETUDES_TOKEN"\n\n# Codex\ncodex mcp add rdc-etudes --url ${endpoint} --bearer-token-env-var RDC_ETUDES_TOKEN`}</pre>
        </div>
      )}
      <div><button type="submit" className={styles.button} disabled={pending}>{t('admin.ai.token-create')}</button></div>
    </form>
  );
}

export function AiRevokeForm({grantId, name}: {grantId: string; name: string}) {
  const [state, action, pending] = useActionState(revokeAiGrant, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="grant" value={grantId} />
      <button type="submit" className={styles.buttonSecondary} disabled={pending} aria-label={`${t('admin.ai.revoke')} : ${name}`}>{t('admin.ai.revoke')}</button>
      {state?.error && <Feedback state={state} />}
    </form>
  );
}

export function AiConsentForm({request, options}: {request: {client: string; redirect: string; challenge: string; state: string}; options: PermissionOption[]}) {
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  async function answer(formElement: HTMLFormElement, accept: boolean) {
    setPending(true);
    setError(undefined);
    const permissions = new FormData(formElement).getAll('permission').map(String);
    const result = await answerAiConsent({...request, permissions, accept});
    // Leaving from the browser: the console's policy (form-action 'self') forbids a form that ends elsewhere.
    if (result.url) window.location.assign(result.url);
    else {
      setError(result.error);
      setPending(false);
    }
  }
  return (
    <form className={styles.form} onSubmit={(e) => { e.preventDefault(); void answer(e.currentTarget, true); }}>
      <PermissionChoices options={options} />
      <p className={styles.hint}>{t('admin.ai.consent-hint')}</p>
      {error && <p className={styles.alertError} role="alert">{error}</p>}
      <div className={styles.headerActions}>
        <button type="submit" className={styles.button} disabled={pending}>{t('admin.ai.consent-accept')}</button>
        <button type="button" className={styles.buttonSecondary} disabled={pending} onClick={(e) => void answer(e.currentTarget.form!, false)}>{t('admin.ai.consent-refuse')}</button>
      </div>
    </form>
  );
}

export type MessageTarget = {channel: 'whatsapp' | 'email'; phoneE164: string | null; email: string | null; reference: string; clientName: string};

export function AiDecisionForm({proposalId, message, body, canApprove, outdated}: {proposalId: string; message?: MessageTarget; body?: string; canApprove: boolean; outdated?: boolean}) {
  const [state, action, pending] = useActionState(decideAiProposal, undefined);
  const [text, setText] = useState(body ?? '');
  const contact = message && (message.channel === 'email' ? message.email : message.phoneE164);
  if (state?.success) return <Feedback state={state} />;
  return (
    <form action={action} className={styles.form}>
      <input type="hidden" name="proposal" value={proposalId} />
      {message && (
        <div className={styles.field}>
          <label htmlFor={`body-${proposalId}`}>{t('admin.ai.message-to', {name: message.clientName, contact: contact || '—'})}</label>
          <textarea id={`body-${proposalId}`} name="body" rows={6} required maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} className={styles.textarea} />
          {!contact && <p className={styles.alertInfo}>{t('admin.ai.no-contact')}</p>}
        </div>
      )}
      <Feedback state={state} />
      {!canApprove && !outdated && <p className={styles.alertInfo}>{t('admin.ai.admin-only')}</p>}
      <div className={styles.headerActions}>
        <button type="submit" name="decision" value="approve" className={styles.button} disabled={pending || !canApprove || outdated || (!!message && !contact)}>{t(message ? 'admin.ai.approve-message' : 'admin.ai.approve')}</button>
        <button type="submit" name="decision" value="refuse" formNoValidate className={styles.buttonSecondary} disabled={pending}>{t('admin.ai.refuse')}</button>
      </div>
    </form>
  );
}

// Approved, but it ends outside the console: a message to send, or something that was interrupted.
export function AiFinishForm({proposalId, message, body, link}: {proposalId: string; message?: MessageTarget; body?: string; link: 'yes' | 'other' | 'changed'}) {
  const [state, action, pending] = useActionState(decideAiProposal, undefined);
  const href = !message ? null : message.channel === 'email'
    ? message.email && `mailto:${message.email}?subject=${encodeURIComponent(`RDC Études – ${message.reference}`)}&body=${encodeURIComponent(body ?? '')}`
    : message.phoneE164 && `https://wa.me/${message.phoneE164.replace('+', '')}?text=${encodeURIComponent(body ?? '')}`;
  if (state?.success) return <Feedback state={state} />;
  return (
    <form action={action} className={styles.form}>
      <input type="hidden" name="proposal" value={proposalId} />
      {message
        ? <>
            <p className={styles.message} style={{whiteSpace: 'pre-wrap'}}>{body}</p>
            {link !== 'yes'
              ? <p className={styles.alertInfo}>{t(link === 'changed' ? 'admin.ai.recipient-changed' : 'admin.ai.taken-elsewhere')}</p>
              : href
              ? <div><a href={href} target="_blank" rel="noreferrer" className={styles.button}>{t(message.channel === 'email' ? 'admin.contact.open-email' : 'admin.contact.open-whatsapp')} ↗</a></div>
              : <p className={styles.alertInfo}>{t('admin.ai.no-contact')}</p>}
          </>
        : <p className={styles.alertInfo}>{t('admin.ai.check-first')}</p>}
      <Feedback state={state} />
      <div className={styles.headerActions}>
        <button type="submit" name="decision" value="done" className={styles.buttonSecondary} disabled={pending}>{t(message ? 'admin.ai.mark-sent' : 'admin.ai.mark-done')}</button>
        <button type="submit" name="decision" value="not-done" className={styles.buttonSecondary} disabled={pending}>{t(message ? 'admin.ai.mark-not-sent' : 'admin.ai.mark-not-done')}</button>
      </div>
    </form>
  );
}
