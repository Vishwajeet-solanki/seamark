import { describe, expect, it } from 'vitest';

import { codeloadZipUrl, fileNameFromUrl, parseGitHubRepo, rawUrlFor } from '@/shared/github';
import { resolveLink, slugKey, type LinkContext, type LinkDoc } from '@/shared/links';
import { extractMeta, stripInline } from '@/shared/md-meta';
import { bookSequence, naturalCompare, neighbours, prettifyName, sortBookOrder } from '@/shared/order';
import { commonTopFolder, normalizePath, safeFileName, safeRelativePath, uniqueName } from '@/shared/paths';

describe('extractMeta', () => {
  it('prefers frontmatter, then the first H1, then the file name', () => {
    expect(extractMeta('---\ntitle: From YAML\n---\n# Heading', 'x.md').title).toBe('From YAML');
    expect(extractMeta('Intro.\n\n# The Heading\n\n## Sub', 'x.md').title).toBe('The Heading');
    expect(extractMeta('Just text.', '03-caching-in-depth.md').title).toBe('Caching in depth');
  });

  it('collects headings outside code, counts diagrams and words', () => {
    const meta = extractMeta(
      ['# Title', '', 'Some **bold** words here.', '', '```md', '# not a heading', '```', '', '```mermaid', 'flowchart LR', '```', '', 'Sub', '---'].join('\n'),
      'a.md',
    );
    expect(meta.headings).toEqual([
      { level: 1, text: 'Title' },
      { level: 2, text: 'Sub' },
    ]);
    expect(meta.diagrams).toBe(1);
    expect(meta.description).toBe('Some bold words here.');
    expect(meta.text).toContain('# not a heading');
    expect(meta.words).toBeGreaterThanOrEqual(5);
  });

  it('skips lists, quotes and tables when choosing a description', () => {
    const meta = extractMeta('- item\n\n> quote\n\n| a |\n| - |\n\nThe real opening paragraph\ncontinues here.', 'a.md');
    expect(meta.description).toBe('The real opening paragraph continues here.');
  });

  it('strips inline markdown without eating snake_case', () => {
    expect(stripInline('Use `snake_case_name` and [a link](http://x) *now*')).toBe('Use snake_case_name and a link now');
    expect(stripInline('keep foo_bar_baz intact, _but_ not this')).toBe('keep foo_bar_baz intact, but not this');
  });
});

describe('book order', () => {
  const entries = [
    { name: '10-ten', isDirectory: true },
    { name: 'module.md', isDirectory: false },
    { name: '02-two.md', isDirectory: false },
    { name: 'zeta', isDirectory: true },
    { name: 'README.md', isDirectory: false },
    { name: '01-one', isDirectory: true },
    { name: 'appendix.md', isDirectory: false },
  ];

  it('puts the cover first, overviews next, chapters by number, folders last', () => {
    expect(sortBookOrder(entries).map((e) => e.name)).toEqual([
      'README.md',
      'appendix.md',
      'module.md',
      '01-one',
      '02-two.md',
      '10-ten',
      'zeta',
    ]);
  });

  it('compares naturally', () => {
    expect(['file10', 'File2', 'file1'].sort(naturalCompare)).toEqual(['file1', 'File2', 'file10']);
  });

  it('flattens a book depth-first and finds neighbours', () => {
    const seq = bookSequence([
      'C/02-b/02-y.md',
      'C/course.md',
      'C/01-a/module.md',
      'C/02-b/01-x.md',
      'C/01-a/01-intro.md',
      'C/02-b/module.md',
    ]);
    expect(seq).toEqual([
      'C/course.md',
      'C/01-a/module.md',
      'C/01-a/01-intro.md',
      'C/02-b/module.md',
      'C/02-b/01-x.md',
      'C/02-b/02-y.md',
    ]);
    expect(neighbours(seq, 'C/01-a/01-intro.md')).toEqual({ prev: 'C/01-a/module.md', next: 'C/02-b/module.md' });
  });

  it('prettifies chapter names', () => {
    expect(prettifyName('03-caches-logs-and-streams', true)).toBe('Caches logs and streams');
    expect(prettifyName('README.md', false)).toBe('README');
    expect(prettifyName('07', true)).toBe('07');
  });
});

describe('paths', () => {
  it('rejects zip entries that escape or hide', () => {
    expect(safeRelativePath('docs/a.md')).toBe('docs/a.md');
    expect(safeRelativePath('./docs//b.md')).toBe('docs/b.md');
    expect(safeRelativePath('../etc/passwd')).toBeNull();
    expect(safeRelativePath('docs/../../x.md')).toBeNull();
    expect(safeRelativePath('/abs.md')).toBeNull();
    expect(safeRelativePath('C:\\win.md')).toBeNull();
    expect(safeRelativePath('__MACOSX/docs/._a.md')).toBeNull();
    expect(safeRelativePath('docs/.git/config')).toBeNull();
  });

  it('normalises and refuses to climb above the root', () => {
    expect(normalizePath('a/./b/../c.md')).toBe('a/c.md');
    expect(normalizePath('a/../../b')).toBeNull();
  });

  it('finds a wrapper folder and picks unique names', () => {
    expect(commonTopFolder(['repo-main/a.md', 'repo-main/b/c.md'])).toBe('repo-main');
    expect(commonTopFolder(['a.md', 'b/c.md'])).toBeNull();
    const taken = new Set(['Notes.md', 'Notes 2.md']);
    expect(uniqueName('Notes.md', (n) => taken.has(n))).toBe('Notes 3.md');
    expect(safeFileName('  a/b:c*?.md ')).toBe('a b c .md');
  });
});

