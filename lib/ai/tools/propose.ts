import {z} from 'zod';

import {packageLabel} from '@/lib/admin/catalogue';
import {formatDate} from '@/lib/admin/format';
import {CURRENCIES, effectivePrice, formatCents, kindLabel, PAYMENT_KINDS, PAYMENT_METHODS} from '@/lib/admin/money';
import {dollarsToCents, PRICED_SERVICES, SCOPE_PATTERN} from '@/lib/admin/price-scopes';
import {defaultPaymentInstructions, officeAddress, PLACEHOLDERS, renderTemplate} from '@/lib/admin/templates';
import {serviceLabel} from '@/lib/admin/vocab';
import type {ProposalKind} from '../proposals';
import {maskContacts, visitorLabel} from '../text';
import {clientName, must, requestArg, seeRequest, statusMap, type SeenRequest} from './shared';
import {tool, ToolError, type ToolContext} from './types';

// Level 2: nothing changes until a person approves on /admin/ia/propositions.
const why = z.string().trim().min(3).max(1000).describe('Pourquoi, avec les faits qui le montrent. La personne qui décide lit ce texte.');
const noted = z.string().trim().min(3).max(300).describe('Raison enregistrée dans l’historique');
const amount = z.string().max(20).describe('Montant, par exemple « 450 » ou « 450,50 »');

export async function propose(ctx: ToolContext, kind: ProposalKind, payload: Record<string, unknown>, reason: string, request?: SeenRequest) {
  const {data, error} = await ctx.db.rpc('ai_propose', {p_kind: kind, p_payload: payload as any, p_reason: reason, ...(request ? {p_request: request.id, p_seen: request.version} : {})});
  if (error?.message.includes('Too many')) throw new ToolError('Trop de propositions attendent déjà une décision.');
  if (error?.message.includes('Target changed')) throw new ToolError('La demande vient de changer : relis-la avec get_request, puis recommence.');
  if (error?.message.includes('Target not found')) throw new ToolError('Fiche introuvable.');
  const waiting = error?.message.match(/Already waiting: (\S+)/)?.[1];
  if (waiting === 'elsewhere') throw new ToolError(`Une proposition du même type, faite par une autre connexion, attend déjà : ${ctx.baseUrl}/admin/ia/propositions. Donne ce lien.`);
  if (waiting) throw new ToolError(`Une proposition du même type attend déjà pour cette demande : ${ctx.baseUrl}/admin/ia/propositions#${waiting}. Donne ce lien, ou retire-la avec withdraw_proposal si une personne ne l’a pas encore prise en charge.`);
  if (error) throw new Error(error.message);
  return {proposal: data, status: 'en attente d’une personne', link: `${ctx.baseUrl}/admin/ia/propositions#${data}`, note: 'Rien n’est changé ni envoyé. Donne ce lien.'};
}

const cents = (value: string) => {
  const result = dollarsToCents(value);
  if (result === null) throw new ToolError(`Montant invalide : ${value}`);
  return result;
};

