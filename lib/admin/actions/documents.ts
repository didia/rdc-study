'use server';

import {revalidatePath} from 'next/cache';
import {z} from 'zod';

import {requireStaff} from '../auth';
import {DOCUMENT_KINDS, registrationFileName} from '../documents';
import {discardFile, makeContract, makeReceipt} from '../document-files';
import type {FormState} from '../form-state';
import {submittedValues} from '../form-state';
import {t} from '../i18n';

const uuid = z.string().uuid();
const BUCKET = 'request-docs';

const registerSchema = z.object({
  requestId: uuid,
  kind: z.enum(DOCUMENT_KINDS.map((k) => k.code) as [string, ...string[]]),
  path: z.string().max(400),
  fileName: z.string().min(1).max(1000),
  mimeType: z.string().max(120).optional(),
  size: z.number().int().min(0).max(10 * 1024 * 1024),
});

function refresh(requestId: string) {
  revalidatePath(`/admin/demandes/${requestId}`);
}

// The browser uploads straight to the private bucket (RLS decides who may); this records the document.
export async function registerDocument(input: z.infer<typeof registerSchema>): Promise<{error?: string}> {
  const {supabase, user} = await requireStaff(); // RLS decides: admin/agent, or the mentor of the request
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return {error: t('admin.documents.invalid')};
  const {requestId, path} = parsed.data;
  if (!path.startsWith(`request/${requestId}/`)) return {error: t('admin.documents.invalid')};

  const {error} = await supabase.from('request_documents').insert({
    request_id: requestId,
    kind: parsed.data.kind,
    storage_path: path,
    file_name: registrationFileName(parsed.data.fileName),
    mime_type: parsed.data.mimeType ?? null,
    size_bytes: parsed.data.size,
    uploaded_by: user.id,
  });
  // Everything about an anonymised client goes. Any other refusal leaves the file: its path came from the browser.
  if (error?.message === 'This client was anonymised') await discardFile(supabase, path);
  refresh(requestId);
  return error ? {error: t('admin.documents.register-failed')} : {};
}

// Short-lived signed URL, minted with the caller's own rights: no document row they can see, no URL.
export async function getDocumentUrl(documentId: string): Promise<{url?: string; error?: string}> {
  const {supabase} = await requireStaff();
  if (!uuid.safeParse(documentId).success) return {error: t('admin.documents.invalid')};
  const {data: doc} = await supabase.from('request_documents').select('storage_path, file_name').eq('id', documentId).maybeSingle();
  if (!doc) return {error: t('admin.documents.not-found')};
  const {data, error} = await supabase.storage.from(BUCKET).createSignedUrl(doc.storage_path, 60, {download: doc.file_name});
  if (error || !data) return {error: t('admin.documents.not-found')};
  return {url: data.signedUrl};
}

// Contract: filled from the request, the client, the agreed price and the *latest* template version.
export async function generateContract(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireStaff('agent');
  const id = uuid.safeParse(formData.get('id'));
  if (!id.success) return {error: t('admin.documents.invalid')};
  const {supabase} = ctx;
  const [{data: request}, {data: template}, {data: deposit}] = await Promise.all([
    supabase.from('service_requests').select('*, client:clients(*)').eq('id', id.data).maybeSingle(),
    supabase.from('document_templates').select('*').eq('kind', 'contract').order('version', {ascending: false}).limit(1).maybeSingle(),
    supabase.from('app_settings').select('value').eq('key', 'deposit_share').maybeSingle(),
  ]);
  if (!request) return {error: t('admin.documents.not-found')};
  const result = await makeContract(ctx, id.data, {request, client: (request as any).client, template, deposit_share: deposit?.value, payment: null});
  refresh(id.data);
  return result;
}

export async function generateReceipt(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireStaff('agent');
  const requestId = uuid.safeParse(formData.get('id'));
  const paymentId = uuid.safeParse(formData.get('paymentId'));
  if (!requestId.success || !paymentId.success) return {error: t('admin.documents.invalid')};
  const {supabase} = ctx;
  const [{data: payment}, {data: request}, {data: template}] = await Promise.all([
    supabase.from('payments').select('*').eq('id', paymentId.data).eq('request_id', requestId.data).maybeSingle(),
    supabase.from('service_requests').select('*, client:clients(*)').eq('id', requestId.data).maybeSingle(),
    supabase.from('document_templates').select('*').eq('kind', 'receipt').order('version', {ascending: false}).limit(1).maybeSingle(),
  ]);
  if (!request) return {error: t('admin.documents.not-found')};
  const result = await makeReceipt(ctx, requestId.data, {request, client: (request as any).client, template, deposit_share: null, payment});
  refresh(requestId.data);
  return result;
}

const templateSchema = z.object({
  kind: z.enum(['contract', 'receipt']),
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(20).max(8000),
});

// Editing a template adds a version: PDFs already generated keep the text they were generated with.
export async function saveDocumentTemplate(_prev: FormState, formData: FormData): Promise<FormState> {
  const {supabase, user} = await requireStaff('admin');
  const parsed = templateSchema.safeParse({kind: formData.get('kind'), title: formData.get('title'), body: formData.get('body')});
  if (!parsed.success) return {error: t('admin.settings.invalid'), values: submittedValues(formData)};
  const {data: last} = await supabase.from('document_templates').select('version').eq('kind', parsed.data.kind).order('version', {ascending: false}).limit(1);
  const {error} = await supabase.from('document_templates').insert({
    kind: parsed.data.kind,
    version: (last?.[0]?.version ?? 0) + 1,
    title: parsed.data.title,
    body: parsed.data.body,
    created_by: user.id,
  });
  revalidatePath('/admin/modeles');
  return error ? {error: t('admin.requests.failed'), values: submittedValues(formData)} : {success: t('admin.documents.template-saved')};
}
