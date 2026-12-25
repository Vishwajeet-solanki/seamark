import { countCjk, withoutCjk } from './cjk';
import { splitFrontmatter } from './frontmatter';
import { prettifyName } from './order';
import { inlineTags, uniqueTags } from './tags';

/**
 * What the library knows about a document without rendering it: title,
 * description, headings, length, and plain text for full-text search.
 *
 * Deliberately a line scanner, not a Markdown parser: it runs in Hermes over
 * whole libraries, so it must be fast and dependency-free.
 */

export interface HeadingMeta {
  level: number;
  text: string;
}

export interface DocMeta {
  title: string;
  description: string;
  tags: string[];
  slug: string | null;
  date: string | null;
  headings: HeadingMeta[];
  words: number;
  minutes: number;
  diagrams: number;
  /** Plain text for full-text search: prose, then code. */
  text: string;
}

const FENCE_OPEN = /^\s{0,3}(`{3,}|~{3,})\s*([^\s`]*)/;
const ATX = /^\s{0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/;
const SETEXT = /^\s{0,3}(=+|-+)\s*$/;
const LIST = /^\s*(?:[-*+]|\d{1,9}[.)])\s+/;
const QUOTE = /^\s*>\s?/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const HTML_BLOCK = /^\s*<\/?[a-zA-Z!]/;
const REF_DEF = /^\s{0,3}\[[^\]]+\]:\s*\S/;
const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };

/** Markdown inline syntax → plain text. */
export function stripInline(source: string): string {
  return source
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
    .replace(/<\/?[a-zA-Z][^>]*>/g, ' ')
    .replace(/`+([^`]*)`+/g, '$1')
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '$2')
    .replace(/\*(?=\S)([^*\n]*?\S)\*/g, '$1')
    .replace(/(^|[^\w])_(?=\S)([^_\n]*?\S)_(?=[^\w]|$)/g, '$1$2')
    .replace(/~~([\s\S]*?)~~/g, '$1')
    .replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, '$1')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, e: string) => ENTITIES[e] ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, '')}…`;
}

function countWords(text: string): number {
  let n = 0;
  for (const token of text.split(/\s+/)) if (/[\p{L}\p{N}]/u.test(token)) n++;
  return n;
}

/** Reading speeds: words a minute, and Chinese or Japanese characters a minute. */
const WORDS_PER_MINUTE = 230;
const CJK_PER_MINUTE = 400;
/** Tags kept per document (a pasted list of hashtags is not a description of it). */
const MAX_TAGS = 60;

export function extractMeta(source: string, fileName: string): DocMeta {
  const { frontmatter, body } = splitFrontmatter(source);
  const lines = body.split(/\r?\n/);

  const headings: HeadingMeta[] = [];
  const prose: string[] = [];
  const code: string[] = [];
  const tags: string[] = [...(frontmatter?.tags ?? [])];
  let firstParagraph: string[] | null = null;
  let paragraph: string[] = [];
  let paragraphDone = false;
  let fence: { char: string; size: number } | null = null;
  let diagrams = 0;
  let codeLines = 0;

  const endParagraph = () => {
    if (paragraph.length && !paragraphDone) {
      firstParagraph = paragraph;
      paragraphDone = true;
    }
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;

    if (fence) {
      const close = new RegExp(`^\\s{0,3}${fence.char === '`' ? '`' : '~'}{${fence.size},}\\s*$`);
      if (close.test(line)) fence = null;
      else {
        code.push(line);
        codeLines++;
      }
      continue;
    }
    const open = FENCE_OPEN.exec(line);
    if (open) {
      endParagraph();
      fence = { char: open[1]![0]!, size: open[1]!.length };
      if (open[2]?.toLowerCase() === 'mermaid') diagrams++;
      continue;
    }

    if (!line.trim()) {
      endParagraph();
      continue;
    }

    const atx = ATX.exec(line);
    if (atx) {
      endParagraph();
      const text = stripInline(atx[2] ?? '');
      if (text) {
        headings.push({ level: atx[1]!.length, text });
        prose.push(text);
      }
      continue;
    }

    // Setext heading: a paragraph line underlined with === or ---.
    const setext = SETEXT.exec(line);
    if (setext && paragraph.length === 1 && !HR.test(lines[i - 1] ?? '')) {
      const text = stripInline(paragraph[0]!);
      paragraph = [];
      if (text) headings.push({ level: setext[1]![0] === '=' ? 1 : 2, text });
      continue;
    }

    if (HR.test(line) || TABLE_RULE.test(line) || REF_DEF.test(line)) {
      endParagraph();
      continue;
    }

    tags.push(...inlineTags(line));
    const isList = LIST.test(line);
    const isQuote = QUOTE.test(line);
    const isTable = line.trim().startsWith('|');
    const isHtml = HTML_BLOCK.test(line);
    const text = stripInline(
      line
        .replace(QUOTE, '')
        .replace(LIST, '')
        .replace(/\|/g, ' '),
    );
    if (text) prose.push(text);

    if (isList || isQuote || isTable || isHtml || /^\s*!\[/.test(line)) {
      endParagraph();
      continue;
    }
    paragraph.push(line.trim());
  }
  endParagraph();

  const proseText = prose.join('\n');
  // Chinese and Japanese have no spaces between words: there, each character counts as one.
  const cjk = countCjk(proseText);
  const spaced = countWords(cjk ? withoutCjk(proseText) : proseText);
  const minutes = Math.max(1, Math.round(spaced / WORDS_PER_MINUTE + cjk / CJK_PER_MINUTE + codeLines / 90 + diagrams * 0.4));

  const h1 = headings.find((h) => h.level === 1)?.text;
  const title = frontmatter?.title || h1 || headings[0]?.text || prettifyName(fileName, false);
  const paragraphText = firstParagraph ? stripInline((firstParagraph as string[]).join(' ')) : '';
  const description = truncate(frontmatter?.description || paragraphText, 240);

  return {
    title,
    description,
    tags: uniqueTags(tags).slice(0, MAX_TAGS),
    slug: frontmatter?.slug ?? null,
    date: frontmatter?.date ?? null,
    headings,
    words: spaced + cjk,
    minutes,
    diagrams,
    text: `${proseText}\n${code.join('\n')}`.slice(0, 400_000),
  };
}
