'use dom';

import './markdown/styles.css';

import { IS_DOM, useDOMImperativeHandle, type DOMImperativeFactory } from 'expo/dom';
import { useEffect, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent, type Ref, type WheelEvent } from 'react';

import type { ThemeName } from '@/shared/reader-types';

export interface DiagramViewRef extends DOMImperativeFactory {
  /** Draws the diagram into a PNG → `onRaster(requestId, dataUrl | null, error | null)`. */
  rasterize: (requestId: Parameters<DOMImperativeFactory[string]>[number]) => void;
}

interface Props {
  /** SVG markup of a Mermaid diagram. */
  svg?: string | null;
  /** Or an image source (data: or https:). */
  image?: string | null;
  /** Or a table's HTML (already sanitised by the reader's pipeline). */
  html?: string | null;
  alt?: string;
  background: string;
  /** The reader theme, for a table's colours. */
  theme?: ThemeName;
  ref?: Ref<DiagramViewRef>;
  dom?: import('expo/dom').DOMProps;
  onRaster?: (requestId: string, dataUrl: string | null, error: string | null) => Promise<void>;
}

interface View {
  s: number;
  x: number;
  y: number;
}

const MAX_PIXELS = 14000;
/** The largest side of an exported PNG, in pixels. */
const MAX_PNG = 4096;

function send<A extends unknown[]>(fn: ((...args: A) => Promise<void>) | undefined, ...args: A) {
  try {
    fn?.(...args)?.catch?.(() => {});
  } catch {
    // the screen closed
  }
}

