import {z} from 'zod';

import {visitorLabel} from '../text';
import {ToolError, type ToolContext} from './types';

// Columns are always named: the assistant's database role refuses `*` (contacts are not granted).
export const REQUEST_COLUMNS =
  'id, reference, client_id, service_type, destination_country, package_slug, status, status_reason, lost_reason, has_dispute, source, assigned_to, next_follow_up_at, submitted_at, last_activity_at, closed_at, updated_at, quoted_price_cents, agreed_price_cents, agreed_currency, client:clients(id, first_name, last_name, origin_country)';

export type AiRequest = {
  id: string; reference: string; client_id: string; service_type: string; destination_country: string | null; package_slug: string | null;
  status: string; status_reason: string | null; lost_reason: string | null; has_dispute: boolean; source: string; assigned_to: string | null;
  next_follow_up_at: string | null; submitted_at: string; last_activity_at: string; closed_at: string | null; updated_at: string;
  quoted_price_cents: number | null; agreed_price_cents: number | null; agreed_currency: string;
  client: {id: string; first_name: string; last_name: string; origin_country: string | null} | null;
};

/** A request with its version, read first: whatever changes after that refuses the proposal. */
export type SeenRequest = AiRequest & {version: string};

export const requestArg = z.string().trim().min(3).max(40).describe('Référence (RDC-2026-0001) ou identifiant de la demande');

export function must<T>({data, error}: {data: T; error: {message: string} | null}): NonNullable<T> {
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

export async function findRequest(ctx: ToolContext, value: string): Promise<AiRequest> {
  const byId = z.uuid().safeParse(value).success;
  const query = ctx.db.from('service_requests').select(REQUEST_COLUMNS);
  const {data, error} = await (byId ? query.eq('id', value) : query.eq('reference', value.toUpperCase())).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new ToolError(`Demande introuvable : ${value}. Cherche-la avec list_requests ou find_client.`);
  const request = data as unknown as AiRequest;
  ctx.about(request.id);
  return request;
}

export async function seeRequest(ctx: ToolContext, value: string): Promise<SeenRequest> {
  const {id} = await findRequest(ctx, value);
  const version = must(await ctx.db.rpc('ai_request_version', {p_request: id}));
  return {...(await findRequest(ctx, id)), version};
}

export const requestLink = (ctx: ToolContext, id: string) => `${ctx.baseUrl}/admin/demandes/${id}`;
export const clientName = (r: {client: {first_name: string; last_name: string} | null}) => (r.client ? [visitorLabel(r.client.first_name), visitorLabel(r.client.last_name)].filter(Boolean).join(' ') : '');

export async function statusMap(ctx: ToolContext) {
  const rows = must(await ctx.db.from('request_statuses').select('code, label_fr, stage, sort_order, is_active').order('sort_order'));
  return {rows, label: (code: string) => rows.find((s) => s.code === code)?.label_fr ?? code, stage: (code: string) => rows.find((s) => s.code === code)?.stage};
}

export async function staffMap(ctx: ToolContext) {
  const rows = must(await ctx.db.from('staff_profiles').select('id, full_name, role, active'));
  return {rows, name: (id: string | null) => rows.find((s) => s.id === id)?.full_name ?? null};
}
