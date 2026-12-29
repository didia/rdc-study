'use server';

import {revalidatePath} from 'next/cache';
import {z} from 'zod';

import {isAllowedRedirect, redirectMatches} from '../../ai/oauth';
import {completePermissions} from '../../ai/policy';
import {hashSecret, newSecret} from '../../ai/tokens';
import {requireStaff} from '../auth';
import type {FormState} from '../form-state';
import {t} from '../i18n';
import {getRequestOrigin} from '../origin';
import {changeStatus} from './requests';
import {logContact} from './followup';
import {generateContract, generateReceipt} from './documents';
import {recordPayment, setAgreedPrice} from './payments';
import {savePrice} from './prices';
import {saveTemplate} from './settings';

const uuid = z.string().uuid();
const failed = (code?: string): FormState => ({error: t(code === '42501' ? 'admin.ai.second-factor' : 'admin.requests.failed')});

export async function setAiSwitches(_prev: FormState, formData: FormData): Promise<FormState> {
  const {supabase} = await requireStaff('admin');
  const enabled = formData.get('enabled') === 'on';
  const {error} = await supabase.rpc('ai_set_switches', {p_enabled: enabled, p_actions: enabled && formData.get('actions') === 'on'});
  revalidatePath('/admin/ia');
  return error ? failed(error.code) : {success: t('admin.requests.saved')};
}

export async function setAiAccess(_prev: FormState, formData: FormData): Promise<FormState> {
  const {supabase} = await requireStaff('admin');
  const id = uuid.safeParse(formData.get('staff'));
  if (!id.success) return failed();
  const {error} = await supabase.rpc('ai_set_access', {p_staff: id.data, p_allowed: formData.get('allowed') === 'true'});
  revalidatePath('/admin/ia');
  return error ? failed(error.code) : {success: t('admin.requests.saved')};
}

export type TokenState = (NonNullable<FormState> & {token?: string}) | undefined;

export async function createAiToken(_prev: TokenState, formData: FormData): Promise<TokenState> {
  const {supabase, profile} = await requireStaff('agent');
  const name = z.string().trim().min(2).max(60).safeParse(formData.get('name'));
  const permissions = completePermissions(formData.getAll('permission').map(String), profile.role);
  if (!name.success || !permissions.length) return {error: t('admin.ai.token-invalid')};
  const token = newSecret();
  const {error} = await supabase.rpc('ai_create_token', {p_name: name.data, p_permissions: permissions, p_hash: hashSecret(token)});
  if (error) return failed(error.code);
  revalidatePath('/admin/ia');
  return {success: t('admin.ai.token-created'), token};
}

export async function revokeAiGrant(_prev: FormState, formData: FormData): Promise<FormState> {
  const {supabase} = await requireStaff();
  const id = uuid.safeParse(formData.get('grant'));
  if (!id.success) return failed();
  const {data, error} = await supabase.rpc('ai_revoke', {p_grant: id.data});
  revalidatePath('/admin/ia');
  return error || !data ? failed(error?.code) : {success: t('admin.ai.revoked')};
}

const consentSchema = z.object({
  client: z.string().max(60),
  redirect: z.string().max(500),
  challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  state: z.string().max(2000),
});

// Answers an application's request to connect. The address comes back to the browser, which goes there itself.
export async function answerAiConsent(input: {client: string; redirect: string; challenge: string; state: string; permissions: string[]; accept: boolean}): Promise<{url?: string; error?: string}> {
  const {supabase, profile} = await requireStaff('agent');
  const parsed = consentSchema.safeParse(input);
  if (!parsed.success || !isAllowedRedirect(parsed.data.redirect)) return {error: t('admin.ai.consent-invalid')};
  const {data} = await supabase.rpc('ai_client_info', {p_client: parsed.data.client});
  if (!data?.[0] || !redirectMatches(data[0].redirect_uris, parsed.data.redirect)) return {error: t('admin.ai.consent-invalid')};

  const url = new URL(parsed.data.redirect);
  if (parsed.data.state) url.searchParams.set('state', parsed.data.state);
  url.searchParams.set('iss', await getRequestOrigin());
  if (!input.accept) {
    url.searchParams.set('error', 'access_denied');
    return {url: url.toString()};
  }
  const permissions = completePermissions(input.permissions, profile.role);
  if (!permissions.length) return {error: t('admin.ai.token-invalid')};
  const code = newSecret();
  const {error} = await supabase.rpc('ai_create_code', {p_hash: hashSecret(code), p_client: parsed.data.client, p_redirect: parsed.data.redirect, p_challenge: parsed.data.challenge, p_permissions: permissions});
  if (error) return failed(error.code) as {error: string};
  url.searchParams.set('code', code);
  return {url: url.toString()};
}

