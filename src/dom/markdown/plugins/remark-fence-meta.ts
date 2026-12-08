import type { Code, Root } from 'mdast';
import { visit } from 'unist-util-visit';

const TITLE = /(?:^|\s)title=(?:"([^"]*)"|'([^']*)'|(\S+))/;

/** The `title="…"` of a fence's info string — ```ts title="cache.ts" — or null. */
export function fenceTitle(meta: string | null | undefined): string | null {
  if (!meta) return null;
  const match = TITLE.exec(meta);
  const value = match?.[1] ?? match?.[2] ?? match?.[3];
  return value?.trim() || null;
}

/**
 * Carries a fence's title onto the rendered `<code>` as `data-title`, where
 * the code and diagram components read it as their caption. Done at the
 * Markdown stage so it survives raw-HTML parsing and sanitising as an
 * ordinary (allow-listed) attribute.
 */
export function remarkFenceMeta() {
  return (tree: Root) => {
    visit(tree, 'code', (node: Code) => {
      const title = fenceTitle(node.meta);
      if (!title) return;
      node.data = {
        ...node.data,
        hProperties: { ...(node.data?.hProperties ?? {}), dataTitle: title },
      };
    });
  };
}
