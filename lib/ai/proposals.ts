import {packageLabel} from '@/lib/admin/catalogue';
import {formatCents, kindLabel, methodLabel} from '@/lib/admin/money';
import {scopeLabel} from '@/lib/admin/price-scopes';

// What a proposal says, once, for the page where a person decides. Everything that will be applied must be shown.
export const PROPOSAL_KINDS = {
  message: 'Message à envoyer', close: 'Changement de statut', agreed_price: 'Prix convenu', payment: 'Paiement à enregistrer', price: 'Tarif public',
  template: 'Modèle de message', client_merge: 'Fusion de clients', document: 'Document à générer', content: 'Contenu du site',
} as const;
export type ProposalKind = keyof typeof PROPOSAL_KINDS;

/** Kinds that only an admin can carry out (the action refuses anyone else). */
export const ADMIN_KINDS: ProposalKind[] = ['price', 'template'];

const channelName = (channel: string) => (channel === 'email' ? 'e-mail' : 'WhatsApp');

/** Applied by the database in the same transaction as the approval. The others act outside it. */
export const DATABASE_KINDS: ProposalKind[] = ['close', 'agreed_price', 'payment', 'price', 'template', 'client_merge'];

export type ProposalLine = {label: string; before?: string; after: string};

/** What the page read just now, for effects that the assistant's text does not carry. */
export type ProposalContext = {followUp?: {before: string; after: string}; payments?: string[]; contract?: {client: string; package: string; price: string; deposit: string; template: string}};

export function describeProposal(kind: string, p: Record<string, any>, now: ProposalContext = {}): ProposalLine[] {
  switch (kind) {
    case 'message':
      return [{label: 'Canal', after: p.channel === 'email' ? 'E-mail' : 'WhatsApp'}];
    case 'close':
      return [{label: 'Statut', before: p.before_label, after: p.status_label}, ...(p.lost_reason_label ? [{label: 'Motif de perte', after: p.lost_reason_label}] : []), ...(p.note ? [{label: 'Raison notée', after: p.note}] : []),
        ...(now.followUp ? [{label: 'Prochaine relance', ...now.followUp}] : [])];
    case 'agreed_price':
      return [{label: 'Prix convenu', before: p.before_label, after: p.after_label}, {label: 'Raison notée', after: p.note}];
    case 'payment':
      return [
        {label: 'Paiement', after: `${kindLabel(p.kind)} de ${formatCents(p.amount_cents, p.currency)}`}, {label: 'Moyen', after: methodLabel(p.method)}, {label: 'Date', after: p.paid_at},
        ...(p.external_ref ? [{label: 'Référence', after: p.external_ref}] : []), ...(p.note ? [{label: 'Note', after: p.note}] : []),
        // The person who decides is the last chance to see that it is already there.
        ...(now.payments ? [{label: 'Paiements déjà enregistrés', after: now.payments.join('\n') || 'Aucun'}] : []),
      ];
    case 'price':
      return [{label: `${p.service_label}, ${scopeLabel(p.scope, packageLabel)}`, before: p.before_cents == null ? 'aucun' : formatCents(p.before_cents), after: formatCents(p.amount_cents)}, {label: 'Raison notée', after: p.note}];
    case 'template':
      return [
        {label: 'Modèle', before: p.before ? `${p.before.label} (${channelName(p.before.channel)})` : undefined, after: `${p.label} (${channelName(p.channel)}, code ${p.code})`},
        {label: 'Texte', before: p.before?.body, after: p.body},
        {label: 'État', after: p.before?.active === false ? 'Désactivé, il le reste' : p.before ? 'Actif' : 'Nouveau, actif'},
      ];
    case 'client_merge':
      return [{label: 'Fiche gardée', after: p.keep_name}, {label: 'Fiche supprimée (ses demandes sont déplacées)', after: p.drop_name}];
    case 'document':
      return [{label: 'Document', after: p.type === 'receipt' ? `Reçu du ${p.payment_label}` : 'Contrat'},
        ...(p.type !== 'receipt' && now.contract ? [{label: 'Client', after: now.contract.client}, {label: 'Service', after: now.contract.package}, {label: 'Prix', after: now.contract.price}, {label: 'Acompte', after: now.contract.deposit}, {label: 'Modèle', after: now.contract.template}] : [])];
    case 'content':
      // Everything below becomes public as soon as a person approves: the repository is open.
      return [
        {label: 'Fichier', after: p.path}, {label: 'Titre public', after: p.summary}, {label: 'Preuves publiées', after: p.evidence},
        ...(p.contacts?.length ? [{label: 'Contacts trouvés dans le texte : sont-ils officiels ?', after: p.contacts.join(', ')}] : []),
        {label: 'Texte complet', after: p.source},
      ];
    default:
      return [{label: 'Type inconnu', after: kind}];
  }
}
