import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import {z} from 'zod';

import {contentProblems, internalLinks, localImages, type ContentCollection} from '@/lib/content-schema';
import {extractEmails, extractPhones} from '../text';
import {propose} from './propose';
import {tool, ToolError} from './types';

const ROOT = process.cwd();
/** Only Markdown under the three content folders: no code, no configuration, no way up. */
export const CONTENT_PATH = /^data\/(scholarships|articles|guides)\/(?:[a-z0-9][a-z0-9-]*\/)?[a-z0-9][a-z0-9-]*\.md$/;

/** Only looks under public/images: a path that climbs out is a missing image, whatever is there. */
function imageExists(src: string): boolean {
  try {
    const file = path.resolve(ROOT, 'public', `.${decodeURIComponent(src)}`);
    return file.startsWith(path.join(ROOT, 'public', 'images') + path.sep) && fs.existsSync(file);
  } catch {
    return false;
  }
}

export function checkContent(file: string, source: string, today = new Date().toISOString().slice(0, 10)): string[] {
  const match = CONTENT_PATH.exec(file);
  if (!match) return ['Chemin refusé : data/scholarships|articles|guides/<nom>.md, en minuscules et tirets'];
  let parsed: matter.GrayMatterFile<string>;
  try {
    // gray-matter can run JavaScript front matter: only YAML is accepted.
    if (!/^---\r?\n/.test(source)) return ['Le fichier doit commencer par un en-tête YAML entre ---'];
    parsed = matter(source, {language: 'yaml'});
  } catch {
    return ['En-tête YAML illisible'];
  }
  const collection = match[1] as ContentCollection;
  const problems = contentProblems(collection, parsed.data);
  if (parsed.content.trim().length < 200) problems.push('Texte trop court (200 caractères au moins)');
  if (/<\s*(script|iframe|object|embed|form|style)\b|javascript:|\son\w+\s*=/i.test(source)) problems.push('HTML actif interdit');
  if (localImages(parsed.data.thumbnail, parsed.content).some((src) => !imageExists(src))) problems.push('Une image citée n’existe pas');
  if (internalLinks(parsed.content).some((link) => link.includes('..'))) problems.push('Lien interne invalide');
  if (collection === 'scholarships') {
    if (!parsed.data.sourceUrl) problems.push('sourceUrl : page officielle obligatoire');
    const verified = parsed.data.verifiedAt ? new Date(parsed.data.verifiedAt).toISOString().slice(0, 10) : '';
    if (!verified || verified > today) problems.push('verifiedAt : jour où la page officielle a été lue');
  }
  return problems;
}

export const contentTools = [
  tool({
    name: 'get_content', title: 'Lire un contenu', permission: 'platform.read', readOnly: true,
    description: 'Source Markdown complète d’une bourse, d’un article ou d’un guide (chemin donné par get_content_status). Sert aussi d’exemple de format.',
    input: z.object({path: z.string().max(200)}),
    run: async (args) => {
      if (!CONTENT_PATH.test(args.path)) throw new ToolError('Chemin refusé.');
      const file = path.join(ROOT, args.path);
      if (!fs.existsSync(file)) throw new ToolError('Contenu introuvable.');
      return {path: args.path, source: fs.readFileSync(file, 'utf-8')};
    },
  }),
  tool({
    name: 'propose_content', title: 'Proposer un contenu', permission: 'content.propose', readOnly: false,
    description: 'Prépare un fichier Markdown complet. Rien ne sort de la console avant qu’une personne ait relu le texte ; la pull request est créée à ce moment. Source officielle uniquement ; n’invente jamais une date ; aucun nom, histoire ou contact d’étudiant.',
    input: z.object({path: z.string().max(200), source: z.string().min(100).max(60_000), summary: z.string().trim().min(5).max(120), evidence: z.string().trim().min(10).max(3000).describe('Pour chaque date et condition : adresse officielle et citation exacte. Sera public')}),
    run: async (args, ctx) => {
      const problems = checkContent(args.path, args.source);
      if (problems.length) throw new ToolError(`À corriger :\n- ${problems.join('\n- ')}`);
      // The repository is public: a branch is a publication. A person reads everything first, and is shown the contacts.
      const all = `${args.path}\n${args.source}\n${args.summary}\n${args.evidence}`;
      return propose(ctx, 'content', {...args, contacts: [...extractEmails(all), ...extractPhones(all)].slice(0, 30)}, `Contenu : ${args.summary}`);
    },
  }),
];
