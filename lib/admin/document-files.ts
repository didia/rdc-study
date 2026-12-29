import 'server-only';
import {randomUUID} from 'crypto';
import * as Sentry from '@sentry/nextjs';

import type {requireStaff} from './auth';
import {packageLabel} from './catalogue';
import {documentPath, receiptBlocker} from './documents';
import type {FormState} from './form-state';
import {formatDate} from './format';
import {t} from './i18n';
import {effectivePrice, kindLabel, methodLabel} from './money';
import {contractVariables, documentParagraphs, receiptVariables, renderPdf, type ContractData} from './pdf';
import {defaultPaymentInstructions} from './templates';
import {serviceLabel} from './vocab';

type Staff = Awaited<ReturnType<typeof requireStaff>>;

/** Everything a PDF is made from. An approval passes what was approved (ai_document_inputs), read once by the database. */
export type DocumentInputs = {
  request: {reference: string; package_slug: string | null; service_type: string; quoted_price_cents: number | null; agreed_price_cents: number | null; agreed_currency: string};
  client: {first_name: string; last_name: string; address: string | null};
  template: {title: string; body: string; version: number} | null;
  deposit_share: unknown;
  payment: {kind: string; amount_cents: number; currency: string; method: string; external_ref: string | null; paid_at: string; voided_at: string | null} | null;
};

/**
 * With the person's own rights, never the service key: the bucket refuses to delete a file that has a document row
 * (policy request_docs_cleanup). What stays behind is seen only by whoever sent it, and goes when the client is anonymised.
 */
export async function discardFile(supabase: Staff['supabase'], path: string) {
  const {error} = await supabase.storage.from('request-docs').remove([path]);
  if (error) Sentry.captureException(error, {tags: {area: 'documents'}});
}

// The database answered (a SQLSTATE always holds a digit). Anything else, such as a lost connection, says nothing about
// whether the row was written.
const answered = (code?: string) => !!code && /^(?!08)(?=.*\d)[0-9A-Z]{5}$/.test(code);

/** Registers a file already sent. When the answer is lost, asks again: the path is unique, so the second answer settles it. */
export async function registerFile(insert: () => PromiseLike<{error: {code?: string} | null}>, discard: () => Promise<void>): Promise<boolean> {
  let {error} = await insert();
  if (!error) return true;
  if (!answered(error.code)) {
    ({error} = await insert());
    if (!error || error.code === '23505') return true;
    // Still unknown: the file stays, a row may point to it.
    if (!answered(error.code)) throw new Error('A document may or may not be registered');
  }
  // Refused, for example because the client was anonymised meanwhile: the file must not stay behind.
  await discard();
  return false;
}

async function storePdf(
  ctx: Awaited<ReturnType<typeof requireStaff>>,
  requestId: string,
  kind: 'contract' | 'receipt',
  fileName: string,
  bytes: Uint8Array,
): Promise<string | null> {
  const path = documentPath(requestId, randomUUID(), fileName);
  const {error: uploadError} = await ctx.supabase.storage.from('request-docs').upload(path, bytes, {contentType: 'application/pdf'});
  if (uploadError) return t('admin.documents.upload-failed');
  const registered = await registerFile(() => ctx.supabase.from('request_documents').insert({
    request_id: requestId,
    kind,
    storage_path: path,
    file_name: fileName,
    mime_type: 'application/pdf',
    size_bytes: bytes.length,
    uploaded_by: ctx.user.id,
  }), () => discardFile(ctx.supabase, path));
  return registered ? null : t('admin.documents.register-failed');
}

const today = () => formatDate(new Date().toISOString());
const serviceName = (r: DocumentInputs['request']) => (r.package_slug ? packageLabel(r.package_slug) : serviceLabel(r.service_type));

export async function makeContract(ctx: Staff, requestId: string, {request, client, template, deposit_share}: DocumentInputs): Promise<FormState> {
  if (!template) return {error: t('admin.documents.not-found')};
  const price = effectivePrice(request);
  if (price == null) return {error: t('admin.documents.no-price')};
  const data: ContractData = {
    clientName: `${client.first_name} ${client.last_name}`,
    clientAddress: client.address,
    packageLabel: serviceName(request),
    reference: request.reference,
    priceCents: price,
    currency: request.agreed_currency,
    depositShare: Number(deposit_share ?? 0.5),
    paymentInstructions: defaultPaymentInstructions(),
    date: today(),
  };
  const bytes = await renderPdf({
    title: template.title,
    subtitle: `${data.reference} - ${data.clientName}`,
    paragraphs: documentParagraphs(template.body, contractVariables(data)),
    footer: `RDC Etudes - ${data.reference} - contrat v${template.version}`,
  });
  const error = await storePdf(ctx, requestId, 'contract', `Contrat-${request.reference}-v${template.version}.pdf`, bytes);
  return error ? {error} : {success: t('admin.documents.generated')};
}

export async function makeReceipt(ctx: Staff, requestId: string, {request, client, template, payment}: DocumentInputs): Promise<FormState> {
  if (!payment || !template) return {error: t('admin.documents.not-found')};
  const blocker = receiptBlocker(payment);
  if (blocker === 'voided') return {error: t('admin.documents.voided-payment')};
  if (blocker === 'refund') return {error: t('admin.documents.refund-receipt')};
  const vars = receiptVariables({
    clientName: `${client.first_name} ${client.last_name}`,
    packageLabel: serviceName(request),
    reference: request.reference,
    amountCents: payment.amount_cents,
    currency: payment.currency,
    kindLabel: kindLabel(payment.kind),
    methodLabel: methodLabel(payment.method),
    externalRef: payment.external_ref,
    paidDate: formatDate(payment.paid_at),
    date: today(),
  });
  const bytes = await renderPdf({
    title: template.title,
    subtitle: `${request.reference} - ${vars.client_name}`,
    paragraphs: documentParagraphs(template.body, vars),
    footer: `RDC Etudes - ${request.reference} - recu v${template.version}`,
  });
  const error = await storePdf(ctx, requestId, 'receipt', `Recu-${request.reference}-${payment.paid_at.slice(0, 10)}.pdf`, bytes);
  return error ? {error} : {success: t('admin.documents.generated')};
}
