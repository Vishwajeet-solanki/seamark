/**
 * Tags, from documents' frontmatter (`tags: [caching, redis]`) and written in
 * the text Obsidian-style (`#caching`, `#area/topic`). Pure.
 * "Redis", "redis" and "#redis" are one tag; it is shown as most documents write it.
 */

export interface TagCount {
  tag: string;
  key: string;
  count: number;
}

/** `#tag` at the start of the text or after a space (so not `C#`, `page#section` or a link's address). */
export const INLINE_TAG = /(^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)/gu;

/**
 * Whether `#name` in running text is a tag. "#12" is an issue number, and
 * "#0b6f86" or "#fff" a colour.
 */
export function isInlineTag(name: string): boolean {
  if (name.length > 80 || !/\p{L}/u.test(name)) return false;
  const colour = /^(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(name) && (/\d/.test(name) || /^(.)\1+$/.test(name));
  return !colour;
}

/** A tag as written, without punctuation that only ends it ("area/" → "area"). */
export function trimTag(name: string): string {
  return name.replace(/[/-]+$/, '');
}

/** The tags in one line of Markdown, leaving out code, links and HTML. */
export function inlineTags(line: string): string[] {
  if (!line.includes('#')) return [];
  const plain = line
    .replace(/(`+)[^`]*\1/g, '`')
    .replace(/!?\[\[[^\]]*\]\]/g, '`')
    .replace(/\[[^\]]*\]\([^)]*\)/g, '`')
    .replace(/<[^>]*>/g, '`');
  return [...plain.matchAll(INLINE_TAG)].map((m) => trimTag(m[2]!)).filter(isInlineTag);
}

export function tagKey(tag: string): string {
  return tag.trim().replace(/^#+/, '').replace(/\s+/g, ' ').toLowerCase();
}

/** The tags, each once however it is spelled. */
export function uniqueTags(tags: string[]): string[] {
  const seen = new Set<string>();
  return tags.filter((tag) => {
    const key = tagKey(tag);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function countTags(tagLists: Iterable<string[]>): TagCount[] {
  const byKey = new Map<string, { count: number; spellings: Map<string, number> }>();
  for (const tags of tagLists) {
    const seen = new Set<string>();
    for (const raw of tags) {
      if (typeof raw !== 'string') continue;
      const key = tagKey(raw);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const entry = byKey.get(key) ?? { count: 0, spellings: new Map<string, number>() };
      entry.count++;
      const shown = raw.trim().replace(/^#+/, '');
      entry.spellings.set(shown, (entry.spellings.get(shown) ?? 0) + 1);
      byKey.set(key, entry);
    }
  }
  return [...byKey.entries()]
    .map(([key, { count, spellings }]) => ({
      key,
      count,
      tag: [...spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0],
    }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** Whether a document carries the tag, or one nested inside it (`area` finds `area/topic`). */
export function hasTag(tags: string[], key: string): boolean {
  return tags.some((t) => {
    if (typeof t !== 'string') return false;
    const own = tagKey(t);
    return own === key || own.startsWith(`${key}/`);
  });
}
