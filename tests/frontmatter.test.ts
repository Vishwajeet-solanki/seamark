import { describe, expect, it } from 'vitest';

import { hasLeadingH1, splitFrontmatter } from '@/shared/frontmatter';

describe('splitFrontmatter', () => {
  it('parses YAML frontmatter and strips it from the body', () => {
    const { frontmatter, body } = splitFrontmatter(
      ['---', 'title: Caching in depth', 'description: Five questions.', 'tags: system-design, hld, caching', '---', 'Body text.'].join('\n'),
    );
    expect(frontmatter?.title).toBe('Caching in depth');
    expect(frontmatter?.description).toBe('Five questions.');
    expect(frontmatter?.tags).toEqual(['system-design', 'hld', 'caching']);
    expect(body).toBe('Body text.');
  });

  it('accepts tag lists, dates and a BOM', () => {
    const { frontmatter } = splitFrontmatter('﻿---\ntitle: T\ntags: [a, b]\ndate: 2026-11-29\n---\n');
    expect(frontmatter?.tags).toEqual(['a', 'b']);
    expect(frontmatter?.date).toBe('2026-11-29');
  });

  it('leaves documents without frontmatter alone', () => {
    const src = '# Title\n\n---\n\nA rule above is not frontmatter.';
    expect(splitFrontmatter(src)).toEqual({ frontmatter: null, body: src });
  });

  it('keeps the body when the block is never closed', () => {
    const src = '---\ntitle: open\nno closing fence';
    expect(splitFrontmatter(src).frontmatter).toBeNull();
  });

  it('strips TOML frontmatter without parsing it', () => {
    const { frontmatter, body } = splitFrontmatter('+++\ntitle = "x"\n+++\nHello');
    expect(frontmatter).toEqual({ tags: [], raw: {} });
    expect(body).toBe('Hello');
  });

  it('drops an invalid YAML block instead of rendering it', () => {
    const { frontmatter, body } = splitFrontmatter('---\n: : bad: [\n---\nText');
    expect(frontmatter?.title).toBeUndefined();
    expect(body).toBe('Text');
  });
});

describe('hasLeadingH1', () => {
  it('sees ATX and setext H1s after blank lines and comments', () => {
    expect(hasLeadingH1('\n\n# Title')).toBe(true);
    expect(hasLeadingH1('<!-- note -->\n# Title')).toBe(true);
    expect(hasLeadingH1('Title\n=====\n')).toBe(true);
  });

  it('is false when the document opens with anything else', () => {
    expect(hasLeadingH1('A paragraph first.\n\n# Later')).toBe(false);
    expect(hasLeadingH1('## Section')).toBe(false);
    expect(hasLeadingH1('')).toBe(false);
  });
});
