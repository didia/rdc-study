import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import {describe, expect, it} from 'vitest';

import {CONTENT_SCHEMAS, contentProblems, internalLinks, localImages, TARGET_COUNTRIES, type ContentCollection} from '../content-schema';

const ROOT = process.cwd();
const walk = (dir: string): string[] =>
  fs.readdirSync(dir, {withFileTypes: true}).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : e.name.endsWith('.md') ? [full] : [];
  });

const files = (Object.keys(CONTENT_SCHEMAS) as ContentCollection[]).flatMap((collection) =>
  walk(path.join(ROOT, 'data', collection)).map((file) => {
    const {data, content} = matter(fs.readFileSync(file, 'utf-8'));
    return {collection, file, name: path.relative(ROOT, file), data, content};
  })
);

const pages = new Set(
  files.map(({collection, file, data}) =>
    collection === 'guides'
      ? `/guides/${data.slug}`
      : `/${collection === 'scholarships' ? 'bourses' : 'articles'}/${path.basename(file, '.md')}`
  )
);
// Exact names, as on the Linux server: macOS ignores case and accent encoding.
const images = new Set(fs.readdirSync(path.join(ROOT, 'public/images'), {recursive: true, encoding: 'utf-8'}).map((f) => `/images/${f}`));
const redirects = fs.readFileSync(path.join(ROOT, 'next.config.mjs'), 'utf-8');

describe('content', () => {
  it.each(files.map((f) => [f.name, f] as const))('%s', (_name, {collection, data, content}) => {
    expect(contentProblems(collection, data)).toEqual([]);
    const missing = localImages(data.thumbnail, content).filter((src) => !images.has(decodeURI(src)));
    expect(missing, 'missing images').toEqual([]);
    const broken = internalLinks(content).filter((link) => !pages.has(link) && !redirects.includes(`'${link}'`));
    expect(broken, 'broken internal links').toEqual([]);
  });

  it('uses the same countries as the CMS', () => {
    const cms = fs.readFileSync(path.join(ROOT, 'public/cms/config.yml'), 'utf-8');
    const block = cms.slice(cms.indexOf('name: targetCountries'), cms.indexOf("label: Forfaits d'accompagnement"));
    expect([...block.matchAll(/value: (\w+)/g)].map((m) => m[1]).sort()).toEqual([...TARGET_COUNTRIES].sort());
  });
});

describe('content rules', () => {
  const valid = {title: 'Bourse', excerpt: 'Texte', levels: ['graduate'], targetCountries: ['ca'], deadline: '2027-03-01'};
  it('accepts a complete scholarship and refuses the usual mistakes', () => {
    expect(contentProblems('scholarships', valid)).toEqual([]);
    expect(contentProblems('scholarships', {...valid, targetCountries: ['canada']})[0]).toContain('targetCountries');
    expect(contentProblems('scholarships', {...valid, deadline: 'bientôt'})[0]).toContain('deadline');
    expect(contentProblems('scholarships', {...valid, sourceUrl: 'http://example.org'})[0]).toContain('sourceUrl');
    expect(contentProblems('scholarships', {...valid, title: ''})[0]).toContain('title');
  });
});
