'use server';

import {randomBytes} from 'crypto';
import {revalidatePath, updateTag} from 'next/cache';
import * as Sentry from '@sentry/nextjs';
import {z} from 'zod';

import {PRICES_TAG} from '../../prices';
import {canProposeContent, openContentPullRequest} from '../../ai/github';
import {isAllowedRedirect, redirectMatches} from '../../ai/oauth';
import {chosenPermissions} from '../../ai/policy';
import {DATABASE_KINDS, type ProposalKind} from '../../ai/proposals';
import {digitRuns, extractEmails} from '../../ai/text';
import {hashSecret, newSecret} from '../../ai/tokens';
import {requireStaff} from '../auth';
import {createSupabaseServiceClient} from '../db/server';
import {makeContract, makeReceipt, type DocumentInputs} from '../document-files';
import {nextFollowUpOnStatusChange} from '../followup';
import type {FormState} from '../form-state';
import {t} from '../i18n';
import {getRequestOrigin} from '../origin';
import {logContact} from './followup';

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
  const permissions = chosenPermissions(formData.getAll('permission').map(String), profile.role);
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
  const permissions = chosenPermissions(input.permissions, profile.role);
  if (!permissions.length) return {error: t('admin.ai.token-invalid')};
  const code = newSecret();
  const {error} = await supabase.rpc('ai_create_code', {p_hash: hashSecret(code), p_client: parsed.data.client, p_redirect: parsed.data.redirect, p_challenge: parsed.data.challenge, p_permissions: permissions});
  if (error) return failed(error.code) as {error: string};
  url.searchParams.set('code', code);
  return {url: url.toString()};
}

// What acts outside the database runs after the claim. Everything else is applied by ai_apply_proposal, which checks and
// writes in one transaction with the approver's own rights.
async function execute(ctx: Awaited<ReturnType<typeof requireStaff>>, kind: string, p: Record<string, any>, id: string | null, inputs: DocumentInputs | null): Promise<FormState> {
  switch (kind) {
    case 'document':
      // From what was approved, not from what the tables say now.
      return p.type === 'receipt' ? makeReceipt(ctx, id!, inputs!) : makeContract(ctx, id!, inputs!);
    case 'content': {
      const text = `${p.path}\n${p.source}\n${p.summary}\n${p.evidence}`;
      const {data: student, error} = await createSupabaseServiceClient().rpc('ai_mentions_client', {p_emails: extractEmails(text), p_phones: digitRuns(text)});
      if (error) return failed();
      if (student) return {error: t('admin.ai.content-student')};
      const pull = await openContentPullRequest({
        path: p.path, content: p.source, title: `Contenu : ${p.summary}`, branch: `content/${p.path.split('/').pop().replace('.md', '').slice(0, 50)}-${randomBytes(3).toString('hex')}`,
        body: `${p.evidence}\n\nPréparé par un assistant et relu dans la console. Vérifier chaque date sur la page officielle avant de fusionner.`,
      });
      return {success: pull.url};
    }
    default:
      return failed();
  }
}

const APPLY_ERRORS: [string, string][] = [
  ['Target changed', 'admin.ai.changed'],
  ['currency cannot change', 'admin.payments.currency-locked'], ['reason is required to override', 'admin.payments.override-needs-reason'],
  ['payments_external_ref_uq', 'admin.payments.duplicate'], ['lost reason', 'admin.ai.lost-reason'],
];

function refreshAfter(kind: string, requestId: string | null) {
  revalidatePath('/admin/ia/propositions');
  if (requestId) {
    for (const path of ['/admin/demandes', `/admin/demandes/${requestId}`, '/admin/paiements']) revalidatePath(path);
  }
  if (kind === 'client_merge') revalidatePath('/admin/clients');
  if (kind === 'template') revalidatePath('/admin/modeles');
  if (kind === 'price') {
    updateTag(PRICES_TAG);
    for (const path of ['/', '/nos-services', '/assistance-process', '/admin/tarifs']) revalidatePath(path);
  }
}

