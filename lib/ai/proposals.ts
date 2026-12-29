import {packageLabel} from '@/lib/admin/catalogue';
import {formatCents, kindLabel, methodLabel} from '@/lib/admin/money';
import {scopeLabel} from '@/lib/admin/price-scopes';

// What a proposal says, once, for the page where a person decides. Everything that will be applied must be shown.
export const PROPOSAL_KINDS = {
  message: 'Message à envoyer', close: 'Changement de statut', agreed_price: 'Prix convenu', payment: 'Paiement à enregistrer', price: 'Tarif public',
  template: 'Modèle de message', client_merge: 'Fusion de clients', document: 'Document à générer',
} as const;
export type ProposalKind = keyof typeof PROPOSAL_KINDS;

/** Kinds that only an admin can carry out (the action refuses anyone else). */
export const ADMIN_KINDS: ProposalKind[] = ['price', 'template'];

export type ProposalLine = {label: string; before?: string; after: string};

export function describeProposal(kind: string, p: Record<string, any>): ProposalLine[] {
  switch (kind) {
    case 'message':
      return [{label: 'Canal', after: p.channel === 'email' ? 'E-mail' : 'WhatsApp'}];
    case 'close':
      return [{label: 'Statut', before: p.before_label, after: p.status_label}, ...(p.lost_reason_label ? [{label: 'Motif de perte', after: p.lost_reason_label}] : []), ...(p.note ? [{label: 'Raison notée', after: p.note}] : [])];
    case 'agreed_price':
      return [{label: 'Prix convenu', before: p.before_label, after: p.after_label}, {label: 'Raison notée', after: p.note}];
    case 'payment':
      return [
        {label: 'Paiement', after: `${kindLabel(p.kind)} de ${formatCents(Math.round(Number(p.amount) * 100), p.currency)}`}, {label: 'Moyen', after: methodLabel(p.method)}, {label: 'Date', after: p.paid_at},
        ...(p.external_ref ? [{label: 'Référence', after: p.external_ref}] : []), ...(p.note ? [{label: 'Note', after: p.note}] : []),
      ];
    case 'price':
      return [{label: `${p.service_label}, ${scopeLabel(p.scope, packageLabel)}`, before: p.before_label, after: p.after_label}, {label: 'Raison notée', after: p.note}];
    case 'template':
      return [{label: 'Modèle', before: p.before?.label, after: `${p.label} (${p.channel === 'email' ? 'e-mail' : 'WhatsApp'}, code ${p.code})`}, {label: 'Texte', before: p.before?.body, after: p.body}];
    case 'client_merge':
      return [{label: 'Fiche gardée', after: p.keep_name}, {label: 'Fiche supprimée (ses demandes sont déplacées)', after: p.drop_name}];
    case 'document':
      return [{label: 'Document', after: p.type === 'receipt' ? `Reçu du ${p.payment_label}` : 'Contrat, avec le prix convenu actuel'}];
    default:
      return [{label: 'Type inconnu', after: kind}];
  }
}
