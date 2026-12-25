import type { useRouter } from 'expo-router';

import { useSplitView } from '@/stores/split-view';

type Router = ReturnType<typeof useRouter>;

export interface OpenOptions {
  anchor?: string;
  q?: string;
  /** The highlight to open at. */
  highlight?: string;
  /** Open in the library's reading pane when the screen has two (the default from library screens). */
  inPane?: boolean;
}

/**
 * Opens a document: in the reading pane beside the library on a wide screen,
 * otherwise as a full-screen reader.
 */
export function openDocument(router: Router, path: string, { anchor, q, highlight, inPane = true }: OpenOptions = {}) {
  const split = useSplitView.getState();
  if (inPane && split.active) {
    split.select(path, { anchor, q, highlight });
    return;
  }
  const params: { path: string; anchor?: string; q?: string; highlight?: string } = { path };
  if (anchor) params.anchor = anchor;
  if (q) params.q = q;
  if (highlight) params.highlight = highlight;
  router.push({ pathname: '/read', params });
}
