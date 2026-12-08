import { revealInDetails, type ScrollHost } from './scroll';

/**
 * Find in document, painted with the CSS Custom Highlight API: matches are
 * Ranges registered with `CSS.highlights`, so the DOM is never rewritten and
 * React's tree is never disturbed. Where the API is missing, matches are
 * still counted and scrolled to, just not painted.
 */

const ALL = 'smk-find';
const CURRENT = 'smk-find-current';
const MAX_MATCHES = 5000;

/** Elements whose text is not reading text. */
const SKIP = 'script, style, button, .katex-mathml, .code-head, .no-find';

/** Elements that end a run of text: a match never spans two of them. */
const BLOCK =
  'p, li, h1, h2, h3, h4, h5, h6, td, th, pre, figcaption, summary, dt, dd, caption, blockquote, aside, header, text, foreignObject, .doc-lede, .doc-meta';

interface Segment {
  node: Text;
  start: number;
}

export interface FindOutcome {
  count: number;
  index: number;
}

type HighlightRegistry = Map<string, unknown>;

function registry(): HighlightRegistry | null {
  const css = globalThis.CSS as unknown as { highlights?: HighlightRegistry } | undefined;
  return css?.highlights ?? null;
}

function makeHighlight(ranges: Range[]): unknown {
  const H = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  return H ? new H(...ranges) : null;
}

interface RefLike<T> {
  readonly current: T;
}

export class Finder {
  private ranges: Range[] = [];
  private index = -1;
  private query = '';

  /** Takes refs (read when searching, never at construction) so it can be created during render. */
  constructor(
    private readonly roots: RefLike<HTMLElement | null>[],
    private readonly hostRef: RefLike<ScrollHost | null>,
  ) {}

  private root(): HTMLElement | null {
    for (const ref of this.roots) if (ref.current) return ref.current;
    return null;
  }

  private host(): ScrollHost | null {
    return this.hostRef.current;
  }

  get current(): FindOutcome {
    return { count: this.ranges.length, index: this.index };
  }

  find(query: string): FindOutcome {
    this.query = query;
    const root = this.root();
    this.ranges = root && query.trim() ? collect(root, query.trim().toLowerCase()) : [];
    this.index = this.ranges.length ? 0 : -1;
    this.paint();
    this.reveal();
    return this.current;
  }

  step(direction: number): FindOutcome {
    const n = this.ranges.length;
    if (!n) return this.current;
    this.index = (((this.index + (direction >= 0 ? 1 : -1)) % n) + n) % n;
    this.paint();
    this.reveal();
    return this.current;
  }

  /** Re-runs the current query after the document changed (a diagram drew, a section unfolded). */
  refresh(): FindOutcome {
    if (!this.query) return this.current;
    const keep = this.index;
    const root = this.root();
    this.ranges = root ? collect(root, this.query.trim().toLowerCase()) : [];
    this.index = this.ranges.length ? Math.min(Math.max(keep, 0), this.ranges.length - 1) : -1;
    this.paint();
    return this.current;
  }

  clear() {
    this.query = '';
    this.ranges = [];
    this.index = -1;
    const reg = registry();
    reg?.delete(ALL);
    reg?.delete(CURRENT);
  }

  private paint() {
    const reg = registry();
    if (!reg) return;
    if (!this.ranges.length) {
      reg.delete(ALL);
      reg.delete(CURRENT);
      return;
    }
    const all = makeHighlight(this.ranges);
    const current = makeHighlight([this.ranges[this.index]!]);
    if (all) reg.set(ALL, all);
    if (current) reg.set(CURRENT, current);
  }

  private reveal() {
    const range = this.ranges[this.index];
    const host = this.host();
    if (!range || !host) return;
    const startEl = range.startContainer.parentElement;
    revealInDetails(startEl);

    // Bring the match into view inside sideways-scrolling tables, code and diagrams…
    for (let el = startEl; el && el !== this.root(); el = el.parentElement) {
      if (el.scrollWidth > el.clientWidth + 1) {
        const overflow = getComputedStyle(el).overflowX;
        if (overflow === 'auto' || overflow === 'scroll') {
          const r = range.getBoundingClientRect();
          const box = el.getBoundingClientRect();
          if (r.left < box.left || r.right > box.right) {
            el.scrollLeft += r.left - box.left - box.width / 2 + r.width / 2;
          }
        }
      }
    }
    // …then vertically, a little above the middle of the screen. Instantly: stepping
    // through matches should feel like turning pages, not like a slow pan.
    const r = range.getBoundingClientRect();
    const y = host.top() + (r.top - host.clientTop()) - host.viewport() * 0.38;
    host.to(y, false);
  }
}

function collect(root: HTMLElement, needle: string): Range[] {
  const groups = new Map<Element, Segment[]>();
  const order: Element[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || !node.nodeValue) return NodeFilter.FILTER_REJECT;
      return parent.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    },
  });

  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const block = node.parentElement!.closest(BLOCK) ?? root;
    let segments = groups.get(block);
    if (!segments) {
      segments = [];
      groups.set(block, segments);
      order.push(block);
    }
    segments.push({ node, start: 0 });
  }

  const ranges: Range[] = [];
  for (const block of order) {
    const segments = groups.get(block)!;
    let text = '';
    for (const s of segments) {
      s.start = text.length;
      text += s.node.nodeValue!;
    }
    const haystack = text.toLowerCase();
    for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + needle.length)) {
      const start = locate(segments, at);
      const end = locate(segments, at + needle.length);
      if (!start || !end) continue;
      const range = document.createRange();
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
      ranges.push(range);
      if (ranges.length >= MAX_MATCHES) return ranges;
    }
  }
  return ranges;
}

function locate(segments: Segment[], index: number): { node: Text; offset: number } | null {
  for (let i = segments.length - 1; i >= 0; i--) {
    const s = segments[i]!;
    if (index >= s.start) {
      return { node: s.node, offset: Math.min(index - s.start, s.node.nodeValue!.length) };
    }
  }
  return null;
}
