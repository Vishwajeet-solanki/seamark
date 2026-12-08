import type { File } from 'expo-file-system';

import { isBareName, localImageRefs, resolveImagePath } from '@/shared/images';
import { basename, extensionOf, isImageName, topFolder } from '@/shared/paths';

import { dirAt, fileAt, walkFiles } from './storage';

export { remoteImageAssets } from '@/shared/images';

/**
 * Local images referenced by a library document, read from disk and handed to
 * the renderer as data: URIs (the WebView cannot reach the library folder
 * itself). Remote images are left to the WebView.
 */

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
};

const MAX_IMAGE = 8 * 1024 * 1024;
const MAX_TOTAL = 24 * 1024 * 1024;

export async function loadImageAssets(markdown: string, docPath: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  let total = 0;
  // Images named without a folder (![[shot.png]]) may live anywhere in the book, as in Obsidian vaults.
  let bookImages: Map<string, File> | null = null;
  const findInBook = (name: string): File | null => {
    if (!bookImages) {
      bookImages = new Map();
      const book = topFolder(docPath);
      if (book) {
        for (const { path, file } of walkFiles(isImageName, dirAt(book))) {
          const key = basename(path).toLowerCase();
          if (!bookImages.has(key)) bookImages.set(key, file);
        }
      }
    }
    return bookImages.get(name.toLowerCase()) ?? null;
  };

  for (const src of localImageRefs(markdown)) {
    const path = resolveImagePath(src, docPath);
    if (!path) continue;
    try {
      let file = fileAt(path);
      if (!file.exists && isBareName(src)) file = findInBook(basename(path)) ?? file;
      if (!file.exists) continue;
      const size = file.size ?? 0;
      if (size > MAX_IMAGE || total + size > MAX_TOTAL) continue;
      const base64 = await file.base64();
      total += size;
      out[src] = `data:${MIME[extensionOf(path)] ?? 'application/octet-stream'};base64,${base64}`;
    } catch {
      // an unreadable image shows as its alt text
    }
  }
  return out;
}
