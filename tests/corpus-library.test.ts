import { describe, expect, it } from 'vitest';

import { splitFrontmatter } from '@/shared/frontmatter';
import { resolveLink, type LinkContext, type LinkDoc } from '@/shared/links';
import { extractMeta } from '@/shared/md-meta';
import { bookSequence } from '@/shared/order';
import { basename } from '@/shared/paths';

import { corpusFiles, hasCorpus, readCorpus, relativeToCorpus } from './corpus';

/** The corpus as it would sit in the library after importing its folder. */
const BOOK = 'blog_website';

describe.skipIf(!hasCorpus)('library logic on real documents', () => {
  const files = corpusFiles();
  const docs = files.map((file) => {
    const source = readCorpus(file);
    const path = `${BOOK}/${relativeToCorpus(file)}`;
    return { path, source, slug: splitFrontmatter(source).frontmatter?.slug ?? null };
  });

  it('gives every document a title and nearly every one a description', () => {
    const untitled: string[] = [];
    let described = 0;
    for (const doc of docs) {
      const meta = extractMeta(doc.source, basename(doc.path));
      if (!meta.title.trim()) untitled.push(doc.path);
      if (meta.description) described++;
      expect(meta.minutes).toBeGreaterThanOrEqual(1);
    }
    console.info(`[meta] ${docs.length} docs, ${described} with a description`);
    expect(untitled).toEqual([]);
    expect(described / docs.length).toBeGreaterThan(0.95);
  });

  it('reads a course front to back', () => {
    const course = docs.map((d) => d.path).filter((p) => p.startsWith(`${BOOK}/content/courses/high-level-design/`));
    const seq = bookSequence(course);
    expect(seq[0]).toBe(`${BOOK}/content/courses/high-level-design/course.md`);
    expect(seq[1]).toMatch(/high-level-design\/01-[^/]+\/module\.md$/);
    expect(seq[2]).toMatch(/high-level-design\/01-[^/]+\/01-[^/]+\.md$/);
  });

  it('resolves the links the documents make to each other', () => {
    const linkDocs: LinkDoc[] = docs.map((d) => ({ path: d.path, slug: d.slug }));
    const paths = new Set(linkDocs.map((d) => d.path));
    const ctx: LinkContext = { exists: (p) => paths.has(p), docs: () => linkDocs };

    let internal = 0;
    const unresolved: string[] = [];
    for (const doc of docs) {
      const body = doc.source.replace(/```[\s\S]*?```/g, '');
      for (const match of body.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
        const href = match[1]!;
        const target = resolveLink(href, doc.path, ctx);
        if (target.kind === 'external' || target.kind === 'anchor') continue;
        internal++;
        if (target.kind === 'unresolved') unresolved.push(`${doc.path} → ${href}`);
      }
    }
    const rate = internal ? 1 - unresolved.length / internal : 1;
    console.info(`[links] ${internal} internal links, ${unresolved.length} unresolved (${(rate * 100).toFixed(1)}% resolved)`);
    if (unresolved.length) console.info(unresolved.slice(0, 15).join('\n'));
    expect(rate).toBeGreaterThan(0.97);
  });
});
