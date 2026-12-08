import type { ProgressInfo, RestorePoint } from '@/shared/reader-types';

/**
 * Where the document scrolls. Inside the native WebView the page itself
 * scrolls (native momentum, status-bar tap-to-top, header scroll effects);
 * on the web the reader is one region of a larger page, so it scrolls in its
 * own container.
 */
export interface ScrollHost {
  top(): number;
  viewport(): number;
  max(): number;
  /** Height of everything that scrolls (0 until the page has been laid out). */
  contentHeight(): number;
  to(y: number, smooth?: boolean): void;
  /** An element's top, in the scroll content's coordinates. */
  offsetOf(el: Element): number;
  /** The visible area's top edge, in client coordinates. */
  clientTop(): number;
  listen(fn: () => void): () => void;
}

export function windowHost(): ScrollHost {
  const se = () => document.scrollingElement ?? document.documentElement;
  return {
    top: () => se().scrollTop,
    viewport: () => window.innerHeight,
    max: () => Math.max(0, se().scrollHeight - window.innerHeight),
    contentHeight: () => se().scrollHeight,
    to: (y, smooth) => window.scrollTo({ top: Math.max(0, y), behavior: smooth ? 'smooth' : 'auto' }),
    offsetOf: (el) => el.getBoundingClientRect().top + se().scrollTop,
    clientTop: () => 0,
    listen: (fn) => {
      window.addEventListener('scroll', fn, { passive: true });
      return () => window.removeEventListener('scroll', fn);
    },
  };
}

export function elementHost(el: HTMLElement): ScrollHost {
  return {
    top: () => el.scrollTop,
    viewport: () => el.clientHeight,
    max: () => Math.max(0, el.scrollHeight - el.clientHeight),
    contentHeight: () => el.scrollHeight,
    to: (y, smooth) => el.scrollTo({ top: Math.max(0, y), behavior: smooth ? 'smooth' : 'auto' }),
    offsetOf: (target) => target.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop,
    clientTop: () => el.getBoundingClientRect().top,
    listen: (fn) => {
      el.addEventListener('scroll', fn, { passive: true });
      return () => el.removeEventListener('scroll', fn);
    },
  };
}

/** The section being read is the last heading above a line a quarter of the way down the screen. */
export function readProgress(host: ScrollHost, headings: HTMLElement[]): ProgressInfo {
  const top = host.top();
  const max = host.max();
  // Nothing to scroll means read, but only once there is laid-out content that fits on
  // the screen; before layout every size is 0 and the document has not been read at all.
  const laidOut = host.viewport() > 0 && host.contentHeight() > host.viewport() * 0.25;
  const fraction = max > 0 ? Math.min(1, Math.max(0, top / max)) : laidOut ? 1 : 0;
  const line = top + Math.min(140, host.viewport() * 0.25);
  let active: HTMLElement | null = null;
  for (const h of headings) {
    if (host.offsetOf(h) <= line) active = h;
    else break;
  }
  const offset = active ? top - host.offsetOf(active) : top;
  return { fraction, headingId: active?.id || null, offset: Math.round(offset) };
}

/** The scroll position a saved reading position points at, or null when it no longer exists. */
export function restoreTarget(host: ScrollHost, point: RestorePoint | null | undefined): number | null {
  if (!point) return null;
  if (point.headingId) {
    const el = document.getElementById(point.headingId);
    if (el) return host.offsetOf(el) + (point.offset ?? 0);
  }
  if (typeof point.fraction === 'number' && point.fraction > 0) return point.fraction * host.max();
  return null;
}

/** The element an in-page link points at: its id as written, or the sanitiser's prefixed form. */
export function anchorTarget(rawId: string): HTMLElement | null {
  let id = rawId;
  try {
    id = decodeURIComponent(rawId);
  } catch {
    // keep the raw id
  }
  return (
    document.getElementById(id) ??
    document.getElementById(`user-content-${id}`) ??
    (document.getElementsByName(id)[0] as HTMLElement | undefined) ??
    (document.getElementsByName(`user-content-${id}`)[0] as HTMLElement | undefined) ??
    null
  );
}

/** Opens every closed <details> around an element so it can be seen. */
export function revealInDetails(el: Element | null) {
  for (let node = el?.parentElement ?? null; node; node = node.parentElement) {
    if (node instanceof HTMLDetailsElement && !node.open) node.open = true;
  }
}
