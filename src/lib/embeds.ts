import { resolveWikiTarget } from '@/shared/doc-links';
import { embeddedPart, embedHref, embedTargets, type Embeds } from '@/shared/embeds';

import { loadImageAssets } from './assets';
import { docTitles } from './db';
import { fileAt } from './storage';

/**
 * Reads the notes a document embeds (`![[Note]]`), and the ones those embed.
 * Whatever can't be shown (no such note, one that contains itself, too deep
 * or too much) is left out: the page then shows a link to it instead.
 */

const MAX_DEPTH = 3;
const MAX_NOTES = 40;
const MAX_TEXT = 400_000;

export async function loadEmbeds(markdown: string, fromPath: string): Promise<Embeds | null> {
  if (!embedTargets(markdown).length) return null;
  const titles = docTitles();
  const docs = [...titles].map(([path, title]) => ({ path, title }));
  const texts = new Map<string, string | null>();
  let notes = 0;
  let size = 0;

  const read = async (path: string) => {
    if (!texts.has(path)) {
      const file = fileAt(path);
      texts.set(path, file.exists ? await file.text().catch(() => null) : null);
    }
    return texts.get(path) ?? null;
  };

  const collect = async (text: string, from: string, above: string[]): Promise<Embeds> => {
    const out: Embeds = {};
    for (const link of embedTargets(text)) {
      const path = resolveWikiTarget(link.target, from, docs);
      if (!path || above.includes(path) || notes >= MAX_NOTES) continue;
      const source = await read(path);
      const title = titles.get(path) || link.target;
      const part = source === null ? null : embeddedPart(source, title, link);
      if (part === null || size + part.length > MAX_TEXT) continue;
      notes++;
      size += part.length;
      out[embedHref(link)] = {
        path,
        title: link.alias ?? (link.heading ? `${title} › ${link.heading}` : title),
        markdown: part,
        assets: await loadImageAssets(part, path),
        embeds: above.length < MAX_DEPTH ? await collect(part, path, [...above, path]) : {},
      };
    }
    return out;
  };

  const embeds = await collect(markdown, fromPath, [fromPath]);
  return Object.keys(embeds).length ? embeds : null;
}