/** A diagram as a PNG data: URL, on the given background, at up to 3× its drawn size. */
async function svgToPng(svg: SVGSVGElement, w: number, h: number, background: string): Promise<string> {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', String(w));
  copy.setAttribute('height', String(h));
  copy.removeAttribute('style');
  const xml = new XMLSerializer().serializeToString(copy);
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('The drawing couldn’t be turned into an image.'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  });
  const scale = Math.max(1, Math.min(3, MAX_PNG / Math.max(w, h)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas to draw on.');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

/**
 * Full-screen pan and zoom for one diagram, image or table. Gestures are
 * handled here (DOM components disable page zoom): pinch and drag move a CSS
 * transform, and when a gesture ends the scale is "baked" into the element's
 * real size (a table: its CSS zoom) so it is re-rendered sharp at the new zoom.
 */
export default function DiagramView({ svg, image, html, alt, background, theme = 'light', ref, onRaster }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<HTMLDivElement>(null);
  const natural = useRef({ w: 0, h: 0 });
  const view = useRef<View>({ s: 1, x: 0, y: 0 });
  const baked = useRef(1);
  const fit = useRef(1);
  const zoomed = useRef(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; mx: number; my: number } | null>(null);
  const moved = useRef(false);
  const lastTap = useRef({ t: 0, x: 0, y: 0 });
  const wheelTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const isTable = !!html && !svg && !image;

  const apply = () => {
    const el = contentRef.current;
    if (!el) return;
    const { s, x, y } = view.current;
    el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${s / baked.current})`;
  };

  /** Re-renders at the current scale (sharp) and resets the CSS scale to 1. */
  const bake = () => {
    const el = contentRef.current;
    if (!el || !natural.current.w) return;
    const { w, h } = natural.current;
    baked.current = view.current.s;
    if (isTable) {
      if (zoomRef.current) zoomRef.current.style.zoom = String(view.current.s);
    } else {
      el.style.width = `${w * view.current.s}px`;
      el.style.height = `${h * view.current.s}px`;
    }
    apply();
  };

  const clampScale = (s: number) => {
    const { w } = natural.current;
    const max = Math.max(fit.current * 6, Math.min(8, MAX_PIXELS / Math.max(1, w)));
    return Math.min(max, Math.max(fit.current * 0.6, s));
  };

  const zoomAt = (px: number, py: number, factor: number) => {
    const v = view.current;
    const s1 = clampScale(v.s * factor);
    const k = s1 / v.s;
    view.current = { s: s1, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
  };

  /** Keeps at least a corner of the content on screen. */
  const keepVisible = () => {
    const { w, h } = natural.current;
    const v = view.current;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const cw = w * v.s;
    const ch = h * v.s;
    const margin = 80;
    v.x = cw <= W ? (W - cw) / 2 : Math.min(margin, Math.max(W - cw - margin, v.x));
    v.y = ch <= H ? (H - ch) / 2 : Math.min(margin, Math.max(H - ch - margin, v.y));
  };

  const fitView = (): View => {
    const { w, h } = natural.current;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const pad = 20;
    if (isTable) {
      // Tables are read, not looked at: fit the width but stay legible, starting at the top left.
      const s = Math.min(1, Math.max(0.5, (W - pad * 2) / w));
      return { s, x: w * s <= W - pad * 2 ? (W - w * s) / 2 : pad, y: Math.max(72, h * s <= H - 140 ? (H - h * s) / 2 : 72) };
    }
    const s = Math.min((W - pad * 2) / w, (H - pad * 2 - 96) / h, 3);
    return { s, x: (W - w * s) / 2, y: (H - h * s) / 2 };
  };

  const layoutFit = () => {
    const { w, h } = natural.current;
    if (!w || !h) return;
    const next = fitView();
    fit.current = next.s;
    view.current = next;
    zoomed.current = false;
    bake();
  };

  const animate = (next: View) => {
    const el = contentRef.current;
    if (!el) return;
    el.style.transition = 'transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)';
    view.current = next;
    apply();
    setTimeout(() => {
      el.style.transition = '';
      bake();
    }, 230);
  };

  // ── page and content setup ──────────────────────────────────────────
  useLayoutEffect(() => {
    if (IS_DOM) {
      const page = document.documentElement;
      page.style.background = background;
      page.style.overflow = 'hidden';
      document.body.style.margin = '0';
      document.body.style.overflow = 'hidden';
      document.body.style.background = background;
    }
  }, [background]);

  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el || !svg) return;
    el.innerHTML = svg;
    const drawing = el.querySelector('svg');
    if (!drawing) return;
    const box = drawing.viewBox?.baseVal;
    const w = box?.width || drawing.getBoundingClientRect().width || 800;
    const h = box?.height || drawing.getBoundingClientRect().height || 600;
    natural.current = { w, h };
    drawing.removeAttribute('style');
    drawing.setAttribute('width', '100%');
    drawing.setAttribute('height', '100%');
    drawing.style.display = 'block';
    layoutFit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [svg]);

  useLayoutEffect(() => {
    const inner = zoomRef.current;
    if (!inner || !isTable || !html) return;
    inner.style.zoom = '1';
    inner.innerHTML = html;
    natural.current = { w: Math.max(1, inner.scrollWidth), h: Math.max(1, inner.scrollHeight) };
    layoutFit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, isTable]);

  useEffect(() => {
    const onResize = () => {
      if (!zoomed.current) layoutFit();
      else {
        keepVisible();
        apply();
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useDOMImperativeHandle(
    ref as Ref<DiagramViewRef>,
    () => ({
      rasterize(requestId) {
        const id = String(requestId);
        const drawing = contentRef.current?.querySelector('svg');
        const { w, h } = natural.current;
        if (!drawing || !w || !h) {
          send(onRaster, id, null, 'There is no diagram to save.');
          return;
        }
        svgToPng(drawing, w, h, background).then(
          (url) => send(onRaster, id, url, null),
          (err: unknown) => send(onRaster, id, null, err instanceof Error ? err.message : String(err)),
        );
      },
    }),
    [background, onRaster],
  );

  // ── gestures ────────────────────────────────────────────────────────
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    stageRef.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved.current = false;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a!.x - b!.x, a!.y - b!.y), mx: (a!.x + b!.x) / 2, my: (a!.y + b!.y) / 2 };
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const next = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, next);
    if (Math.abs(next.x - prev.x) + Math.abs(next.y - prev.y) > 2) moved.current = true;

    if (pointers.current.size === 1) {
      view.current.x += next.x - prev.x;
      view.current.y += next.y - prev.y;
    } else if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      const mx = (a!.x + b!.x) / 2;
      const my = (a!.y + b!.y) / 2;
      zoomAt(mx, my, dist / Math.max(1, pinch.current.dist));
      view.current.x += mx - pinch.current.mx;
      view.current.y += my - pinch.current.my;
      pinch.current = { dist, mx, my };
      zoomed.current = true;
    }
    apply();
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size > 0) return;

    if (!moved.current) {
      const now = Date.now();
      const tap = lastTap.current;
      if (now - tap.t < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 32) {
        lastTap.current = { t: 0, x: 0, y: 0 };
        if (view.current.s > fit.current * 1.15) {
          animate(fitView());
          zoomed.current = false;
        } else {
          const v = view.current;
          const s1 = clampScale(fit.current * 2.5);
          const k = s1 / v.s;
          animate({ s: s1, x: e.clientX - (e.clientX - v.x) * k, y: e.clientY - (e.clientY - v.y) * k });
          zoomed.current = true;
        }
        return;
      }
      lastTap.current = { t: now, x: e.clientX, y: e.clientY };
      return;
    }
    keepVisible();
    bake();
  };

  const onWheel = (e: WheelEvent<HTMLDivElement>) => {
    zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
    zoomed.current = true;
    apply();
    clearTimeout(wheelTimer.current);
    wheelTimer.current = setTimeout(() => {
      keepVisible();
      bake();
    }, 160);
  };

  return (
    <div
      ref={stageRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
      style={{
        position: IS_DOM ? 'fixed' : 'absolute',
        inset: 0,
        overflow: 'hidden',
        touchAction: 'none',
        background,
        userSelect: 'none',
        WebkitUserSelect: 'none',
        cursor: 'grab',
      }}>
      <div ref={contentRef} style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', willChange: 'transform' }}>
        {image ? (
          <img
            src={image}
            alt={alt ?? ''}
            draggable={false}
            onLoad={(e) => {
              const img = e.currentTarget;
              natural.current = { w: img.naturalWidth || 800, h: img.naturalHeight || 600 };
              layoutFit();
            }}
            style={{ width: '100%', height: '100%', display: 'block' }}
          />
        ) : null}
        {isTable ? (
          <div className="smk" data-theme={theme} style={{ background: 'transparent', minHeight: 0, width: 'auto' }}>
            <div
              ref={zoomRef}
              className="table-wrap smk-table-full"
              style={{ margin: 0, overflow: 'visible', width: 'max-content', maxWidth: 2400, background: background }}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
