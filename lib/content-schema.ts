import {z} from 'zod';

// Rules for the front matter of data/**. Used by the content test (CI) and by the assistant tool that proposes
// content, so both refuse the same mistakes.

export const LEVELS = ['undergraduate', 'graduate', 'postgraduate', 'research', 'internship', 'formation', 'all'] as const;

// Same list as the "Pays de destination" options of public/cms/config.yml (a test compares them).
export const TARGET_COUNTRIES = [
  'africa', 'sa', 'de', 'au', 'be', 'br', 'bi', 'cm', 'ca', 'cf', 'cn', 'cytr', 'cg', 'kr', 'ci', 'eg', 'ae', 'es', 'us', 'fr', 'gh',
  'gr', 'hu', 'in', 'ie', 'il', 'jp', 'mg', 'ma', 'mu', 'mr', 'ng', 'pt', 'cd', 'ro', 'gb', 'rw', 'sn', 'sg', 'se', 'ch', 'tw', 'tn', 'tr'
] as const;

const text = (max: number) => z.string().trim().min(1).max(max);
// YAML dates are parsed as Date by gray-matter; the CMS writes ISO strings.
const date = z.union([z.date(), z.string().trim().min(1)]).refine((v) => !Number.isNaN(new Date(v).getTime()), 'date invalide');
const optional = <T extends z.ZodType>(schema: T) => z.union([schema, z.literal(''), z.null()]).optional();
const officialUrl = z.url({protocol: /^https$/, message: 'adresse https attendue'});

const common = {
  draft: z.boolean().optional(),
  title: text(250),
  excerpt: text(1500),
  tags: z.array(z.string()).nullish(),
  thumbnail: optional(z.string())
};

export const scholarshipSchema = z.looseObject({
  ...common,
  deadline: optional(date),
  startDate: optional(date),
  levels: z.array(z.enum(LEVELS)).nonempty().or(z.enum(LEVELS)),
  targetCountries: z.array(z.enum(TARGET_COUNTRIES)).nonempty(),
  /** Official page the facts come from, and the day someone read it. */
  sourceUrl: optional(officialUrl),
  verifiedAt: optional(date),
  /** The programme opens again every year. */
  recurring: z.boolean().optional()
});

export const articleSchema = z.looseObject({...common, date});
export const guideSchema = z.looseObject({...common, slug: text(200), updated: optional(date), sourceUrl: optional(officialUrl), reviewedAt: optional(date)});

export const CONTENT_SCHEMAS = {scholarships: scholarshipSchema, articles: articleSchema, guides: guideSchema} as const;
export type ContentCollection = keyof typeof CONTENT_SCHEMAS;

export function contentProblems(collection: ContentCollection, data: unknown): string[] {
  const result = CONTENT_SCHEMAS[collection].safeParse(data);
  return result.success ? [] : result.error.issues.map((i) => `${i.path.join('.') || 'front matter'}: ${i.message}`);
}

/** Local images used by the front matter or the body (`/images/uploads/...`). */
export function localImages(thumbnail: unknown, body: string): string[] {
  const found = [...body.matchAll(/\]\((\/images\/[^)\s"]+)/g)].map((m) => m[1]);
  if (typeof thumbnail === 'string' && thumbnail.startsWith('/images/')) found.push(thumbnail);
  return [...new Set(found)];
}

/** Links to the site's own pages (`/bourses/...`), without anchor or query. */
export function internalLinks(body: string): string[] {
  const found = [...body.matchAll(/\]\((?:https?:\/\/(?:www\.)?rdcetudes\.com)?(\/(?:bourses|articles|guides)\/[^)\s"#?]+)/g)].map((m) => m[1]);
  return [...new Set(found.map((link) => link.replace(/\/$/, '')))];
}