const form = (values: Record<string, unknown>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) if (value !== null && value !== undefined) data.set(key, String(value));
  return data;
};

// Runs an approved proposal with the approver's own rights, through the same actions as the console's forms.
async function execute(ctx: Awaited<ReturnType<typeof requireStaff>>, kind: string, p: Record<string, any>, requestId: string | null): Promise<FormState> {
  const id = requestId;
  switch (kind) {
    case 'message':
      return logContact({id: id!, channel: p.channel, note: p.body.slice(0, 2000)});
    case 'close':
      return changeStatus(undefined, form({id, status: p.status, lostReason: p.lost_reason, reason: p.note, followUp: 'auto'}));
    case 'agreed_price':
      return setAgreedPrice(undefined, form({id, amount: p.amount, currency: p.currency, reason: p.note}));
    case 'payment':
      return recordPayment(undefined, form({id, kind: p.kind, amount: p.amount, currency: p.currency, method: p.method, paidAt: p.paid_at, externalRef: p.external_ref, note: p.note}));
    case 'price': {
      const {data} = await ctx.supabase.from('service_prices').select('amount_cents').eq('service_type', p.service).eq('scope', p.scope).maybeSingle();
      if ((data?.amount_cents ?? null) !== p.before_cents) return {error: t('admin.ai.changed')};
      return savePrice(undefined, form({serviceType: p.service, scope: p.scope, amount: p.amount, reason: p.note}));
    }
    case 'template': {
      const {data} = await ctx.supabase.from('message_templates').select('id, body_fr, label').eq('code', p.code).maybeSingle();
      if ((data?.id ?? null) !== p.id || (data && (data.body_fr !== p.before?.body || data.label !== p.before?.label))) return {error: t('admin.ai.changed')};
      return saveTemplate(undefined, form({id: p.id ?? '', code: p.code, label: p.label, channel: p.channel, body: p.body, active: 'on'}));
    }
    case 'client_merge': {
      const {error} = await ctx.supabase.rpc('merge_clients', {p_keep: p.keep, p_drop: p.drop});
      revalidatePath('/admin/clients');
      return error ? failed() : {success: t('admin.requests.saved')};
    }
    case 'document':
      return p.type === 'receipt' ? generateReceipt(undefined, form({id, paymentId: p.payment_id})) : generateContract(undefined, form({id}));
    default:
      return failed();
  }
}

export async function decideAiProposal(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireStaff('agent');
  const id = uuid.safeParse(formData.get('proposal'));
  if (!id.success) return failed();
  if (formData.get('decision') !== 'approve') {
    const {data, error} = await ctx.supabase.rpc('ai_refuse_proposal', {p_id: id.data, p_note: String(formData.get('note') ?? '').slice(0, 500)});
    revalidatePath('/admin/ia/propositions');
    return error || !data ? {error: t('admin.ai.decided')} : {success: t('admin.ai.refused')};
  }

  const {data, error} = await ctx.supabase.rpc('ai_claim_proposal', {p_id: id.data});
  if (error) return failed(error.code);
  const claim = data as {error?: string; kind: string; payload: Record<string, any>; request_id: string | null};
  if (claim.error) {
    revalidatePath('/admin/ia/propositions');
    return {error: t(claim.error === 'changed' ? 'admin.ai.changed' : 'admin.ai.decided')};
  }
  // A person may correct a message before sending it: the history keeps what was really sent.
  const text = formData.get('body');
  if (claim.kind === 'message' && typeof text === 'string' && text.trim()) claim.payload.body = text.trim();

  let result: FormState;
  try {
    result = await execute(ctx, claim.kind, claim.payload, claim.request_id);
  } catch (e) {
    await ctx.supabase.rpc('ai_close_proposal', {p_id: id.data, p_ok: false, p_result: t('admin.ai.interrupted')});
    throw e;
  }
  await ctx.supabase.rpc('ai_close_proposal', {p_id: id.data, p_ok: !result?.error, p_result: result?.error ?? result?.success ?? ''});
  revalidatePath('/admin/ia/propositions');
  return result?.error ? {error: result.error} : {success: claim.kind === 'message' ? t('admin.ai.message-logged') : t('admin.ai.applied')};
}
