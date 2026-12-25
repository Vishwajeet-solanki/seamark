import { slug } from 'github-slugger';

import { isAttachmentTarget, parseWikiInner, wikiHref, type WikiLink } from './doc-links';
import { splitFrontmatter } from './frontmatter';
import { stripInline } from './md-meta';

/**
 * Obsidian's note embeds: `![[Note]]`, `![[Note#Heading]]` or
 * `![[Note#^block-id]]` on a line of its own shows that note, section or
 * paragraph in place. The app reads the notes (lib/embeds) and hands them to
 * the page with the document. Pure.
 */

export interface EmbeddedNote {
  /** Where it comes from: links inside it are followed from there. */
  path: string;
  title: string;
  markdown: string;
  /** Its images, and the notes embedded in it in turn. */
  assets: Record<string, string>;
  embeds: Embeds;
}

/** Embedded notes by the address the page looks them up with (`embedHref`). */
export type Embeds = Record<string, EmbeddedNote>;

export function embedHref({ target, heading, block }: Pick<WikiLink, 'target' | 'heading' | 'block'>): string {
  return wikiHref(target, block ? `^${block}` : heading ? slug(heading) : null);
}

const FENCE = /^\s*(?:>\s*)*(`{3,}|~{3,})/;
const ALONE = /^\s*(?:>\s*)*(?:[-*+]\s+|\d+[.)]\s+)?!\[\[([^[\]\n]+?)\]\]\s*$/;

/** The notes a document embeds, each once. */
export function embedTargets(markdown: string): WikiLink[] {
  if (!markdown.includes('![[')) return [];
  const found = new Map<string, WikiLink>();
  let fence: string | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    const mark = FENCE.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = null;
      continue;
    }
    if (mark) {
      fence = mark;
      continue;
    }
    const inner = ALONE.exec(line)?.[1];
    if (!inner) continue;
    const link = parseWikiInner(inner);
    if (link.target && !isAttachmentTarget(link.target)) found.set(embedHref(link), link);
  }
  return [...found.values()];
}

const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;

/** Calls `visit` with each line outside code. Stops when it returns true. */
function eachLine(lines: string[], visit: (line: string, i: number) => boolean | void) {
  let fence: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const mark = FENCE.exec(lines[i]!)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = null;
      continue;
    }
    if (mark) fence = mark;
    else if (visit(lines[i]!, i)) return;
  }
}

/** A heading and everything under it, up to the next one as important. Null when there is no such heading. */
function section(lines: string[], heading: string): string[] | null {
  const wanted = slug(heading);
  let start = -1;
  let end = lines.length;
  let level = 0;
  eachLine(lines, (line, i) => {
    const match = HEADING.exec(line);
    if (!match) return false;
    if (start < 0) {
      if (slug(stripInline(match[2]!)) === wanted) {
        start = i;
        level = match[1]!.length;
      }
      return false;
    }
    if (match[1]!.length > level) return false;
    end = i;
    return true;
  });
  return start < 0 ? null : lines.slice(start, end);
}

/** The paragraph or list item marked `^id`, without the mark. */
function block(lines: string[], id: string): string[] | null {
  let at = -1;
  const mark = new RegExp(`(?:^|\\s)\\^${id.replace(/[^\w-]/g, '')}\\s*$`, 'i');
  eachLine(lines, (line, i) => {
    if (mark.test(line)) at = i;
    return at >= 0;
  });
  if (at < 0) return null;
  const bare = lines[at]!.replace(mark, '');
  let end = at;
  if (!bare.trim()) {
    // The mark on its own line belongs to what is above it (a table, a quote, a list).
    end = at - 1;
    while (end >= 0 && !lines[end]!.trim()) end--;
    if (end < 0) return null;
  } else if (/^\s*(?:[-*+]|\d+[.)])\s/.test(bare)) {
    return [bare.trimStart()];
  }
  let start = end;
  while (start > 0 && lines[start - 1]!.trim() && !HEADING.test(lines[start - 1]!)) start--;
  return [...lines.slice(start, end), bare.trim() ? bare : lines[end]!];
}

/**
 * The part of a note an embed shows, as Markdown, or null when the heading or
 * block isn't there. A whole note loses its frontmatter, and a first heading
 * that only repeats its title (the embed is headed with that already).
 */
export function embeddedPart(source: string, title: string, link: Pick<WikiLink, 'heading' | 'block'>): string | null {
  const lines = splitFrontmatter(source).body.split(/\r?\n/);
  if (link.block) return block(lines, link.block)?.join('\n') ?? null;
  if (link.heading) return section(lines, link.heading)?.join('\n') ?? null;
  const first = lines.findIndex((l) => l.trim());
  const heading = first < 0 ? null : HEADING.exec(lines[first]!);
  const repeats = heading?.[1] === '#' && stripInline(heading[2]!).toLowerCase() === title.trim().toLowerCase();
  return (repeats ? lines.slice(first + 1) : lines).join('\n').trim();
}
