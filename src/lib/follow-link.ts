import * as WebBrowser from 'expo-web-browser';
import { Linking } from 'react-native';

import { parseWikiHref, resolveWikiTarget } from '@/shared/doc-links';
import { rawUrlFor } from '@/shared/github';
import { resolveLink, type LinkContext } from '@/shared/links';
import { toast } from '@/stores/toast';
import type { Chrome } from '@/theme/chrome';

import { docTitles } from './db';
import { isLibraryPath, pathForUrl, urlOfPath } from './documents';
import { linkContext } from './library';

/** Where a link in a document (or on a flashcard made from it) leads. */
export type Destination =
  | { kind: 'doc'; path: string; anchor: string | null }
  | { kind: 'external'; url: string }
  /** Nothing by that name in the library. */
  | { kind: 'missing'; name: string };

const NO_LINKS: LinkContext = { exists: () => false, docs: () => [] };

/** Follows `href` from the document at `from`. A place in that document itself has its own path. */
export function destinationOf(href: string, from: string): Destination {
  const inLibrary = isLibraryPath(from);

  // [[Wiki links]]: a document named that, anywhere in the library.
  const wiki = parseWikiHref(href);
  if (wiki) {
    const docs = [...docTitles()].map(([path, title]) => ({ path, title }));
    const target = resolveWikiTarget(wiki.target, inLibrary ? from : '', docs);
    return target ? { kind: 'doc', path: target, anchor: wiki.anchor } : { kind: 'missing', name: wiki.target };
  }

  // A document read from the web: its relative links lead to documents beside it.
  const webBase = urlOfPath(from);
  if (webBase && !/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith('#') && !href.startsWith('//')) {
    try {
      const absolute = new URL(href, rawUrlFor(webBase));
      const anchor = absolute.hash.slice(1) || null;
      absolute.hash = '';
      const looksLikeDoc = /\.(md|markdown|mdx|txt)$/i.test(absolute.pathname) || !/\.[a-z0-9]{1,5}$/i.test(absolute.pathname);
      return looksLikeDoc ? { kind: 'doc', path: pathForUrl(absolute.href), anchor } : { kind: 'external', url: absolute.href };
    } catch {
      return { kind: 'missing', name: href };
    }
  }

  const target = resolveLink(href, inLibrary ? from : '', inLibrary ? linkContext() : NO_LINKS);
  switch (target.kind) {
    case 'anchor':
      return { kind: 'doc', path: from, anchor: target.id };
    case 'external':
      return { kind: 'external', url: target.url };
    case 'doc':
      return { kind: 'doc', path: target.path, anchor: target.anchor };
    default:
      return { kind: 'missing', name: href };
  }
}

/** Opens an address outside Seamark: web pages in a browser sheet, the rest (mail, phone) in their app. */
export async function openExternal(url: string, chrome: Chrome) {
  if (/^https?:/i.test(url)) {
    await WebBrowser.openBrowserAsync(url, { controlsColor: chrome.tint, toolbarColor: chrome.background }).catch(() =>
      toast('Couldn’t open that link.', 'error'),
    );
  } else {
    await Linking.openURL(url).catch(() => toast('No app can open that link.', 'error'));
  }
}
