import type { Element, Root } from 'hast';
import { visit } from 'unist-util-visit';

/**
 * Notes on each checklist box which line of the Markdown its item starts on,
 * so ticking it can change that line. Runs after sanitising.
 */
export function rehypeTaskLines() {
  return (tree: Root) => {
    visit(tree, 'element', (item: Element) => {
      if (item.tagName !== 'li' || !item.position) return;
      const classes = item.properties.className;
      if (!Array.isArray(classes) || !classes.includes('task-list-item')) return;
      // Straight inside the item, or in its first paragraph (lists with blank lines between items).
      const holder = item.children.find((c): c is Element => c.type === 'element');
      const box = holder?.tagName === 'p' ? holder.children.find((c): c is Element => c.type === 'element') : holder;
      if (box?.tagName === 'input') box.properties.dataLine = item.position.start.line;
    });
  };
}
