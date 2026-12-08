import { describe, expect, it } from 'vitest';

import { GUIDE_MARKDOWN } from '@/content/guide';
import { extractMeta } from '@/shared/md-meta';

import { renderDoc } from './render-helpers';

describe('built-in guide', () => {
  it('renders every feature it describes', () => {
    const html = renderDoc(GUIDE_MARKDOWN);
    expect(html).toContain('<h1 class="doc-title">Welcome to Seamark</h1>');
    expect(html).toContain('class="diagram"');
    expect(html).toContain('<span class="code-title">greet.ts</span>');
    expect(html).toContain('return `Hello, ${name}!`;');
    expect(html).toContain('class="katex-display"');
    expect(html).toContain('callout-question');
    expect(html).toContain('callout-note');
    expect(html).toContain('callout-tip');
    expect(html).toContain('<details class="callout-answer">');
    expect(html).toContain('class="table-wrap"');
    expect(html).toMatch(/id="user-content-fn-1"/);
  });

  it('has a title and description for the library', () => {
    const meta = extractMeta(GUIDE_MARKDOWN, 'guide.md');
    expect(meta.title).toBe('Welcome to Seamark');
    expect(meta.diagrams).toBe(1);
  });
});
