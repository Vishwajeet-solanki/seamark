import type { Link, Parent, PhrasingContent, Root, Text } from 'mdast';
import { SKIP, visit } from 'unist-util-visit';

import { INLINE_TAG, isInlineTag, trimTag } from '@/shared/tags';

/** Blocks a line of text sits in directly: only there does a tag at the start of the text start a word. */
const STARTS_A_LINE = new Set(['paragraph', 'heading', 'tableCell']);

/**
 * Obsidian-style `#tags` in running text become `tag:` links, which open the
 * documents sharing the tag. The same rules as the index (shared/tags):
 * not `#12`, not `#0b6f86`, not inside code or links.
 */
export function remarkTags() {
  return (tree: Root) => {
    visit(tree, 'text', (node: Text, index, parent: Parent | undefined) => {
      if (!parent || index === undefined || !node.value.includes('#')) return;
      if (parent.type === 'link' || parent.type === 'linkReference') return;
      const atStart = STARTS_A_LINE.has(parent.type) && (index === 0 || parent.children[index - 1]?.type === 'break');

      const out: PhrasingContent[] = [];
      let last = 0;
      for (const match of node.value.matchAll(INLINE_TAG)) {
        const name = trimTag(match[2]!);
        const at = (match.index ?? 0) + match[1]!.length;
        if (!isInlineTag(name) || (at === 0 && !atStart)) continue;
        if (at > last) out.push({ type: 'text', value: node.value.slice(last, at) });
        last = at + 1 + name.length;
        const link: Link = {
          type: 'link',
          url: `tag:${encodeURIComponent(name)}`,
          children: [{ type: 'text', value: `#${name}` }],
          data: { hProperties: { className: ['tag-link'] } },
        };
        out.push(link);
      }
      if (!out.length) return;
      if (last < node.value.length) out.push({ type: 'text', value: node.value.slice(last) });
      parent.children.splice(index, 1, ...(out as Parent['children']));
      return [SKIP, index + out.length];
    });
  };
}
