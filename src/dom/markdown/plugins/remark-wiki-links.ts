import { slug } from 'github-slugger';
import type { Link, Parent, PhrasingContent, Root, Text } from 'mdast';
import { SKIP, visit } from 'unist-util-visit';

import { parseWikiInner, WIKI_LINK_PATTERN, wikiHref } from '@/shared/doc-links';
import { basename, isImageName } from '@/shared/paths';

/**
 * Obsidian-style links: `[[Note]]`, `[[Note#Heading|shown text]]`, and image
 * embeds `![[diagram.png]]`. Links become `wiki:` addresses the app resolves
 * against the library when tapped (heading parts become the same ids
 * rehype-slug gives headings); image embeds become ordinary images.
 *
 * Text inside code, and inside links already, is left alone.
 */
export function remarkWikiLinks() {
  return (tree: Root) => {
    visit(tree, 'text', (node: Text, index, parent: Parent | undefined) => {
      if (!parent || index === undefined || !node.value.includes('[[')) return;
      if (parent.type === 'link' || parent.type === 'linkReference') return;

      const out: PhrasingContent[] = [];
      let last = 0;
      for (const match of node.value.matchAll(WIKI_LINK_PATTERN)) {
        const at = match.index ?? 0;
        if (at > last) out.push({ type: 'text', value: node.value.slice(last, at) });
        last = at + match[0].length;

        const embed = match[1] === '!';
        const { target, heading, alias } = parseWikiInner(match[2]!);
        if (embed && isImageName(basename(target))) {
          // ![[shot.png|300]]: the part after | is a size in Obsidian, otherwise alt text.
          const alt = alias && !/^\d+(x\d+)?$/.test(alias) ? alias : basename(target);
          out.push({ type: 'image', url: target, alt });
          continue;
        }
        if (!target && !heading) {
          out.push({ type: 'text', value: match[0] });
          continue;
        }
        const label = alias ?? (target ? (heading ? `${target} › ${heading}` : target) : heading!);
        const link: Link = {
          type: 'link',
          url: target ? wikiHref(target, heading ? slug(heading) : null) : `#${slug(heading!)}`,
          children: [{ type: 'text', value: embed ? `↪ ${label}` : label }],
          data: { hProperties: { className: ['wiki-link'] } },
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