export const proposeTools = [
  tool({
    name: 'prepare_message', title: 'Préparer un message', permission: 'ops.propose', readOnly: false,
    description: 'Prépare un WhatsApp ou un e-mail à partir d’un modèle ou d’un texte. Une personne relit, ouvre l’application et envoie : le numéro est ajouté sans t’être montré. Variables : ' + PLACEHOLDERS.map((p) => `{{${p}}}`).join(', '),
    input: z.object({request: requestArg, template: z.string().max(40).optional().describe('Code d’un modèle (get_options)'), text: z.string().trim().min(5).max(3000).optional(), channel: z.enum(['whatsapp', 'email']).default('whatsapp'), why}),
    run: async (args, ctx) => {
      const r = await seeRequest(ctx, args.request);
      let {channel} = args;
      let body = args.text;
      if (!body) {
        if (!args.template) throw new ToolError('Donne un modèle ou un texte.');
        const found = must(await ctx.db.from('message_templates').select('body_fr, channel').eq('code', args.template).eq('is_active', true).limit(1))[0];
        if (!found) throw new ToolError(`Modèle inconnu : ${args.template}`);
        body = found.body_fr;
        channel = found.channel as typeof channel;
      }
      const template = body;
      const render = (first: string, last?: string) => renderTemplate(template, {
        first_name: first, last_name: last, package: r.package_slug ? packageLabel(r.package_slug) : serviceLabel(r.service_type), reference: r.reference,
        staff_name: ctx.grant.staff_name.split(' ')[0], payment_instructions: defaultPaymentInstructions(), office_address: officeAddress(),
      });
      const text = render(r.client?.first_name ?? '', r.client?.last_name);
      const shown = render(visitorLabel(r.client?.first_name) ?? '', visitorLabel(r.client?.last_name) ?? '');
      // The person sees the exact text. The assistant gets it with what a visitor may have typed as a name hidden.
      return {...(await propose(ctx, 'message', {channel, body: text}, args.why, r)), text: shown};
    },
  }),
  tool({
    name: 'propose_close', title: 'Proposer de clore, gagner ou rouvrir', permission: 'ops.propose', readOnly: false,
    description: 'Propose un statut que tu ne peux pas poser seul : perdu (avec motif), gagné, livraison, ou réouverture (avec raison).',
    input: z.object({request: requestArg, status: z.string().max(40), lost_reason: z.string().max(40).optional().describe('Obligatoire pour un statut perdu (get_options)'), note: z.string().trim().max(300).optional().describe('Raison enregistrée ; obligatoire pour rouvrir'), why}),
    run: async (args, ctx) => {
      const [r, statuses] = await Promise.all([seeRequest(ctx, args.request), statusMap(ctx)]);
      const stage = statuses.stage(args.status);
      if (!stage) throw new ToolError(`Statut inconnu : ${args.status}`);
      if (r.status === args.status) throw new ToolError('La demande a déjà ce statut.');
      if (stage === 'open' && statuses.stage(r.status) === 'open') throw new ToolError('Entre statuts ouverts, utilise move_request.');
      if (stage !== 'lost' && statuses.stage(r.status) === 'lost' && !args.note) throw new ToolError('Une réouverture demande une raison (note).');
      let label: string | undefined;
      if (stage === 'lost') {
        label = must(await ctx.db.from('lost_reasons').select('label_fr').eq('code', args.lost_reason ?? '').eq('is_active', true).limit(1))[0]?.label_fr;
        if (!label) throw new ToolError('Un statut perdu demande un motif valide (lost_reasons dans get_options).');
      }
      return propose(ctx, 'close', {status: args.status, status_label: statuses.label(args.status), before_label: statuses.label(r.status), lost_reason: stage === 'lost' ? args.lost_reason : null, lost_reason_label: label ?? null, note: args.note ?? null}, args.why, r);
    },
  }),
  tool({
    name: 'propose_agreed_price', title: 'Proposer un prix convenu', permission: 'ops.propose', readOnly: false,
    description: 'Propose le prix convenu avec un étudiant.',
    input: z.object({request: requestArg, amount, currency: z.enum(CURRENCIES).default('USD'), note: noted, why}),
    run: async (args, ctx) => {
      const r = await seeRequest(ctx, args.request);
      const price = effectivePrice(r);
      return propose(ctx, 'agreed_price', {amount_cents: cents(args.amount), currency: args.currency, note: args.note, before_label: price == null ? '—' : formatCents(price, r.agreed_currency), after_label: formatCents(cents(args.amount), args.currency)}, args.why, r);
    },
  }),
  tool({
    name: 'propose_payment', title: 'Proposer un paiement reçu', permission: 'ops.propose', readOnly: false,
    description: 'Propose d’inscrire un paiement déjà reçu. Un remboursement ou une annulation se fait dans la console.',
    input: z.object({
      request: requestArg, kind: z.enum(PAYMENT_KINDS.map((k) => k.code).filter((c) => c !== 'refund') as [string, ...string[]]), amount, currency: z.enum(CURRENCIES).default('USD'),
      method: z.enum(PAYMENT_METHODS.map((m) => m.code) as [string, ...string[]]), paid_at: z.iso.date(), external_ref: z.string().trim().max(120).optional(), note: z.string().trim().max(500).optional(), why,
      version: z.string().max(64).optional().describe('« version » rendue par get_request : refuse la proposition si un paiement est arrivé depuis ta lecture'),
    }),
    run: async ({request, why: reason, amount: value, version, ...args}, ctx) => {
      const now = await seeRequest(ctx, request);
      const r = {...now, version: version ?? now.version};
      if (args.paid_at > new Date().toISOString().slice(0, 10)) throw new ToolError('La date du paiement est dans le futur.');
      if (cents(value) === 0) throw new ToolError('Le montant doit être supérieur à zéro.');
      return propose(ctx, 'payment', {...args, amount_cents: cents(value)}, reason, r);
    },
  }),
  tool({
    name: 'propose_price_change', title: 'Proposer un tarif public', permission: 'ops.propose', readOnly: false,
    description: 'Propose un nouveau tarif affiché sur le site. Un administrateur décide.',
    input: z.object({service: z.enum(PRICED_SERVICES.filter((s) => !('locked' in s && s.locked)).map((s) => s.code) as [string, ...string[]]), scope: z.string().regex(SCOPE_PATTERN).default('*').describe('* ou kind:visa ou pkg:canada/visa'), amount, note: noted, why}),
    run: async (args, ctx) => {
      const service = PRICED_SERVICES.find((s) => s.code === args.service)!;
      if (args.scope !== '*' && !service.allowExceptions) throw new ToolError('Ce service n’a pas d’exception de tarif.');
      return propose(ctx, 'price', {service: args.service, service_label: service.label, scope: args.scope, amount_cents: cents(args.amount), note: args.note}, args.why);
    },
  }),
  tool({
    name: 'propose_template', title: 'Proposer un modèle de message', permission: 'ops.propose', readOnly: false,
    description: 'Propose de créer ou de modifier un modèle. Un administrateur décide.',
    input: z.object({code: z.string().regex(/^[a-z0-9_]{2,40}$/), label: z.string().trim().min(2).max(80), channel: z.enum(['whatsapp', 'email']), body: z.string().trim().min(5).max(2000), why}),
    run: async ({why: reason, ...args}, ctx) => {
      const unknown = [...args.body.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)].map((m) => m[1]).filter((v) => !PLACEHOLDERS.includes(v));
      if (unknown.length) throw new ToolError(`Variables inconnues : ${unknown.join(', ')}`);
      return propose(ctx, 'template', args, reason);
    },
  }),
  tool({
    name: 'propose_client_merge', title: 'Proposer une fusion de clients', permission: 'ops.propose', readOnly: false,
    description: 'Propose de fusionner deux fiches de la même personne (identifiants de find_client). La fiche supprimée ne revient pas.',
    input: z.object({keep: z.uuid(), drop: z.uuid(), why}),
    run: async (args, ctx) => {
      if (args.keep.toLowerCase() === args.drop.toLowerCase()) throw new ToolError('Il faut deux fiches différentes.');
      return propose(ctx, 'client_merge', {keep: args.keep, drop: args.drop}, args.why);
    },
  }),
  tool({
    name: 'propose_document', title: 'Proposer un contrat ou un reçu', permission: 'ops.propose', readOnly: false,
    description: 'Propose de générer le contrat, ou le reçu du dernier paiement (finance.read nécessaire pour un reçu).',
    input: z.object({request: requestArg, type: z.enum(['contract', 'receipt']), why}),
    run: async (args, ctx) => {
      const r = await seeRequest(ctx, args.request);
      if (args.type === 'contract') {
        if (effectivePrice(r) == null) throw new ToolError('Pas de prix : proposer d’abord un prix convenu.');
        return propose(ctx, 'document', {type: 'contract'}, args.why, r);
      }
      if (!(await ctx.charge('finance.read'))) throw new ToolError('Un reçu demande le droit de lire les paiements, et sa limite du jour n’est peut-être plus disponible.');
      const payment = must(await ctx.db.from('payments').select('id, kind, amount_cents, currency, paid_at').eq('request_id', r.id).is('voided_at', null).neq('kind', 'refund').order('paid_at', {ascending: false}).limit(1))[0];
      if (!payment) throw new ToolError('Aucun paiement visible pour cette demande.');
      return propose(ctx, 'document', {type: 'receipt', payment_id: payment.id, payment_label: `${formatDate(payment.paid_at)}, ${kindLabel(payment.kind)} de ${formatCents(payment.amount_cents, payment.currency)}`}, args.why, r);
    },
  }),
  tool({
    name: 'list_proposals', title: 'Suivre les propositions', permission: 'ops.propose', readOnly: true,
    description: 'Propositions récentes de cette connexion et leur décision.',
    input: z.object({status: z.enum(['pending', 'done', 'failed', 'refused', 'void']).optional()}),
    run: async (args, ctx) => {
      let query = ctx.db.from('ai_proposals').select('id, kind, reason, status, result, created_at, decided_at, request:service_requests(id, reference, client:clients(first_name, last_name))').order('created_at', {ascending: false}).limit(30);
      if (args.status) query = query.eq('status', args.status);
      return must(await query).map((p: any) => ({...p, reason: maskContacts(p.reason), result: p.result && maskContacts(p.result), request: p.request ? `${p.request.reference} (${clientName(p.request)})` : null, link: `${ctx.baseUrl}/admin/ia/propositions#${p.id}`}));
    },
  }),
  tool({
    name: 'withdraw_proposal', title: 'Retirer une proposition', permission: 'ops.propose', readOnly: false,
    description: 'Retire une de tes propositions encore en attente.',
    input: z.object({proposal: z.uuid()}),
    run: async (args, ctx) => {
      if (!must(await ctx.db.rpc('ai_withdraw', {p_id: args.proposal}))) throw new ToolError('Proposition introuvable ou déjà décidée.');
      return {done: 'Proposition retirée'};
    },
  }),
];
