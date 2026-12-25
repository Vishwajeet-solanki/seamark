import {
  HIGHLIGHT_COLORS,
  locateQuote,
  quoteAt,
  type HighlightMark,
  type TextQuote,
} from '@/shared/annotations';

/**
 * Highlights and notes in the page, painted like find matches with the CSS
 * Custom Highlight API (Ranges registered with `CSS.highlights`), so the
 * document's DOM is never rewritten.
 *
 * Positions are offsets in the page's *reading text*: every text node of the
 * document in order, leaving out controls (copy buttons), diagrams (drawn
 * late, and not reading text), notes embedded from other documents, and
 * Seamark's own additions. The same walk turns a selection into a quote and a quote back into a Range.
 */

/** Elements whose text is not reading text. */
const SKIP =
  'script, style, button, .katex-mathml, .code-head, .diagram, .doc-nav, .doc-links, .smk-selbar, .table-expand, .embed, .no-find';

interface RefLike<T> {
  readonly current: T;
}

export class TextIndex {
  private readonly at = new Map<Text, number>();

  private constructor(
    readonly text: string,
    private readonly nodes: Text[],
    private readonly starts: number[],
  ) {
    nodes.forEach((node, i) => this.at.set(node, i));
  }

  static build(root: HTMLElement): TextIndex {
    const nodes: Text[] = [];
    const starts: number[] = [];
    let text = '';
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent || !node.nodeValue) return NodeFilter.FILTER_REJECT;
        return parent.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      },
    });
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      nodes.push(node);
      starts.push(text.length);
      text += node.nodeValue!;
    }
    return new TextIndex(text, nodes, starts);
  }

  /**
   * The reading-text offset of a DOM position (an end of a selection). A
   * position between elements, or inside skipped text, snaps to the nearest
   * reading text: forwards for a start, backwards for an end.
   */
  offsetOf(container: Node, offset: number, side: 'start' | 'end'): number | null {
    if (container.nodeType === Node.TEXT_NODE) {
      const i = this.at.get(container as Text);
      if (i !== undefined) return this.starts[i]! + Math.min(offset, (container as Text).length);
    }
    const boundary = document.createRange();
    try {
      boundary.setStart(container, container.nodeType === Node.TEXT_NODE ? Math.min(offset, (container as Text).length) : offset);
    } catch {
      return null;
    }
    // The first indexed node at or after the boundary.
    let lo = 0;
    let hi = this.nodes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      let after: boolean;
      try {
        after = boundary.comparePoint(this.nodes[mid]!, 0) >= 0;
      } catch {
        return null;
      }
      if (after) hi = mid;
      else lo = mid + 1;
    }
    if (side === 'start') return lo < this.nodes.length ? this.starts[lo]! : null;
    const before = lo - 1;
    return before >= 0 ? this.starts[before]! + this.nodes[before]!.length : null;
  }

  /** The DOM Range of reading text `[start, end)`. */
  rangeFor(start: number, end: number): Range | null {
    const from = this.locate(start, false);
    const to = this.locate(end, true);
    if (!from || !to) return null;
    const range = document.createRange();
    try {
      range.setStart(from.node, from.offset);
      range.setEnd(to.node, to.offset);
    } catch {
      return null;
    }
    return range;
  }

  private locate(position: number, isEnd: boolean): { node: Text; offset: number } | null {
    if (!this.nodes.length) return null;
    // The last node starting at or before `position` (for an end exactly at a boundary, the earlier node).
    let lo = 0;
    let hi = this.nodes.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      const s = this.starts[mid]!;
      if (s < position || (!isEnd && s === position)) lo = mid;
      else hi = mid - 1;
    }
    const node = this.nodes[lo]!;
    return { node, offset: Math.max(0, Math.min(position - this.starts[lo]!, node.length)) };
  }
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

/** The DOM position under a point, for tapping on a highlight. */
function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const pos = doc.caretPositionFromPoint?.(x, y);
  if (pos) return { node: pos.offsetNode, offset: pos.offset };
  const range = doc.caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
}

interface Placed {
  mark: HighlightMark;
  range: Range;
}

