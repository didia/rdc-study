import {z} from 'zod';

import {listPackages} from '@/lib/admin/catalogue';
import {checklistFor, toggled, type ChecklistState} from '@/lib/admin/checklist';
import {nextFollowUpOnStatusChange} from '@/lib/admin/followup';
import {adminDay, formatDate, zonedDayStart} from '@/lib/admin/format';
import {CHANNELS, channelLabel} from '@/lib/admin/vocab';
import {findRequest, must, requestArg, requestLink, staffMap, statusMap, type AiRequest} from './shared';
import {tool, ToolError, type ToolContext} from './types';

// Level 1: internal and reversible. The database refuses anything beyond, whatever this code asks.
const note = z.string().trim().min(2).max(2000);
const CHANGED = 'La demande a changé entre-temps. Relis-la avec get_request puis recommence.';

async function update(ctx: ToolContext, r: AiRequest, patch: Record<string, unknown>) {
  const {data, error} = await ctx.db.from('service_requests').update(patch as any).eq('id', r.id).eq('updated_at', r.updated_at).select('id');
  if (error?.code === '42501') throw new ToolError('Refusé : cette action demande une personne. Utilise une proposition (propose_…).');
  if (error) throw new Error(error.message);
  if (!data.length) throw new ToolError(CHANGED);
}

async function addEvent(ctx: ToolContext, r: AiRequest, event: {type: 'note' | 'contact_attempt'; body: string | null; channel?: string | null}) {
  const {error} = await ctx.db.from('request_events').insert({request_id: r.id, actor_id: ctx.grant.staff_id, channel: null, ...event} as any);
  if (error) throw new Error(error.message);
}

const done = (ctx: ToolContext, r: AiRequest, what: string, undo: string) => ({done: `${r.reference} : ${what}`, undo, link: requestLink(ctx, r.id)});

