// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

import { TextIndex } from '@/dom/markdown/annotate';
import { locateQuote, notesAsMarkdown, quoteAt, type Highlight } from '@/shared/annotations';

const TEXT = 'Caching keeps hot data close. A cache miss goes to the database. Caching is hard.';

describe('quotes: how a highlight remembers where it is', () => {
  it('keeps the words, some context either side, and the offset — trimming stray spaces', () => {
    const start = TEXT.indexOf(' A cache miss');
    const quote = quoteAt(TEXT, start, start + ' A cache miss '.length)!;
    expect(quote.exact).toBe('A cache miss');
    expect(quote.start).toBe(start + 1);
    expect(quote.prefix.endsWith('close. ')).toBe(true);
    expect(quote.suffix.startsWith(' goes to')).toBe(true);
    expect(quoteAt(TEXT, 5, 5)).toBeNull();
    expect(quoteAt('a    b', 1, 5)).toBeNull();
  });

  it('finds the highlight again after text is added before it', () => {
    const quote = quoteAt(TEXT, TEXT.indexOf('database'), TEXT.indexOf('database') + 'database'.length)!;
    const edited = `A new opening paragraph.\n\n${TEXT}`;
    const at = locateQuote(edited, quote)!;
    expect(edited.slice(at.start, at.end)).toBe('database');
    expect(at.start).toBe(edited.indexOf('database'));
  });

  it('tells repeated words apart by their surroundings, not just by position', () => {
    // "Caching" appears twice; the second one was highlighted.
    const second = TEXT.lastIndexOf('Caching');
    const quote = quoteAt(TEXT, second, second + 'Caching'.length)!;
    // Text inserted between them moves the second "Caching" far from its old offset.
    const edited = TEXT.replace('A cache miss', 'A cache miss — a long aside about eviction and TTLs and warm-up —');
    const at = locateQuote(edited, quote)!;
    expect(at.start).toBe(edited.lastIndexOf('Caching'));
  });

  it('reports a highlight whose words were deleted as not found', () => {
    const quote = quoteAt(TEXT, TEXT.indexOf('hot data'), TEXT.indexOf('hot data') + 8)!;
    expect(locateQuote(TEXT.replace('hot data', 'warm data'), quote)).toBeNull();
  });

  it('writes notes out as Markdown, in reading order', () => {
    const h = (id: string, start: number, exact: string, note = ''): Highlight => ({
      id,
      path: 'A/doc.md',
      exact,
      prefix: '',
      suffix: '',
      start,
      color: 'yellow',
      note,
      createdAt: 1,
      updatedAt: 1,
    });
    const md = notesAsMarkdown('Caching', [h('2', 50, 'second'), h('1', 10, 'first\nline', 'Why it matters.')]);
    expect(md).toBe('# Notes: Caching\n\n> first line\n\nWhy it matters.\n\n> second\n');
  });
});

describe('the page’s reading text (renderer)', () => {
  const page = () => {
    document.body.innerHTML = `
      <article id="a">
        <h2>Cache aside</h2>
        <p>Read the <strong>cache</strong> first.</p>
        <figure class="code"><figcaption class="code-head"><button>Copy</button></figcaption><pre><code>get(key)</code></pre></figure>
        <figure class="diagram"><svg><text>A → B</text></svg></figure>
        <p>Then the database.</p>
      </article>`;
    return document.getElementById('a')!;
  };

  it('reads text in order, leaving out buttons and diagrams', () => {
    const index = TextIndex.build(page());
    const text = index.text.replace(/\s+/g, ' ').trim();
    expect(text).toBe('Cache aside Read the cache first. get(key) Then the database.');
  });

  it('turns offsets into DOM ranges and DOM positions back into offsets', () => {
    const root = page();
    const index = TextIndex.build(root);
    const start = index.text.indexOf('cache first');
    const range = index.rangeFor(start, start + 'cache first'.length)!;
    expect(range.toString()).toBe('cache first');
    expect(index.offsetOf(range.startContainer, range.startOffset, 'start')).toBe(start);
    expect(index.offsetOf(range.endContainer, range.endOffset, 'end')).toBe(start + 'cache first'.length);
    // A position between elements snaps to the reading text after (start) or before (end) it.
    const article = root;
    expect(index.offsetOf(article, 0, 'start')).toBe(0);
    expect(index.offsetOf(article, article.childNodes.length, 'end')).toBe(index.text.length);
  });
});