export class Annotator {
  private marks: HighlightMark[] = [];
  private placed: Placed[] = [];
  private flashTimer: ReturnType<typeof setTimeout> | undefined;

  /** Takes a ref (read when needed) so it can be created during render. */
  constructor(private readonly rootRef: RefLike<HTMLElement | null>) {}

  get count(): number {
    return this.marks.length;
  }

  /** Shows these highlights (replacing any before). Returns the ids whose words weren't found. */
  set(marks: HighlightMark[]): string[] {
    this.marks = marks;
    return this.refresh();
  }

  /** Re-anchors every highlight (the page changed under the old Ranges) and repaints. */
  refresh(): string[] {
    const root = this.rootRef.current;
    this.placed = [];
    const missing: string[] = [];
    if (root && this.marks.length) {
      const index = TextIndex.build(root);
      for (const mark of this.marks) {
        const at = locateQuote(index.text, mark);
        const range = at ? index.rangeFor(at.start, at.end) : null;
        if (range) this.placed.push({ mark, range });
        else missing.push(mark.id);
      }
    }
    this.paint();
    return missing;
  }

  private paint() {
    const reg = registry();
    if (!reg) return;
    for (const color of HIGHLIGHT_COLORS) {
      const ranges = this.placed.filter((p) => p.mark.color === color).map((p) => p.range);
      const highlight = ranges.length ? makeHighlight(ranges) : null;
      if (highlight) reg.set(`smk-hl-${color}`, highlight);
      else reg.delete(`smk-hl-${color}`);
    }
    const noted = this.placed.filter((p) => p.mark.hasNote).map((p) => p.range);
    const notes = noted.length ? makeHighlight(noted) : null;
    if (notes) reg.set('smk-hl-note', notes);
    else reg.delete('smk-hl-note');
  }

  clear() {
    this.marks = [];
    this.placed = [];
    this.paint();
  }

  /** The quote for what is selected in the document, or null when the selection isn't reading text. */
  quoteFromSelection(selection: Selection | null): TextQuote | null {
    const root = this.rootRef.current;
    if (!root || !selection || selection.isCollapsed || !selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return null;
    const index = TextIndex.build(root);
    const start = index.offsetOf(range.startContainer, range.startOffset, 'start');
    const end = index.offsetOf(range.endContainer, range.endOffset, 'end');
    if (start === null || end === null || end <= start) return null;
    return quoteAt(index.text, start, end);
  }

  /** Highlights the selection touches (so it can offer to remove them). */
  overlapping(selection: Selection | null): string[] {
    if (!selection || selection.isCollapsed || !selection.rangeCount) return [];
    const range = selection.getRangeAt(0);
    const ids: string[] = [];
    for (const { mark, range: r } of this.placed) {
      try {
        // Apart only when the highlight starts after the selection ends, or ends before it starts.
        const startsAfter = range.comparePoint(r.startContainer, r.startOffset) === 1;
        const endsBefore = range.comparePoint(r.endContainer, r.endOffset) === -1;
        if (!startsAfter && !endsBefore) ids.push(mark.id);
      } catch {
        // a Range from a replaced part of the page
      }
    }
    return ids;
  }

  /** The highlight under a tap, if any. */
  hitTest(x: number, y: number): string | null {
    const pos = caretAt(x, y);
    if (!pos) return null;
    for (let i = this.placed.length - 1; i >= 0; i--) {
      const { mark, range } = this.placed[i]!;
      try {
        if (range.isPointInRange(pos.node, pos.offset)) return mark.id;
      } catch {
        // different documents (a stale Range)
      }
    }
    return null;
  }

  rangeOf(id: string): Range | null {
    return this.placed.find((p) => p.mark.id === id)?.range ?? null;
  }

  /** Briefly emphasises a highlight (after jumping to it from the notes list). */
  flash(id: string) {
    const reg = registry();
    const range = this.rangeOf(id);
    if (!reg || !range) return;
    const highlight = makeHighlight([range]);
    if (!highlight) return;
    reg.set('smk-hl-flash', highlight);
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => reg.delete('smk-hl-flash'), 1600);
  }
}
