/**
 * Tags from documents' frontmatter (`tags: [caching, redis]`). Pure.
 * "Redis", "redis" and "#redis" are one tag; it is shown as most documents write it.
 */

export interface TagCount {
  tag: string;
  key: string;
  count: number;
}

export function tagKey(tag: string): string {
  return tag.trim().replace(/^#+/, '').replace(/\s+/g, ' ').toLowerCase();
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

export function hasTag(tags: string[], key: string): boolean {
  return tags.some((t) => typeof t === 'string' && tagKey(t) === key);
}