export const actTools = [
  tool({
    name: 'add_note', title: 'Ajouter une note', permission: 'ops.act', readOnly: false,
    description: 'Ajoute une note interne à l’historique. Elle ne s’efface pas : une correction est une nouvelle note.',
    input: z.object({request: requestArg, note}),
    run: async (args, ctx) => {
      const r = await findRequest(ctx, args.request);
      await addEvent(ctx, r, {type: 'note', body: args.note});
      return done(ctx, r, 'note ajoutée', 'Ajouter une note de correction');
    },
  }),
  tool({
    name: 'log_contact', title: 'Noter un contact', permission: 'ops.act', readOnly: false,
    description: 'Note un échange déjà fait par une personne (appel, WhatsApp, visite). N’envoie rien.',
    input: z.object({request: requestArg, channel: z.enum(CHANNELS.map((c) => c.code) as [string, ...string[]]), note: note.optional()}),
    run: async (args, ctx) => {
      const r = await findRequest(ctx, args.request);
      await addEvent(ctx, r, {type: 'contact_attempt', channel: args.channel, body: args.note ?? null});
      return done(ctx, r, `contact noté (${channelLabel(args.channel)})`, 'Ajouter une note de correction');
    },
  }),
  tool({
    name: 'set_follow_up', title: 'Fixer une relance', permission: 'ops.act', readOnly: false,
    description: 'Fixe, reporte ou retire (date vide) la prochaine relance, à 8 h heure de Kinshasa.',
    input: z.object({request: requestArg, date: z.union([z.iso.date(), z.literal('')]).describe('aaaa-mm-jj, ou vide pour retirer')}),
    run: async (args, ctx) => {
      const r = await findRequest(ctx, args.request);
      const at = args.date ? new Date(zonedDayStart(args.date).getTime() + 8 * 3_600_000) : null;
      if (at && (at.getTime() < Date.now() - 86_400_000 || at.getTime() > Date.now() + 366 * 86_400_000)) throw new ToolError('La date doit être entre aujourd’hui et un an.');
      await update(ctx, r, {next_follow_up_at: at?.toISOString() ?? null});
      return done(ctx, r, at ? `relance le ${formatDate(at.toISOString())}` : 'relance retirée', r.next_follow_up_at ? `set_follow_up avec date « ${adminDay(r.next_follow_up_at)} »` : 'set_follow_up avec une date vide');
    },
  }),
  tool({
    name: 'assign_request', title: 'Assigner', permission: 'ops.act', readOnly: false,
    description: 'Confie la demande à une personne de l’équipe (nom exact de get_options), ou la libère (nom vide).',
    input: z.object({request: requestArg, person: z.string().trim().max(120)}),
    run: async (args, ctx) => {
      const [r, staff] = await Promise.all([findRequest(ctx, args.request), staffMap(ctx)]);
      const matches = staff.rows.filter((s) => s.active && ['admin', 'agent'].includes(s.role) && s.full_name.toLowerCase() === args.person.toLowerCase());
      if (args.person && matches.length !== 1) throw new ToolError(matches.length ? 'Deux personnes portent ce nom : assigne depuis la console.' : `Personne inconnue : ${args.person}. Voir get_options.`);
      await update(ctx, r, {assigned_to: matches[0]?.id ?? null});
      return done(ctx, r, args.person ? `assignée à ${matches[0].full_name}` : 'sans responsable', r.assigned_to ? `assign_request avec « ${staff.name(r.assigned_to)} »` : 'assign_request avec un nom vide');
    },
  }),
  tool({
    name: 'move_request', title: 'Changer de statut ouvert', permission: 'ops.act', readOnly: false,
    description: 'Déplace entre statuts ouverts et ajuste la relance. Pour clore, gagner ou rouvrir : propose_close.',
    input: z.object({request: requestArg, status: z.string().max(40), reason: z.string().trim().max(500).optional()}),
    run: async (args, ctx) => {
      const [r, statuses] = await Promise.all([findRequest(ctx, args.request), statusMap(ctx)]);
      if (statuses.stage(args.status) !== 'open' || statuses.stage(r.status) !== 'open') throw new ToolError('Seulement entre statuts ouverts. Pour le reste : propose_close.');
      if (r.status === args.status) return {done: `${r.reference} est déjà « ${statuses.label(r.status)} »`};
      const reminder = nextFollowUpOnStatusChange('open', args.status, 'auto');
      await update(ctx, r, {status: args.status, status_reason: args.reason ?? null, ...(reminder.set ? {next_follow_up_at: reminder.value?.toISOString() ?? null} : {})});
      return done(ctx, r, `${statuses.label(r.status)} → ${statuses.label(args.status)}`, `move_request avec « ${r.status} »`);
    },
  }),
  tool({
    name: 'tick_delivery_step', title: 'Cocher une étape', permission: 'ops.act', readOnly: false,
    description: 'Coche ou décoche une étape d’accompagnement (clé de delivery_steps dans get_request).',
    input: z.object({request: requestArg, step: z.string().regex(/^[a-z0-9_]{1,60}$/), done: z.boolean().default(true)}),
    run: async (args, ctx) => {
      const r = await findRequest(ctx, args.request);
      const step = checklistFor(r.package_slug, listPackages().find((p) => p.slug === r.package_slug)?.services).find((i) => i.key === args.step);
      if (!step) throw new ToolError('Étape inconnue. Voir delivery_steps dans get_request.');
      const current = must(await ctx.db.from('service_requests').select('delivery_checklist').eq('id', r.id).single()).delivery_checklist as ChecklistState;
      const saved = await ctx.db.rpc('ai_tick_step', {
        p_id: r.id, p_expected_updated_at: r.updated_at, p_checklist: toggled(current, args.step, args.done, ctx.grant.staff_id) as any, p_key: args.step, p_done: args.done, p_label: step.label,
      });
      if (saved.error) throw new Error(saved.error.message);
      if (!saved.data) throw new ToolError(CHANGED);
      return done(ctx, r, `${step.label} : ${args.done ? 'fait' : 'à faire'}`, `tick_delivery_step avec done = ${!args.done}`);
    },
  }),
];
