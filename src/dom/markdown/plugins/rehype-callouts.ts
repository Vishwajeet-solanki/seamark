import type { Element, ElementContent, Root, RootContent, Text } from 'hast';
import { toString } from 'hast-util-to-string';
import { visit } from 'unist-util-visit';

/**
 * Turns blockquotes that announce what they are into callouts:
 *
 *   > [!WARNING]                      GitHub alerts
 *   > Back up first.
 *
 *   > [!question]- Why **two** keys?  Obsidian callouts: any type, a title of
 *   > One to read, one to write.      their own, folded (-) or unfolded (+)
 *
 *   > **Pause and think:** …          a bold label opening the quote
 *   >
 *   > **Answer:** …                   …optionally folded behind "Show answer"
 *
 * Any other blockquote is left as it was (answers inside it can still fold).
 * Runs after sanitising: the markup it adds is Seamark's own.
 */

export type CalloutKind =
  | 'note'
  | 'tip'
  | 'important'
  | 'warning'
  | 'caution'
  | 'question'
  | 'summary'
  | 'example'
  | 'labelled';

export interface CalloutOptions {
  foldAnswers: boolean;
}

const ALERT = /^\s*\[!([a-z][\w -]{0,40})\]([+-]?)[ \t]*/i;

/** GitHub's five types and Obsidian's, by how they are coloured. Any other type is a note with that name. */
const ALERT_KINDS: Record<string, CalloutKind> = {
  note: 'note',
  info: 'note',
  todo: 'note',
  tip: 'tip',
  hint: 'tip',
  success: 'tip',
  check: 'tip',
  done: 'tip',
  important: 'important',
  warning: 'warning',
  attention: 'warning',
  caution: 'caution',
  danger: 'caution',
  error: 'caution',
  bug: 'caution',
  failure: 'caution',
  fail: 'caution',
  missing: 'caution',
  question: 'question',
  help: 'question',
  faq: 'question',
  abstract: 'summary',
  summary: 'summary',
  tldr: 'summary',
  quote: 'summary',
  cite: 'summary',
  example: 'example',
};

const ALERT_TITLES: Record<string, string> = { faq: 'FAQ', tldr: 'TL;DR', todo: 'To do' };

