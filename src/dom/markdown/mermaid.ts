import type { MermaidConfig } from 'mermaid';

import { PALETTES } from '@/shared/palettes';
import type { DiagramLayout, ThemeName } from '@/shared/reader-types';

/**
 * Mermaid, loaded on demand (it is large and needs a DOM) and drawn one
 * diagram at a time — `initialize` is global, so concurrent renders with
 * different settings would trample each other.
 *
 * The configuration follows rules that proved themselves on real course
 * material: Mermaid's `base` theme coloured from the reader's palette (hex
 * only), tighter spacing than Mermaid's defaults so drawings stay readable on
 * a narrow column, and `securityLevel: 'strict'` (labels are text: no HTML
 * injection, no click handlers).
 *
 * Mermaid 12 lays out flowcharts, class, state and ER diagrams with ELK by
 * default. Most diagrams in the wild were drawn for dagre, so the "classic"
 * layout (dagre, classic look) is the default and ELK is a reader setting.
 */

type Mermaid = (typeof import('mermaid'))['default'];

let loader: Promise<Mermaid> | null = null;

export function loadMermaid(): Promise<Mermaid> {
  loader ??= import('mermaid').then((m) => m.default);
  // A failed load (offline chunk, old WebView) must not poison every later attempt.
  loader.catch(() => {
    loader = null;
  });
  return loader;
}

export const DIAGRAM_FONT =
  'system-ui, -apple-system, "SF Pro Text", Roboto, "Segoe UI", "Helvetica Neue", Arial, sans-serif';

export function diagramKey(theme: ThemeName, layout: DiagramLayout): string {
  return `${theme}:${layout}`;
}

export function diagramConfig(theme: ThemeName, layout: DiagramLayout): MermaidConfig {
  const p = PALETTES[theme];
  const c = p.mermaid;
  const themeVariables = {
    darkMode: p.isDark,
    fontFamily: DIAGRAM_FONT,
    fontSize: '15px',
    background: c.surface,
    textColor: c.text,
    titleColor: c.text,
    lineColor: c.line,
    // flowcharts, class and state diagrams
    primaryColor: c.fill,
    primaryBorderColor: c.edge,
    primaryTextColor: c.text,
    secondaryColor: c.warm,
    secondaryBorderColor: c.warmEdge,
    secondaryTextColor: c.text,
    tertiaryColor: c.ground,
    tertiaryBorderColor: c.quiet,
    tertiaryTextColor: c.text,
    mainBkg: c.fill,
    nodeBorder: c.edge,
    clusterBkg: c.ground,
    clusterBorder: c.quiet,
    edgeLabelBackground: c.surface,
    // sequence diagrams
    actorBkg: c.fill,
    actorBorder: c.edge,
    actorTextColor: c.text,
    actorLineColor: c.line,
    signalColor: c.text,
    signalTextColor: c.text,
    labelBoxBkgColor: c.fill,
    labelBoxBorderColor: c.edge,
    labelTextColor: c.text,
    loopTextColor: c.text,
    activationBkgColor: c.fill2,
    activationBorderColor: c.edge,
    noteBkgColor: c.warm,
    noteBorderColor: c.warmEdge,
    noteTextColor: c.text,
    // ER and requirement diagrams
    attributeBackgroundColorOdd: c.ground,
    attributeBackgroundColorEven: c.surface,
    // packet (bit-layout) diagrams default to black on grey whatever the theme
    packet: {
      blockFillColor: c.fill,
      blockStrokeColor: c.edge,
      labelColor: c.text,
      titleColor: c.text,
      startByteColor: c.line,
      endByteColor: c.line,
      byteFontSize: '11px',
      labelFontSize: '13px',
    },
  };

  return {
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    darkMode: p.isDark,
    fontFamily: DIAGRAM_FONT,
    themeVariables,
    layout: layout === 'elk' ? 'elk' : 'dagre',
    look: 'classic',
    flowchart: { useMaxWidth: true, padding: 10, nodeSpacing: 30, rankSpacing: 40, wrappingWidth: 160, diagramPadding: 8 },
    class: { useMaxWidth: true, nodeSpacing: 30, rankSpacing: 40, diagramPadding: 8, hideEmptyMembersBox: true },
    state: { useMaxWidth: true, nodeSpacing: 30, rankSpacing: 40 },
    er: { useMaxWidth: true },
    sequence: {
      useMaxWidth: true,
      mirrorActors: false,
      wrap: true,
      width: 110,
      actorMargin: 24,
      boxMargin: 8,
      messageMargin: 32,
      noteMargin: 8,
    },
    packet: { bitWidth: 18, rowHeight: 34, paddingY: 8 },
  } as MermaidConfig;
}

let queue: Promise<unknown> = Promise.resolve();
let activeKey = '';
let seq = 0;
const cache = new Map<string, string>();

export function cachedDiagram(source: string, key: string): string | null {
  return cache.get(`${key}\u0000${source}`) ?? null;
}

/**
 * Draws `source` inside `container` and resolves with the SVG markup.
 *
 * Drawing inside the container (not Mermaid's scratch element in <body>)
 * matters: Mermaid sizes each box by measuring its label where it draws it,
 * so the reader's CSS must be in force there, or labels overflow their boxes.
 */
export function renderDiagram(source: string, key: string, config: MermaidConfig, container: HTMLElement): Promise<string> {
  const cacheKey = `${key}\u0000${source}`;
  const hit = cache.get(cacheKey);
  if (hit) return Promise.resolve(hit);

  const job = queue.then(async () => {
    const mermaid = await loadMermaid();
    if (activeKey !== key) {
      mermaid.initialize(config);
      activeKey = key;
    }
    const id = `smk-diagram-${++seq}`;
    try {
      // parse() throws with a readable message; render() would draw an error graphic instead.
      await mermaid.parse(source);
      const { svg } = await mermaid.render(id, source, container);
      if (cache.size > 120) cache.delete(cache.keys().next().value!);
      cache.set(cacheKey, svg);
      return svg;
    } finally {
      // Mermaid can leave its scratch nodes behind, especially when it throws.
      document.getElementById(id)?.remove();
      document.getElementById(`d${id}`)?.remove();
    }
  });
  queue = job.catch(() => undefined);
  return job;
}

/** A diagram error, trimmed to what a reader can act on. */
export function diagramError(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unknown error';
  return raw.replace(/\s+at\s.+$/s, '').trim().slice(0, 600) || 'The diagram source could not be parsed.';
}

/**
 * Mermaid scales every drawing down to the column. A wide one — a sequence
 * with six participants — would shrink its text to a size nobody can read, so
 * past a quarter's reduction it is shown at full size and scrolls sideways,
 * the way a long code line does. Returns whether it scrolls.
 */
export function fitOrScroll(canvas: HTMLElement): boolean {
  const svg = canvas.querySelector('svg');
  const natural = svg?.viewBox?.baseVal?.width;
  if (!svg || !natural) return false;
  const css = getComputedStyle(canvas);
  const room = canvas.clientWidth - parseFloat(css.paddingLeft || '0') - parseFloat(css.paddingRight || '0');
  if (room > 0 && natural / room > 1.35) {
    svg.style.maxWidth = 'none';
    svg.style.width = `${natural}px`;
    canvas.dataset.scroll = '';
    return true;
  }
  svg.style.width = '';
  svg.style.maxWidth = `${natural}px`;
  delete canvas.dataset.scroll;
  return false;
}
