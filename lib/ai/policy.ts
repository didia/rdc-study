// What an assistant may be allowed to do, and how often. The database holds the same permission names
// (ai_permissions_for) and enforces them; this file adds the daily limits and the French labels.

export const PERMISSIONS = {
  'ops.read': {label: 'Lire les demandes et l’activité (contacts masqués)', limit: 1000, byDefault: true},
  'ops.propose': {label: 'Préparer des messages et des propositions à approuver', limit: 60, byDefault: true},
  'ops.act': {label: 'Agir seul : notes, relances, assignation, statuts ouverts, étapes', limit: 60, byDefault: false},
  'contacts.read': {label: 'Voir le téléphone et l’e-mail d’un étudiant à la fois', limit: 30, byDefault: false},
  'finance.read': {label: 'Lire les paiements et les revenus', limit: 200, byDefault: false},
  'platform.read': {label: 'Lire l’état du site et du contenu', limit: 500, byDefault: true},
  'content.propose': {label: 'Préparer du contenu pour le site, relu avant de sortir', limit: 30, byDefault: false},
} as const;

export type AiPermission = keyof typeof PERMISSIONS;
export const PERMISSION_CODES = Object.keys(PERMISSIONS) as AiPermission[];
export const isPermission = (value: string): value is AiPermission => (PERMISSION_CODES as string[]).includes(value);

/** Same rule as ai_permissions_for in the database (which decides). */
export const permissionsForRole = (role: string): AiPermission[] =>
  role === 'admin' ? PERMISSION_CODES : role === 'agent' ? PERMISSION_CODES.filter((p) => p !== 'finance.read') : [];

/** These need to read requests first. The form ticks reading along with them, in view of the person. */
export const NEEDS_READING: AiPermission[] = ['ops.act', 'ops.propose', 'contacts.read', 'finance.read'];

/** What the person ticked, or nothing when the choice is not coherent: a right is never added in silence. */
export function chosenPermissions(chosen: string[], role: string): AiPermission[] {
  const allowed = permissionsForRole(role);
  const kept = PERMISSION_CODES.filter((p) => chosen.includes(p));
  if (kept.some((p) => !allowed.includes(p)) || (!kept.includes('ops.read') && kept.some((p) => NEEDS_READING.includes(p)))) return [];
  return kept;
}

/** What an application may ask for: the scopes it named, or everything the role allows when it named none. */
export function requestedPermissions(scope: string, role: string): AiPermission[] {
  // offline_access only asks for a refresh token, which every connection gets.
  const named = scope.split(/\s+/).filter((s) => s && s !== 'offline_access');
  const asked = named.filter(isPermission);
  const allowed = permissionsForRole(role);
  if (!named.length) return allowed;
  if (asked.length < named.length) return [];
  return allowed.filter((p) => asked.includes(p) || (p === 'ops.read' && asked.some((a) => NEEDS_READING.includes(a))));
}
