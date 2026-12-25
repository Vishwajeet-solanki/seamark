import type { DiagramLayout, PageExport, SpeechScript } from '@/shared/reader-types';

import { diagramConfig, diagramKey, renderDiagram } from './mermaid';

/**
 * The page, handed to the app for things done outside the WebView: a copy
 * for printing to PDF, and the paragraphs to read aloud.
 */

/** Each diagram figure's Mermaid source (registered by the Diagram component). */
export const diagramSources = new WeakMap<Element, string>();

function collectCss(): string {
  const out: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) out.push(rule.cssText);
    } catch {
      // a stylesheet the page may not read
    }
  }
  return out.join('\n');
}

/**
 * A copy of the document for paper: every diagram drawn (including ones never
 * scrolled to) in light colours, folded answers open, buttons and navigation
 * left out, with the page's stylesheets.
 */
export async function exportPage(article: HTMLElement, layout: DiagramLayout): Promise<PageExport> {
  const figures = Array.from(article.querySelectorAll('figure.diagram'));
  // Mermaid measures labels where it draws: a hidden area as wide as the column, with the page's CSS.
  const scratch = document.createElement('div');
  scratch.style.cssText = `position:absolute;left:-20000px;top:0;width:${Math.max(320, article.clientWidth)}px;visibility:hidden;`;
  article.appendChild(scratch);
  const drawings: (string | null)[] = [];
  try {
    for (const figure of figures) {
      const source = diagramSources.get(figure);
      if (!source) {
        drawings.push(null);
        continue;
      }
      try {
        drawings.push(await renderDiagram(source, diagramKey('light', layout), diagramConfig('light', layout), scratch));
      } catch {
        drawings.push(null);
      }
    }
  } finally {
    scratch.remove();
  }

  const copy = article.cloneNode(true) as HTMLElement;
  // The copy has checklist boxes as they were first drawn; ticks made since are only on the live ones.
  const boxes = article.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
  copy.querySelectorAll('input[type="checkbox"]').forEach((box, i) => box.toggleAttribute('checked', !!boxes[i]?.checked));
  // Tags are buttons in the app; on paper they are just tags.
  copy.querySelectorAll('button.doc-tag').forEach((button) => {
    const tag = document.createElement('span');
    tag.className = 'doc-tag';
    tag.textContent = button.textContent;
    button.replaceWith(tag);
  });
  copy.querySelectorAll('button, .smk-selbar, .doc-nav, .doc-links, .table-expand').forEach((el) => el.remove());
  copy.querySelectorAll('details').forEach((d) => d.setAttribute('open', ''));
  copy.querySelectorAll('img').forEach((img) => img.removeAttribute('loading'));
  copy.querySelectorAll('.smk-speaking').forEach((el) => el.classList.remove('smk-speaking'));
  copy.querySelectorAll('figure.diagram').forEach((figure, i) => {
    const canvas = figure.querySelector<HTMLElement>('.diagram-canvas');
    const drawing = drawings[i];
    if (canvas && drawing) canvas.innerHTML = drawing;
    figure.removeAttribute('data-scroll');
    canvas?.removeAttribute('data-scroll');
    const svg = canvas?.querySelector('svg');
    if (svg) svg.setAttribute('style', 'max-width:100%;height:auto;');
  });

  return { html: copy.outerHTML, css: collectCss(), lang: document.documentElement.lang || 'en' };
}

// ── reading aloud ─────────────────────────────────────────────────────────

/** Not read aloud: code, diagrams, maths, controls, footnote markers. */
const SPEECH_SKIP =
  'script, style, button, pre, .code, .diagram, .katex, .doc-nav, .doc-links, .doc-meta, .smk-selbar, .table-expand, sup, .sr-only, .no-find';

/** What is read as one piece. */
const SPEECH_BLOCK = 'p, li, h1, h2, h3, h4, h5, h6, td, th, dt, dd, figcaption, summary, caption, blockquote, .doc-lede';

let targets: HTMLElement[] = [];

/** The document's paragraphs (headings, list items, cells…) in reading order, and where the reader is. */
export function speechScript(article: HTMLElement): Omit<SpeechScript, 'lang'> {
  const texts = new Map<HTMLElement, string>();
  const order: HTMLElement[] = [];
  const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || !node.nodeValue?.trim()) return NodeFilter.FILTER_REJECT;
      if (parent.closest(SPEECH_SKIP)) return NodeFilter.FILTER_REJECT;
      // A folded answer stays folded: only its "Show answer" line is read.
      if (parent.closest('details:not([open])') && !parent.closest('summary')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const block = (node.parentElement!.closest(SPEECH_BLOCK) as HTMLElement | null) ?? article;
    if (!texts.has(block)) order.push(block);
    texts.set(block, `${texts.get(block) ?? ''}${node.nodeValue}`);
  }

  const blocks: string[] = [];
  targets = [];
  for (const el of order) {
    const text = (texts.get(el) ?? '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    blocks.push(text);
    targets.push(el);
  }
  // Start with the first paragraph still on screen.
  const start = Math.max(
    0,
    targets.findIndex((el) => el.getBoundingClientRect().bottom > 4),
  );
  return { blocks, start };
}

/** Marks the paragraph being read (-1: none), scrolling it into view when it leaves the screen. */
export function markSpeaking(index: number) {
  for (const el of Array.from(document.querySelectorAll('.smk-speaking'))) el.classList.remove('smk-speaking');
  const el = targets[index];
  if (!el) return;
  el.classList.add('smk-speaking');
  const box = el.getBoundingClientRect();
  const height = window.innerHeight || 800;
  if (box.top < 0 || box.bottom > height * 0.8) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
