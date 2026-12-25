// @vitest-environment happy-dom
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MarkdownView from '@/dom/markdown-view';
import type { HighlightMark } from '@/shared/annotations';
import type { BridgeValue, MarkdownViewRef } from '@/shared/reader-ref';
import type { ReaderSettings, ViewMode } from '@/shared/reader-types';

// The page as it runs inside the app's WebView: a DOM component, with its ref handle.
vi.mock('expo/dom', async () => {
  const React = await import('react');
  return { IS_DOM: true, useDOMImperativeHandle: React.useImperativeHandle };
});

/** The CSS Custom Highlight API (not in happy-dom): records what the page paints. */
class FakeHighlight {
  readonly ranges: Range[];
  constructor(...ranges: Range[]) {
    this.ranges = ranges;
  }
}

const SETTINGS: ReaderSettings = {
  theme: 'light',
  font: 'sans',
  fontSize: 17,
  lineHeight: 1.6,
  margins: 'normal',
  justify: false,
  codeWrap: false,
  diagramLayout: 'classic',
  foldAnswers: true,
  showInfo: true,
};

const MARKDOWN = '# Caching\n\nA cache miss goes to the database, and the answer is kept for next time.';
const MARK: HighlightMark = {
  id: 'h1',
  exact: 'cache miss',
  prefix: 'CachingA ',
  suffix: ' goes to the database',
  start: 'CachingA '.length,
  color: 'yellow',
  hasNote: false,
};

let container: HTMLDivElement;
let root: Root;
const registry = new Map<string, FakeHighlight>();

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('CSS', { highlights: registry });
  vi.stubGlobal('Highlight', FakeHighlight);
  registry.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

/** The words the yellow highlight paints, if its Range is still on the page. */
function paintedYellow(): string | null {
  const range = registry.get('smk-hl-yellow')?.ranges[0];
  return range && range.startContainer.isConnected ? range.toString() : null;
}

describe('highlights in the reader', () => {
  it('are painted on the page, and come back after the Markdown source view', async () => {
    const ref = createRef<MarkdownViewRef>();
    const show = (mode: ViewMode) =>
      act(async () => root.render(<MarkdownView ref={ref} markdown={MARKDOWN} docId="Notes/caching.md" settings={SETTINGS} annotatable mode={mode} />));

    await show('rendered');
    act(() => ref.current!.setHighlights([MARK] as unknown as BridgeValue));
    expect(paintedYellow()).toBe('cache miss');

    await show('source');
    await show('rendered');
    expect(paintedYellow()).toBe('cache miss');
  });
});