export async function decideAiProposal(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireStaff('agent');
  const id = uuid.safeParse(formData.get('proposal'));
  if (!id.success) return failed();
  const decision = formData.get('decision');
  if (decision === 'done' || decision === 'not-done') return finishAiProposal(ctx, id.data, decision === 'done');
  if (decision !== 'approve') {
    const {data, error} = await ctx.supabase.rpc('ai_refuse_proposal', {p_id: id.data, p_note: String(formData.get('note') ?? '').slice(0, 500)});
    revalidatePath('/admin/ia/propositions');
    return error || !data ? {error: t('admin.ai.decided')} : {success: t('admin.ai.refused')};
  }

  const {data: proposal} = await ctx.supabase.from('ai_proposals').select('kind, payload, via, request_id').eq('id', id.data).maybeSingle();
  if (!proposal) return {error: t('admin.ai.decided')};
  const claimError = (code: string): FormState => {
    revalidatePath('/admin/ia/propositions');
    return {error: t(code === 'changed' ? 'admin.ai.changed' : 'admin.ai.decided')};
  };

  if (DATABASE_KINDS.includes(proposal.kind as ProposalKind)) {
    let followUp: ReturnType<typeof nextFollowUpOnStatusChange> = {set: false};
    if (proposal.kind === 'close') {
      const status = (proposal.payload as {status: string}).status;
      const {data: row} = await ctx.supabase.from('request_statuses').select('stage').eq('code', status).maybeSingle();
      followUp = nextFollowUpOnStatusChange(row?.stage, status, 'auto');
    }
    const {data, error} = await ctx.supabase.rpc('ai_apply_proposal', {
      p_id: id.data, p_set_follow_up: followUp.set, ...(followUp.set && followUp.value ? {p_follow_up: followUp.value.toISOString()} : {}),
    });
    if (error) {
      const known = APPLY_ERRORS.find(([text]) => error.message.includes(text));
      return known ? {error: t(known[1])} : failed(error.code);
    }
    const code = (data as {error?: string}).error;
    if (code) return claimError(code);
    refreshAfter(proposal.kind, proposal.request_id);
    return {success: t('admin.ai.applied')};
  }

  if (proposal.kind === 'content' && !canProposeContent()) return {error: t('admin.ai.content-not-configured')};
  // A person may correct a message before sending it: the corrected text is what is kept.
  const text = formData.get('body');
  const {data, error} = await ctx.supabase.rpc('ai_claim_proposal', {p_id: id.data, ...(typeof text === 'string' ? {p_body: text} : {})});
  if (error) return failed(error.code);
  const claim = data as {error?: string; kind: string; payload: Record<string, any>; request_id: string | null; inputs: DocumentInputs | null};
  if (claim.error) return claimError(claim.error);
  // A message leaves from the person's own application. Taking it first means that one person sends it, once: the page now
  // shows them the link, and asks if it was sent.
  if (claim.kind === 'message') {
    revalidatePath('/admin/ia/propositions');
    return {success: t('admin.ai.message-taken')};
  }

  let result: FormState;
  try {
    result = await execute(ctx, claim.kind, claim.payload, claim.request_id, claim.inputs);
  } catch (e) {
    // Nobody knows how far it went: it stays to be checked, on the same page.
    Sentry.captureException(e, {tags: {area: 'ai'}});
    revalidatePath('/admin/ia/propositions');
    return {error: t('admin.ai.interrupted')};
  }
  const {data: closed, error: closeError} = await ctx.supabase.rpc('ai_close_proposal', {p_id: id.data, p_ok: !result?.error, p_result: result?.error ?? result?.success ?? ''});
  refreshAfter(claim.kind, claim.request_id);
  if (result?.error) return {error: result.error};
  if (closeError || !closed) return {error: t('admin.ai.interrupted')};
  return {success: claim.kind === 'content' ? t('admin.ai.content-opened', {url: result?.success ?? ''}) : t('admin.ai.applied')};
}

// A message that was sent or not, or something interrupted: a person says how it ended.
async function finishAiProposal({supabase}: Awaited<ReturnType<typeof requireStaff>>, id: string, done: boolean): Promise<FormState> {
  const {data: proposal} = await supabase.from('ai_proposals').select('kind, payload, request_id').eq('id', id).maybeSingle();
  const {data: closed, error} = await supabase.rpc('ai_close_proposal', {p_id: id, p_ok: done, p_result: t(done ? 'admin.ai.confirmed' : 'admin.ai.not-done')});
  refreshAfter(proposal?.kind ?? '', proposal?.request_id ?? null);
  if (error || !proposal || !closed) return error ? failed(error.code) : {error: t('admin.ai.decided')};
  if (proposal.kind !== 'message' || !done) return {success: t('admin.requests.saved')};
  // Closed first, so that two clicks cannot write two contacts.
  const p = proposal.payload as {channel: string; body: string};
  const logged = await logContact({id: proposal.request_id!, channel: p.channel, note: p.body.slice(0, 2000)});
  return logged?.error ? {error: t('admin.ai.message-not-logged')} : {success: t('admin.ai.message-logged')};
}
