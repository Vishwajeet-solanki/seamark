import { describe, expect, it } from 'vitest';

import { renderDoc } from './render-helpers';

describe('callouts', () => {
  it('turns GitHub alerts into callouts', () => {
    const html = renderDoc('> [!WARNING]\n> Back up first.');
    expect(html).toContain('class="callout callout-warning"');
    expect(html).toContain('<p class="callout-title">Warning</p>');
    expect(html).toContain('Back up first.');
    expect(html).not.toContain('[!WARNING]');
  });

  it('turns a bold-label quote into a titled callout and folds its answer', () => {
    const html = renderDoc(
      [
        '> **Pause and think:** What happens when a hot key expires?',
        '>',
        '> **Answer:** One request rebuilds it; the rest wait.',
      ].join('\n'),
    );
    expect(html).toContain('callout-question');
    expect(html).toContain('<p class="callout-title">Pause and think</p>');
    expect(html).toContain('<p>What happens when a hot key expires?</p>');
    expect(html).toMatch(
      /<details class="callout-answer"><summary>Show answer<\/summary><p>One request rebuilds it; the rest wait.<\/p>\s*<\/details>/,
    );
  });

  it('leaves answers open when folding is off', () => {
    const html = renderDoc('> **Pause and think:** Q?\n>\n> **Answer:** A.', { foldAnswers: false });
    expect(html).not.toContain('<details');
    expect(html).toContain('<strong>Answer:</strong> A.');
  });

  it('labels a quote that is only a bold heading', () => {
    const html = renderDoc('> **At a glance**\n>\n> - one\n> - two');
    expect(html).toContain('callout-summary');
    expect(html).toContain('<p class="callout-title">At a glance</p>');
  });

  it('does not treat a bold opening sentence as a label', () => {
    const html = renderDoc('> **This is a repair.** The old code lost writes.');
    expect(html).toContain('<blockquote>');
    expect(html).not.toContain('callout');
  });
});

describe('code and diagrams', () => {
  it('renders fence titles as captions and keeps the language', () => {
    const html = renderDoc('```ts title="cache.ts"\nconst a = 1;\n```');
    expect(html).toContain('<span class="code-title">cache.ts</span>');
    expect(html).toContain('<span class="code-lang">ts</span>');
    expect(html).toContain('const a = 1;');
  });

  it('turns mermaid fences into diagram figures with their caption', () => {
    const html = renderDoc('```mermaid title="The race"\nsequenceDiagram\n  A->>B: hi\n```');
    expect(html).toContain('class="diagram"');
    expect(html).toContain('<span class="diagram-title">The race</span>');
    expect(html).not.toContain('code-lang');
  });

  it('renders $$ maths but leaves dollar amounts alone', () => {
    const html = renderDoc('It costs $5 and $10.\n\n$$\nE = mc^2\n$$');
    expect(html).toContain('It costs $5 and $10.');
    expect(html).toContain('class="katex-display"');
  });

  it('renders ```math fences with KaTeX', () => {
    expect(renderDoc('```math\na^2 + b^2 = c^2\n```')).toContain('class="katex');
  });
});

describe('safety', () => {
  it('strips scripts, event handlers and iframes from raw HTML', () => {
    const html = renderDoc('<script>alert(1)</script>\n\n<img src="x.png" onerror="alert(1)">\n\n<iframe src="https://evil"></iframe>\n\n<a href="javascript:alert(1)">x</a>');
    expect(html).not.toMatch(/<script|onerror|<iframe|javascript:/i);
  });

  it('keeps details, kbd and line breaks', () => {
    const html = renderDoc('<details><summary>More</summary>\n\nHidden **text**.\n\n</details>\n\nPress <kbd>Ctrl</kbd>.<br/>Next line.');
    expect(html).toContain('<details><summary>More</summary>');
    expect(html).toContain('<kbd>Ctrl</kbd>');
    expect(html).toContain('<br/>');
  });
});

describe('document structure', () => {
  it('uses the frontmatter title when the body has no H1', () => {
    const html = renderDoc('---\ntitle: Caching in depth\ndescription: Five questions.\ntags: a, b\n---\nBody.');
    expect(html).toContain('<h1 class="doc-title">Caching in depth</h1>');
    expect(html).toContain('<p class="doc-lede">Five questions.</p>');
    expect(html).toContain('<span class="doc-tag">a</span>');
  });

  it('does not duplicate the title when the body has its own H1', () => {
    const html = renderDoc('---\ntitle: Same\n---\n# Same\n\nBody.');
    expect(html).not.toContain('doc-title');
  });

  it('gives headings unique slug ids', () => {
    const html = renderDoc('## Setup\n\n## Setup\n\n### A & B');
    expect(html).toContain('<h2 id="setup">');
    expect(html).toContain('<h2 id="setup-1">');
    expect(html).toContain('<h3 id="a--b">');
  });

  it('wraps tables for sideways scrolling and keeps task lists', () => {
    const html = renderDoc('| a | b |\n| - | - |\n| 1 | 2 |\n\n- [x] done\n- [ ] todo');
    expect(html).toContain('<div class="table-wrap"><table>');
    expect(html).toContain('type="checkbox"');
  });

  it('links footnotes to their (prefixed) targets', () => {
    const html = renderDoc('Text.[^1]\n\n[^1]: The note.');
    expect(html).toMatch(/href="#fn-1"/);
    expect(html).toMatch(/id="user-content-fn-1"/);
  });

  it('shows a placeholder for local images that were not resolved', () => {
    const html = renderDoc('![Diagram](./img/arch.png)');
    expect(html).toContain('class="image-missing"');
    expect(renderDoc('![Badge](https://img.shields.io/badge/a-b-c)')).toContain('src="https://img.shields.io/badge/a-b-c"');
  });
});
