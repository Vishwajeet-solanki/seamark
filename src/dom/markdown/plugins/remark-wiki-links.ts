import { slug } from 'github-slugger';
import type { Link, Parent, PhrasingContent, Root, Text } from 'mdast';
import { SKIP, visit } from 'unist-util-visit';

import { isAttachmentTarget, parseWikiInner, WIKI_LINK_PATTERN, wikiHref } from '@/shared/doc-links';
import { embedHref } from '@/shared/embeds';
import { basename, isImageName } from '@/shared/paths';

// The selector after the arrow keeps phones from drawing it as an emoji.
const EMBED_MARK = '↪\uFE0E';

/**
 * Obsidian-style links: `[[Note]]`, `[[Note#Heading|shown text]]`, and image
 * embeds `![[diagram.png]]`. Links become `wiki:` addresses the app resolves
 * against the library when tapped (heading parts become the same ids
 * rehype-slug gives headings); image embeds become ordinary images. A note
 * embedded on a line of its own, `![[Note]]`, is a link marked `wiki-embed`:
 * the page shows the note there when the app could read it.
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
        const parts = parseWikiInner(match[2]!);
        const { target, heading, alias } = parts;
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
        const alone = parent.type === 'paragraph' && parent.children.length === 1 && node.value.trim() === match[0];
        const inPlace = embed && alone && !!target && !isAttachmentTarget(target);
        const link: Link = {
          type: 'link',
          url: inPlace ? embedHref(parts) : target ? wikiHref(target, heading ? slug(heading) : null) : `#${slug(heading!)}`,
          children: [{ type: 'text', value: embed ? `${EMBED_MARK} ${label}` : label }],
          data: { hProperties: { className: inPlace ? ['wiki-link', 'wiki-embed'] : ['wiki-link'] } },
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
