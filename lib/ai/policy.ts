// What an assistant may be allowed to do, and how often. The database holds the same permission names
// (ai_permissions_for) and enforces them; this file adds the daily limits and the French labels.

export const PERMISSIONS = {
  'ops.read': {label: 'Lire les demandes et l’activité (contacts masqués)', limit: 1000, byDefault: true},
  'ops.propose': {label: 'Préparer des messages et des propositions à approuver', limit: 60, byDefault: true},
  'ops.act': {label: 'Agir seul : notes, relances, assignation, statuts ouverts, étapes', limit: 60, byDefault: false},
  'contacts.read': {label: 'Voir le téléphone et l’e-mail d’un étudiant à la fois', limit: 30, byDefault: false},
  'finance.read': {label: 'Lire les paiements et les revenus', limit: 200, byDefault: false},
  'platform.read': {label: 'Lire l’état du site et du contenu', limit: 500, byDefault: true},
  'content.propose': {label: 'Proposer du contenu (pull request à valider)', limit: 10, byDefault: true},
} as const;

export type AiPermission = keyof typeof PERMISSIONS;
export const PERMISSION_CODES = Object.keys(PERMISSIONS) as AiPermission[];
export const isPermission = (value: string): value is AiPermission => value in PERMISSIONS;

/** Same rule as ai_permissions_for in the database (which decides). */
export const permissionsForRole = (role: string): AiPermission[] =>
  role === 'admin' ? PERMISSION_CODES : role === 'agent' ? PERMISSION_CODES.filter((p) => p !== 'finance.read') : [];

/** Every other operational right needs to read requests first. */
export function completePermissions(chosen: string[], role: string): AiPermission[] {
  const allowed = permissionsForRole(role);
  const kept = new Set(chosen.filter(isPermission).filter((p) => allowed.includes(p)));
  if (['ops.act', 'ops.propose', 'contacts.read', 'finance.read'].some((p) => kept.has(p as AiPermission))) kept.add('ops.read');
  return PERMISSION_CODES.filter((p) => kept.has(p));
}
