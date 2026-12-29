import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';

// What needs care in data/**: used by the brief, the assistant and the weekly content watch.
export type ContentItem = {collection: 'scholarships' | 'articles' | 'guides'; slug: string; path: string; title: string; draft: boolean; deadline: string | null; verifiedAt: string | null; sourceUrl: string | null; recurring: boolean; date: string | null};

const day = (value: unknown): string | null => {
  if (!value) return null;
  const date = new Date(value as string);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
};

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, {withFileTypes: true}).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.md') ? [path.join(dir, e.name)] : []));
}

export function readContentItems(root = process.cwd()): ContentItem[] {
  return (['scholarships', 'articles', 'guides'] as const).flatMap((collection) =>
    walk(path.join(root, 'data', collection)).map((file) => {
      const {data} = matter(fs.readFileSync(file, 'utf-8'));
      const relative = path.relative(root, file).split(path.sep).join('/');
      return {
        collection, path: relative, slug: relative.replace(`data/${collection}/`, '').replace(/\.md$/, ''), title: String(data.title ?? ''), draft: data.draft === true,
        deadline: day(data.deadline), verifiedAt: day(collection === 'guides' ? data.reviewedAt : data.verifiedAt), sourceUrl: data.sourceUrl || null, recurring: data.recurring === true, date: day(data.date ?? data.updated),
      };
    }),
  );
}

const addDays = (now: number, days: number) => new Date(now + days * 86_400_000).toISOString().slice(0, 10);

export function contentStatus(items: ContentItem[], now = Date.now()) {
  const today = addDays(now, 0);
  const bourses = items.filter((i) => i.collection === 'scholarships' && !i.draft);
  const open = bourses.filter((i) => !i.deadline || i.deadline >= today);
  const articles = items.filter((i) => i.collection === 'articles' && !i.draft && i.date).sort((a, b) => b.date!.localeCompare(a.date!));
  return {
    open: open.length,
    expired: bourses.filter((i) => i.deadline && i.deadline < today),
    expiringSoon: open.filter((i) => i.deadline && i.deadline <= addDays(now, 21)).sort((a, b) => a.deadline!.localeCompare(b.deadline!)),
    unverified: open.filter((i) => !i.verifiedAt || i.verifiedAt < addDays(now, -90)),
    drafts: items.filter((i) => i.draft),
    guidesToReview: items.filter((i) => i.collection === 'guides' && !i.draft && (i.verifiedAt ?? '') < addDays(now, -90)),
    lastArticle: articles[0]?.date ?? null,
  };
}
