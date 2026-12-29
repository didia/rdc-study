import {isOverdue, isWaitingTooLong} from './followup';

export type DigestRequest = {
  id: string;
  reference: string;
  status: string;
  assigned_to: string | null;
  next_follow_up_at: string | null;
  last_activity_at: string;
  clientName: string;
};

/** Roles that get the morning digest: it only lists assigned (and, for admins, unassigned) open requests. */
export const DIGEST_ROLES = ['admin', 'agent'] as const;
export const receivesDigest = (role: string) => (DIGEST_ROLES as readonly string[]).includes(role);

/** One line of the morning email that is not a request: a proposal to decide, a job that failed, a scholarship closing. */
export type DigestNote = {text: string; path: string};
export type Digest = {overdue: DigestRequest[]; unassignedNew: DigestRequest[]; waiting: DigestRequest[]; notes?: DigestNote[]; review?: string[]};

/** What one person should look at this morning. Unassigned new requests go to admins only. */
export function buildDigest(requests: DigestRequest[], userId: string, role: string, now: number = Date.now()): Digest {
  const mine = requests.filter((r) => r.assigned_to === userId);
  const overdue = mine.filter((r) => isOverdue(r.next_follow_up_at, now));
  const overdueIds = new Set(overdue.map((r) => r.id));
  return {
    overdue,
    unassignedNew: role === 'admin' ? requests.filter((r) => r.status === 'new' && !r.assigned_to) : [],
    waiting: mine.filter((r) => !overdueIds.has(r.id) && isWaitingTooLong(r.status, r.last_activity_at, now)),
  };
}

export const digestIsEmpty = (d: Digest) => d.overdue.length + d.unassignedNew.length + d.waiting.length + (d.notes?.length ?? 0) + (d.review?.length ?? 0) === 0;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]!);

export function digestEmail(name: string, digest: Digest, baseUrl: string): {subject: string; text: string; html: string} {
  const sections: [string, DigestRequest[]][] = [
    ['À relancer', digest.overdue],
    ['Nouvelles demandes non assignées', digest.unassignedNew],
    ['En attente depuis trop longtemps', digest.waiting],
  ];
  const lines = sections
    .filter(([, rows]) => rows.length)
    .map(([title, rows]) => `${title} (${rows.length})\n${rows.map((r) => `  - ${r.reference} ${r.clientName} : ${baseUrl}/admin/demandes/${r.id}`).join('\n')}`);
  const notes = digest.notes ?? [];
  const review = digest.review ?? [];
  if (notes.length) lines.push(`À décider ou vérifier\n${notes.map((n) => `  - ${n.text} : ${baseUrl}${n.path}`).join('\n')}`);
  if (review.length) lines.push(`La semaine passée\n${review.map((r) => `  - ${r}`).join('\n')}`);
  const extraHtml =
    (notes.length ? `<h3>À décider ou vérifier</h3><ul>${notes.map((n) => `<li><a href="${baseUrl}${n.path}">${esc(n.text)}</a></li>`).join('')}</ul>` : '') +
    (review.length ? `<h3>La semaine passée</h3><ul>${review.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : '');
  const html = sections
    .filter(([, rows]) => rows.length)
    .map(
      ([title, rows]) =>
        `<h3>${esc(title)} (${rows.length})</h3><ul>${rows
          .map((r) => `<li><a href="${baseUrl}/admin/demandes/${r.id}">${esc(r.reference)}</a> ${esc(r.clientName)}</li>`)
          .join('')}</ul>`,
    )
    .join('');
  const total = digest.overdue.length + digest.unassignedNew.length + digest.waiting.length;
  return {
    subject: total || !notes.length ? `RDC Études – ${total} ${total === 1 ? 'demande à traiter' : 'demandes à traiter'} aujourd'hui` : `RDC Études – ${notes.length} point(s) à vérifier`,
    text: `Bonjour ${name},\n\n${lines.join('\n\n')}\n\nConsole : ${baseUrl}/admin`,
    html: `<p>Bonjour ${esc(name)},</p>${html}${extraHtml}<p><a href="${baseUrl}/admin">Ouvrir la console</a></p>`,
  };
}

export function newRequestEmail(args: {reference: string; clientName: string; service: string; destination: string | null; requestId: string; baseUrl: string}) {
  const url = `${args.baseUrl}/admin/demandes/${args.requestId}`;
  const detail = [args.service, args.destination].filter(Boolean).join(' · ');
  return {
    subject: `Nouvelle demande ${args.reference} – ${args.clientName}`,
    text: `Nouvelle demande reçue sur le site.\n\n${args.reference} – ${args.clientName}\n${detail}\n\n${url}`,
    html: `<p>Nouvelle demande reçue sur le site.</p><p><strong>${esc(args.reference)}</strong> – ${esc(args.clientName)}<br>${esc(detail)}</p><p><a href="${url}">Ouvrir la demande</a></p>`,
  };
}