describe('links', () => {
  const docs: LinkDoc[] = [
    { path: 'Blog/content/courses/hld/course.md', slug: null },
    { path: 'Blog/content/courses/hld/03-caches/02-caching-in-depth.md', slug: null },
    { path: 'Blog/content/courses/basics/04-storage/03-caching.md', slug: null },
    { path: 'Blog/content/posts/rag-from-the-ground-up.md', slug: null },
    { path: 'Blog/docs/GUIDE.md', slug: null },
    { path: 'Blog/README.md', slug: 'home' },
  ];
  const ctx: LinkContext = { exists: (p) => docs.some((d) => d.path === p), docs: () => docs };
  const from = 'Blog/content/courses/hld/03-caches/01-intro.md';

  it('classifies anchors and external links', () => {
    expect(resolveLink('#setup', from, ctx)).toEqual({ kind: 'anchor', id: 'setup' });
    expect(resolveLink('https://x.dev/a', from, ctx)).toEqual({ kind: 'external', url: 'https://x.dev/a' });
    expect(resolveLink('mailto:a@b.c', from, ctx)).toEqual({ kind: 'external', url: 'mailto:a@b.c' });
    expect(resolveLink('//cdn.example/x', from, ctx)).toEqual({ kind: 'external', url: 'https://cdn.example/x' });
  });

  it('resolves relative and root-relative paths, keeping the anchor', () => {
    expect(resolveLink('./02-caching-in-depth.md#stampedes', from, ctx)).toEqual({
      kind: 'doc',
      path: 'Blog/content/courses/hld/03-caches/02-caching-in-depth.md',
      anchor: 'stampedes',
    });
    expect(resolveLink('/docs/GUIDE.md', from, ctx)).toMatchObject({ kind: 'doc', path: 'Blog/docs/GUIDE.md' });
    expect(resolveLink('../../../../README', from, ctx)).toMatchObject({ kind: 'doc', path: 'Blog/README.md' });
  });

  it('matches site-style links by slug, preferring the matching course', () => {
    expect(resolveLink('/courses/hld/caching-in-depth', from, ctx)).toMatchObject({
      path: 'Blog/content/courses/hld/03-caches/02-caching-in-depth.md',
    });
    expect(resolveLink('/courses/basics/caching', from, ctx)).toMatchObject({
      path: 'Blog/content/courses/basics/04-storage/03-caching.md',
    });
    expect(resolveLink('/posts/rag-from-the-ground-up', from, ctx)).toMatchObject({
      path: 'Blog/content/posts/rag-from-the-ground-up.md',
    });
    expect(resolveLink('/courses/hld', from, ctx)).toMatchObject({ path: 'Blog/content/courses/hld/course.md' });
    expect(resolveLink('/home', from, ctx)).toMatchObject({ path: 'Blog/README.md' });
  });

  it('reports what it cannot find', () => {
    expect(resolveLink('/nowhere/at-all', from, ctx)).toEqual({ kind: 'unresolved', href: '/nowhere/at-all' });
    expect(slugKey('03-Caching In Depth.md')).toBe('caching-in-depth');
  });
});

describe('github', () => {
  it('parses the many ways people paste a repository', () => {
    expect(parseGitHubRepo('expo/expo')).toEqual({ owner: 'expo', repo: 'expo', branch: null, subdir: null });
    expect(parseGitHubRepo('https://github.com/expo/expo.git')).toMatchObject({ owner: 'expo', repo: 'expo' });
    expect(parseGitHubRepo('github.com/a/b@dev')).toEqual({ owner: 'a', repo: 'b', branch: 'dev', subdir: null });
    expect(parseGitHubRepo('https://github.com/a/b/tree/main/docs/guides')).toEqual({
      owner: 'a',
      repo: 'b',
      branch: 'main',
      subdir: 'docs/guides',
    });
    expect(parseGitHubRepo('https://github.com/a/b/blob/main/docs/x.md')).toMatchObject({ branch: 'main', subdir: 'docs' });
    expect(parseGitHubRepo('git@github.com:a/b.git')).toMatchObject({ owner: 'a', repo: 'b' });
    expect(parseGitHubRepo('https://gitlab.com/a/b')).toBeNull();
    expect(parseGitHubRepo('not a repo')).toBeNull();
  });

  it('builds download and raw URLs', () => {
    expect(codeloadZipUrl({ owner: 'a', repo: 'b', branch: null, subdir: null }, 'feature/x')).toBe(
      'https://codeload.github.com/a/b/zip/refs/heads/feature/x',
    );
    expect(rawUrlFor('https://github.com/a/b/blob/main/docs/x.md')).toBe('https://raw.githubusercontent.com/a/b/main/docs/x.md');
    expect(rawUrlFor('https://gist.github.com/u/abc123')).toBe('https://gist.githubusercontent.com/u/abc123/raw');
    expect(rawUrlFor('https://gitlab.com/g/p/-/blob/main/README.md')).toBe('https://gitlab.com/g/p/-/raw/main/README.md');
    expect(fileNameFromUrl('https://raw.githubusercontent.com/a/b/main/docs/Guide.md')).toBe('Guide.md');
    expect(fileNameFromUrl('https://gist.githubusercontent.com/u/abc/raw')).toBe('Downloaded.md');
  });
});