function alertTitle(type: string): string {
  const words = type.replace(/[-_]+/g, ' ').trim();
  return ALERT_TITLES[type] ?? `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

const FOLDS: Record<string, string> = {
  answer: 'Show answer',
  answers: 'Show answers',
  solution: 'Show solution',
  hint: 'Show hint',
  spoiler: 'Show spoiler',
};

const KINDS: [RegExp, CalloutKind][] = [
  [/^(note|info|information|fyi|aside|n\.b\.)$/, 'note'],
  [/^(tips?|hint|pro tip|good to know)$/, 'tip'],
  [/^(important|key (idea|point|insight)s?|remember|takeaways?|key takeaways?)$/, 'important'],
  [/^(warning|watch out|careful|heads up|gotcha|pitfall|trap)$/, 'warning'],
  [/^(caution|danger|do not|don't)$/, 'caution'],
  [/^(pause and think|think|question|quiz|exercise|try it|check yourself|your turn|challenge)$/, 'question'],
  [/^(at a glance|summary|tl;?dr|in short|recap|overview|in brief)$/, 'summary'],
  [/^(example|for example|the prompt|prompt|scenario|case|the running example)$/, 'example'],
];

export function calloutKind(label: string): CalloutKind {
  const key = label.trim().toLowerCase();
  for (const [re, kind] of KINDS) if (re.test(key)) return kind;
  return 'labelled';
}

export function rehypeCallouts(options: CalloutOptions = { foldAnswers: true }) {
  return (tree: Root) => {
    // Collect first, transform deepest-first, so nested quotes are done
    // before the quote that contains them.
    const found: { node: Element; parent: Element | Root }[] = [];
    visit(tree, 'element', (node: Element, _index, parent) => {
      if (node.tagName === 'blockquote' && parent) found.push({ node, parent: parent as Element | Root });
    });
    for (let i = found.length - 1; i >= 0; i--) {
      const { node, parent } = found[i]!;
      const at = parent.children.indexOf(node as RootContent & ElementContent);
      if (at < 0) continue;
      const next = transform(node, options);
      if (next) (parent.children as ElementContent[])[at] = next;
    }
  };
}

function transform(quote: Element, options: CalloutOptions): Element | null {
  const first = firstElement(quote.children);
  if (first?.tagName === 'p') {
    const alert = takeAlertMarker(first);
    if (alert) {
      const body = withoutEmptyParagraphs(quote.children);
      const own = alert.title.length > 0;
      return callout(
        ALERT_KINDS[alert.type] ?? 'note',
        own ? alert.title : [text(alertTitle(alert.type))],
        options.foldAnswers ? fold(body) : body,
        { own, folding: alert.folding },
      );
    }
    const lead = leadLabel(first);
    if (lead && !FOLDS[lead.key]) {
      removeLead(first);
      const children = withoutEmptyParagraphs(quote.children);
      return callout(calloutKind(lead.label), [text(lead.label)], options.foldAnswers ? fold(children) : children);
    }
  }
  if (options.foldAnswers) quote.children = fold(quote.children);
  return null;
}

function callout(
  kind: CalloutKind,
  title: ElementContent[],
  children: ElementContent[],
  { own = false, folding = '' }: { own?: boolean; folding?: string } = {},
): Element {
  // Nothing under the title: nothing to fold.
  const folds = folding !== '' && children.some((c) => c.type === 'element');
  return {
    type: 'element',
    tagName: folds ? 'details' : 'aside',
    properties: {
      className: ['callout', `callout-${kind}`],
      dataKind: kind,
      ...(folds && folding === '+' ? { open: true } : {}),
    },
    children: [
      {
        type: 'element',
        tagName: folds ? 'summary' : 'p',
        // A title the author wrote is a sentence, not a label: it isn't set in capitals.
        properties: { className: own ? ['callout-title', 'callout-own-title'] : ['callout-title'] },
        children: title,
      },
      ...children,
    ],
  };
}

/** Moves the first "Answer:"-style paragraph, and everything after it, into a closed <details>. */
function fold(children: ElementContent[]): ElementContent[] {
  const at = children.findIndex((c) => c.type === 'element' && c.tagName === 'p' && !!foldLabel(c));
  if (at < 0) return children;
  const para = children[at] as Element;
  const summary = foldLabel(para)!;
  removeLead(para);
  const rest = withoutEmptyParagraphs(children.slice(at));
  const details: Element = {
    type: 'element',
    tagName: 'details',
    properties: { className: ['callout-answer'] },
    children: [{ type: 'element', tagName: 'summary', properties: {}, children: [text(summary)] }, ...rest],
  };
  return [...children.slice(0, at), details];
}

function foldLabel(p: Element): string | null {
  const lead = leadLabel(p);
  return lead ? (FOLDS[lead.key] ?? null) : null;
}

interface Lead {
  label: string;
  key: string;
}

/**
 * A paragraph's bold opening label: `**Label:** …`, `**Label**: …`, or a
 * paragraph that is nothing but `**Label**`. A bold sentence that merely
 * opens a paragraph ("**This is a repair.** …") is not a label.
 */
export function leadLabel(p: Element): Lead | null {
  const kids = p.children.filter((c) => !(c.type === 'text' && !c.value.trim()));
  const strong = kids[0];
  if (!strong || strong.type !== 'element' || (strong.tagName !== 'strong' && strong.tagName !== 'b')) return null;
  const raw = toString(strong).trim();
  if (!raw || raw.length > 60) return null;
  const after = kids[1];
  const colonInside = raw.endsWith(':');
  const colonAfter = after?.type === 'text' && /^\s*:/.test(after.value);
  const alone = kids.length === 1;
  if (!colonInside && !colonAfter && !(alone && !/[.!?]$/.test(raw))) return null;
  const label = raw.replace(/:$/, '').trim();
  if (!label) return null;
  return { label, key: label.toLowerCase() };
}

function removeLead(p: Element) {
  const i = p.children.findIndex((c) => !(c.type === 'text' && !c.value.trim()));
  if (i < 0) return;
  p.children.splice(0, i + 1);
  const next = p.children[0];
  if (next?.type === 'text') {
    next.value = next.value.replace(/^\s*:?\s*/, '');
    if (!next.value) p.children.shift();
  }
  // A line break right after the label ("**Answer:**  \n…") would leave an empty first line.
  if (p.children[0]?.type === 'element' && (p.children[0] as Element).tagName === 'br') p.children.shift();
}

interface Alert {
  type: string;
  /** "-" folded, "+" foldable but open, "" neither. */
  folding: string;
  /** The rest of the marker's line, when the author gave the callout a title. */
  title: ElementContent[];
}

/** Takes `[!type]- Title` off the front of a quote's first paragraph. */
function takeAlertMarker(p: Element): Alert | null {
  const head = p.children[0];
  if (head?.type !== 'text') return null;
  const match = ALERT.exec(head.value);
  if (!match) return null;
  head.value = head.value.slice(match[0].length);

  const title: ElementContent[] = [];
  while (p.children.length) {
    const child = p.children.shift()!;
    if (child.type === 'element' && child.tagName === 'br') break;
    if (child.type !== 'text') {
      title.push(child);
      continue;
    }
    const newline = child.value.indexOf('\n');
    const line = newline < 0 ? child.value : child.value.slice(0, newline).trimEnd();
    if (line) title.push(text(line));
    if (newline < 0) continue;
    const after = child.value.slice(newline + 1);
    if (after) p.children.unshift(text(after));
    break;
  }
  const next = p.children[0];
  if (next?.type === 'text') next.value = next.value.replace(/^\s+/, '');
  return { type: match[1]!.trim().toLowerCase(), folding: match[2]!, title };
}

function withoutEmptyParagraphs(children: ElementContent[]): ElementContent[] {
  return children.filter(
    (c) => !(c.type === 'element' && c.tagName === 'p' && c.children.every((k) => k.type === 'text' && !k.value.trim())),
  );
}

function firstElement(children: ElementContent[]): Element | undefined {
  return children.find((c): c is Element => c.type === 'element');
}

function text(value: string): Text {
  return { type: 'text', value };
}
