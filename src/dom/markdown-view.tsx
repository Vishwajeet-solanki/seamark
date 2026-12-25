'use dom';

import './markdown/katex.css';
import './markdown/styles.css';

import { IS_DOM, useDOMImperativeHandle } from 'expo/dom';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type Ref,
} from 'react';

import type { HighlightColor, HighlightMark, TextQuote } from '@/shared/annotations';
import type { Embeds } from '@/shared/embeds';
import { hasLeadingH1, splitFrontmatter } from '@/shared/frontmatter';
import { detectLanguage, languageTag } from '@/shared/language';
import { PALETTES } from '@/shared/palettes';
import type { MarkdownViewRef } from '@/shared/reader-ref';
import type {
  AnnotateRequest,
  CardFace,
  DiagramPayload,
  DocNav,
  FindResult,
  ImagePayload,
  MarginChoice,
  NavLink,
  OutlineItem,
  PageExport,
  ProgressInfo,
  ReaderSettings,
  RestorePoint,
  SpeechScript,
  TablePayload,
  ViewMode,
} from '@/shared/reader-types';

import { Annotator } from './markdown/annotate';
import { Article } from './markdown/components/article';
import { DocFooter, DocHeader, DocLinks } from './markdown/components/doc-header';
import { PageBoundary } from './markdown/components/page-boundary';
import { SelectionBar } from './markdown/components/selection-bar';
import { SourceView } from './markdown/components/source-view';
import { ReaderContext, TaskContext, type ReaderContextValue, type TaskContextValue } from './markdown/context';
import { Finder } from './markdown/find';
import { injectKatexFonts } from './markdown/katex-fonts';
import { exportPage, markSpeaking, speechScript } from './markdown/page-tools';
import {
  anchorTarget,
  elementHost,
  readProgress,
  restoreTarget,
  revealInDetails,
  windowHost,
  type ScrollHost,
} from './markdown/scroll';

export interface MarkdownViewProps {
  markdown: string;
  /** Identifies the document; a new id restores the reading position again. */
  docId: string;
  settings: ReaderSettings;
  assets?: Record<string, string> | null;
  embeds?: Embeds | null;
  restore?: RestorePoint | null;
  nav?: DocNav | null;
  /** Documents linking here ("Linked from"). */
  backlinks?: NavLink[] | null;
  /** Whether selections can become highlights and notes (library documents). */
  annotatable?: boolean;
  mode?: ViewMode;
  card?: CardFace | null;
  ref?: Ref<MarkdownViewRef>;
  dom?: import('expo/dom').DOMProps;
  onReady?: () => Promise<void>;
  onOutline?: (items: OutlineItem[]) => Promise<void>;
  onProgress?: (progress: ProgressInfo) => Promise<void>;
  onLink?: (href: string, from: string | null) => Promise<void>;
  onToggleTask?: (line: number, checked: boolean) => Promise<void>;
  onOpenDiagram?: (payload: DiagramPayload) => Promise<void>;
  onOpenImage?: (payload: ImagePayload) => Promise<void>;
  onOpenTable?: (payload: TablePayload) => Promise<void>;
  onOpenDoc?: (path: string) => Promise<void>;
  onTag?: (tag: string) => Promise<void>;
  onCopy?: (text: string) => Promise<void>;
  onFind?: (result: FindResult) => Promise<void>;
  onNavigate?: (path: string) => Promise<void>;
  /** Selected text → a new highlight (and maybe a note). */
  onAnnotate?: (request: AnnotateRequest) => Promise<void>;
  onRemoveHighlights?: (ids: string[]) => Promise<void>;
  /** A highlight was tapped. */
  onOpenHighlight?: (id: string) => Promise<void>;
  /** Highlights whose words are no longer in the document. */
  onAnnotations?: (state: { missing: string[] }) => Promise<void>;
  onExport?: (requestId: string, page: PageExport | null, error: string | null) => Promise<void>;
  onSpeech?: (requestId: string, script: SpeechScript | null) => Promise<void>;
  /** Something failed while the page started or drew the document (`fatal`: nothing useful is showing). */
  onError?: (message: string, fatal: boolean) => Promise<void>;
}

const MARGINS: Record<MarginChoice, string> = { compact: '14px', normal: '20px', roomy: '28px' };

/**
 * Errors raised in the WebView before the page has reported ready: a script
 * that failed to load, a crash while starting. They go to the app, which shows
 * them (with the plain text) instead of a spinner that never ends. Errors after
 * that are the components' own business (a broken diagram says so in place).
 */
const startup: { ready: boolean; report: ((message: string) => void) | null; pending: string[] } = {
  ready: false,
  report: null,
  pending: [],
};

function startupError(message: string) {
  if (startup.ready || !message || /ResizeObserver loop/i.test(message)) return;
  if (startup.report) startup.report(message);
  else if (startup.pending.length < 5) startup.pending.push(message);
}

if (IS_DOM && typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    startupError(event.error instanceof Error ? `${event.error.name}: ${event.error.message}` : event.message);
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason: unknown = event.reason;
    startupError(reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason));
  });
}

/** Calls a native action without letting a failed bridge call surface as an unhandled rejection. */
function send<A extends unknown[]>(fn: ((...args: A) => Promise<void>) | undefined, ...args: A) {
  try {
    fn?.(...args)?.catch?.(() => {});
  } catch {
    // The native side went away (screen closing); nothing to do.
  }
}

/**
 * Seamark's reader: renders one Markdown document — Mermaid, code, maths,
 * callouts — and reports outline and progress back to the native screen.
 * Runs in a WebView on iOS and Android (a DOM component) and inline on web.
 */
export default function MarkdownView(props: MarkdownViewProps) {
  const { markdown, docId, settings, assets, embeds, restore, nav, backlinks, annotatable = false, mode = 'rendered', card, ref } = props;

  // Native actions may be re-created on every prop update; always call the latest.
  const actions = useRef(props);
  useLayoutEffect(() => {
    actions.current = props;
  });

  const rootRef = useRef<HTMLDivElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const hostRef = useRef<ScrollHost | null>(null);
  const headingsRef = useRef<HTMLElement[]>([]);
  const userMovedRef = useRef(false);
  const native = IS_DOM;

  // Startup errors (see `startup`) go to the app from the first commit on.
  useLayoutEffect(() => {
    startup.report = (message) => send(actions.current.onError, message, false);
    for (const message of startup.pending.splice(0)) startup.report(message);
    return () => {
      startup.report = null;
    };
  }, []);

  const { frontmatter, body } = useMemo(() => splitFrontmatter(markdown ?? ''), [markdown]);
  const leadingH1 = useMemo(() => hasLeadingH1(body), [body]);
  // As the document says, else as it reads: it picks the voice, the hyphenation and the CJK glyphs.
  const language = useMemo(
    () => languageTag(frontmatter?.raw.lang ?? frontmatter?.raw.language) ?? detectLanguage(card ? `${card.front}\n${card.back}` : body),
    [frontmatter, body, card],
  );
  const lang = language ?? 'en';

  const [finder] = useState(() => new Finder([articleRef, rootRef], hostRef));
  const [annotator] = useState(() => new Annotator(articleRef));
  const annotating = annotatable && mode === 'rendered';
  // Checklist items ticked since the page got `markdown` (see "checklists" below).
  const [ticked, setTicked] = useState<{ markdown: string; lines: Record<number, boolean> } | null>(null);

  // ── page setup ────────────────────────────────────────────────────────
  useLayoutEffect(() => {
    hostRef.current = native ? windowHost() : rootRef.current ? elementHost(rootRef.current) : null;
    // KaTeX's fonts ship in public/fonts: next to the page in an embedded (file:) build,
    // at the server root in development and on the web.
    injectKatexFonts(location.protocol === 'file:' ? new URL('fonts/', document.baseURI).href : '/fonts/');
  }, [native]);

  useLayoutEffect(() => {
    if (!native) return;
    const p = PALETTES[settings.theme];
    const html = document.documentElement;
    html.style.background = p.bg;
    html.style.colorScheme = p.isDark ? 'dark' : 'light';
    html.lang = lang;
    document.body.style.margin = '0';
    document.body.style.background = p.bg;
  }, [native, settings.theme, lang]);

  useEffect(() => {
    const moved = () => {
      userMovedRef.current = true;
    };
    window.addEventListener('touchstart', moved, { passive: true });
    window.addEventListener('wheel', moved, { passive: true });
    window.addEventListener('keydown', moved);
    return () => {
      window.removeEventListener('touchstart', moved);
      window.removeEventListener('wheel', moved);
      window.removeEventListener('keydown', moved);
    };
  }, []);

  // ── outline ───────────────────────────────────────────────────────────
  const collectOutline = useCallback(() => {
    const root = articleRef.current;
    const headings = root ? Array.from(root.querySelectorAll<HTMLElement>('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]')) : [];
    headingsRef.current = headings;
    const outline: OutlineItem[] = headings
      .filter((h) => Number(h.tagName[1]) <= 4)
      .map((h) => ({ id: h.id, text: (h.textContent ?? '').trim(), level: Number(h.tagName[1]) }));
    send(actions.current.onOutline, outline);
  }, []);

  useEffect(() => {
    collectOutline();
  }, [body, settings.foldAnswers, mode, collectOutline]);

  // ── progress ──────────────────────────────────────────────────────────
  const emitProgress = useCallback(() => {
    const host = hostRef.current;
    if (host) send(actions.current.onProgress, readProgress(host, headingsRef.current));
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let last = 0;
    let trailing: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      const now = Date.now();
      clearTimeout(trailing);
      trailing = setTimeout(emitProgress, 220);
      if (now - last >= 250) {
        last = now;
        emitProgress();
      }
    };
    const off = host.listen(onScroll);
    return () => {
      off();
      clearTimeout(trailing);
    };
  }, [emitProgress]);

  // ── restore & ready ───────────────────────────────────────────────────
  useEffect(() => {
    const host = hostRef.current;
    const article = articleRef.current;
    userMovedRef.current = false;
    const apply = () => {
      if (!host) return;
      const y = restoreTarget(host, restore);
      if (y != null) host.to(y);
    };
    apply();
    // Diagrams and highlighted code above the saved spot change the page height
    // as they load; keep the spot in view until the reader takes over.
    const started = Date.now();
    let ro: ResizeObserver | null = null;
    if (article && restore && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        if (!userMovedRef.current && Date.now() - started < 3000) apply();
      });
      ro.observe(article);
    }
    const stop = setTimeout(() => ro?.disconnect(), 3200);
    const frame = requestAnimationFrame(() => {
      startup.ready = true;
      send(actions.current.onReady);
      emitProgress();
    });
    return () => {
      ro?.disconnect();
      clearTimeout(stop);
      cancelAnimationFrame(frame);
    };
    // Restore once per document, not whenever the saved position updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId]);

  // ── highlights and notes ──────────────────────────────────────────────
  const lastMissing = useRef('');
  const reportMissing = useCallback((missing: string[]) => {
    const key = missing.join(',');
    if (key === lastMissing.current) return;
    lastMissing.current = key;
    send(actions.current.onAnnotations, { missing });
  }, []);

  // Code colouring, diagrams and unfolding answers replace parts of the page: re-anchor after them.
  // Back from the source view the article itself is new, so the highlights anchor to it at once.
  useEffect(() => {
    const article = articleRef.current;
    if (!article) return;
    if (annotator.count) reportMissing(annotator.refresh());
    if (typeof MutationObserver === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const mo = new MutationObserver(() => {
      if (!annotator.count) return;
      clearTimeout(timer);
      timer = setTimeout(() => reportMissing(annotator.refresh()), 200);
    });
    mo.observe(article, { childList: true, subtree: true, characterData: true });
    return () => {
      mo.disconnect();
      clearTimeout(timer);
    };
  }, [annotator, mode, reportMissing]);

  const [selection, setSelection] = useState<{ quote: TextQuote; overlapping: string[] } | null>(null);
  useEffect(() => {
    if (!annotating) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onChange = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const sel = document.getSelection();
        const quote = annotator.quoteFromSelection(sel);
        setSelection(quote ? { quote, overlapping: annotator.overlapping(sel) } : null);
      }, 150);
    };
    document.addEventListener('selectionchange', onChange);
    return () => {
      document.removeEventListener('selectionchange', onChange);
      clearTimeout(timer);
    };
  }, [annotating, annotator]);
  const shownSelection = annotating ? selection : null;

  const endSelection = () => {
    document.getSelection()?.removeAllRanges();
    setSelection(null);
  };
  const annotate = (color: HighlightColor, withNote: boolean) => {
    if (!shownSelection) return;
    send(actions.current.onAnnotate, { quote: shownSelection.quote, color, withNote });
    endSelection();
  };
  const removeSelected = () => {
    if (shownSelection?.overlapping.length) send(actions.current.onRemoveHighlights, shownSelection.overlapping);
    endSelection();
  };

  // ── commands from native ──────────────────────────────────────────────
  // A jump requested while the page is hidden (another screen in front of it, on the web)
  // would measure zeros; it waits until the page is visible again.
  const pendingJump = useRef<HTMLElement | null>(null);
  const isVisible = useCallback(() => {
    const root = rootRef.current;
    return !!root && root.getClientRects().length > 0 && (hostRef.current?.viewport() ?? 0) > 0;
  }, []);

  const scrollToElement = useCallback(
    (el: HTMLElement) => {
      const host = hostRef.current;
      if (!host) return;
      if (!isVisible()) {
        pendingJump.current = el;
        return;
      }
      revealInDetails(el);
      host.to(host.offsetOf(el) - 8, true);
    },
    [isVisible],
  );

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const target = pendingJump.current;
      if (target && isVisible()) {
        pendingJump.current = null;
        scrollToElement(target);
      }
    });
    ro.observe(root);
    return () => ro.disconnect();
  }, [isVisible, scrollToElement]);

  const layout = settings.diagramLayout;
  useDOMImperativeHandle(
    ref as Ref<MarkdownViewRef>,
    () => ({
      scrollToId(id) {
        const el = anchorTarget(String(id));
        if (el) scrollToElement(el);
      },
      scrollToFraction(fraction) {
        const host = hostRef.current;
        if (host) host.to(Math.min(1, Math.max(0, Number(fraction))) * host.max(), true);
      },
      find(query) {
        const q = String(query ?? '');
        send(actions.current.onFind, { query: q, ...finder.find(q) });
      },
      findStep(direction) {
        send(actions.current.onFind, { query: '', ...finder.step(Number(direction)) });
      },
      clearFind() {
        finder.clear();
        send(actions.current.onFind, { query: '', count: 0, index: -1 });
      },
      setHighlights(marks) {
        const list = Array.isArray(marks) ? (marks as unknown as HighlightMark[]) : [];
        reportMissing(annotator.set(list));
      },
      scrollToHighlight(id) {
        const key = String(id);
        const range = annotator.rangeOf(key);
        const host = hostRef.current;
        if (!range || !host) return;
        revealInDetails(range.startContainer.parentElement);
        const box = range.getBoundingClientRect();
        host.to(host.top() + (box.top - host.clientTop()) - host.viewport() * 0.3, true);
        annotator.flash(key);
      },
      clearSelection() {
        document.getSelection()?.removeAllRanges();
      },
      clearTicks() {
        setTicked(null);
      },
      exportPage(requestId) {
        const id = String(requestId);
        const article = articleRef.current;
        if (!article) {
          send(actions.current.onExport, id, null, 'Switch back to the document view first.');
          return;
        }
        exportPage(article, layout).then(
          (page) => send(actions.current.onExport, id, page, null),
          (err: unknown) => send(actions.current.onExport, id, null, err instanceof Error ? err.message : String(err)),
        );
      },
      speechScript(requestId) {
        const article = articleRef.current;
        send(actions.current.onSpeech, String(requestId), article ? { ...speechScript(article), lang: language } : null);
      },
      speakAt(index) {
        markSpeaking(Number(index));
      },
    }),
    [finder, annotator, scrollToElement, reportMissing, layout, language],
  );

  // ── clicks: links, images, highlights ─────────────────────────────────
  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    const link = target.closest('a');
    if (link) {
      const href = link.getAttribute('href') ?? '';
      event.preventDefault();
      if (!href) return;
      if (href.startsWith('tag:')) {
        if (native) send(actions.current.onTag, link.textContent?.replace(/^#/, '') ?? '');
        return;
      }
      // Links inside an embedded note lead from that note.
      const from = link.closest('[data-from]')?.getAttribute('data-from') ?? null;
      if (href.startsWith('#') && !from) {
        const el = anchorTarget(href.slice(1));
        if (el) scrollToElement(el);
        return;
      }
      send(actions.current.onLink, href, from);
      return;
    }
    const img = target.closest('img');
    if (img && !target.closest('.diagram')) {
      send(actions.current.onOpenImage, { src: img.getAttribute('src') ?? '', alt: img.getAttribute('alt') ?? '' });
      return;
    }
    if (annotating && !target.closest('button, summary, input') && document.getSelection()?.isCollapsed !== false) {
      const id = annotator.hitTest(event.clientX, event.clientY);
      if (id) send(actions.current.onOpenHighlight, id);
    }
  };

  // ── context for the Markdown components ───────────────────────────────
  const relayout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const context = useMemo<ReaderContextValue>(
    () => ({
      theme: settings.theme,
      diagramLayout: settings.diagramLayout,
      foldAnswers: settings.foldAnswers,
      assets: assets ?? {},
      embeds: embeds ?? {},
      copy: (text) => send(actions.current.onCopy, text),
      expandDiagram: (payload) => send(actions.current.onOpenDiagram, payload),
      expandTable: (payload) => send(actions.current.onOpenTable, payload),
      diagramDrawn: () => {
        clearTimeout(relayout.current);
        relayout.current = setTimeout(() => {
          const result = finder.refresh();
          if (result.count) send(actions.current.onFind, { query: '', ...result });
          emitProgress();
        }, 120);
      },
    }),
    [settings.theme, settings.diagramLayout, settings.foldAnswers, assets, embeds, finder, emitProgress],
  );

  // ── checklists ────────────────────────────────────────────────────────
  // A tick shows at once and is saved by the app. The page keeps its own note of it, rather than
  // getting the whole document back for one character.
  const linesBefore = useMemo(() => (markdown ?? '').split('\n').length - body.split('\n').length, [markdown, body]);
  const tasks = useMemo<TaskContextValue | null>(() => {
    if (!annotatable) return null;
    const changed = ticked?.markdown === markdown ? ticked.lines : {};
    return {
      changed,
      toggle: (line, checked) => {
        setTicked((t) => ({ markdown, lines: { ...(t?.markdown === markdown ? t.lines : {}), [line]: checked } }));
        send(actions.current.onToggleTask, line + linesBefore, checked);
      },
    };
  }, [annotatable, ticked, markdown, linesBefore]);

  // ── flashcards ────────────────────────────────────────────────────────
  const answerRef = useRef<HTMLDivElement>(null);
  const cardKey = card?.key;
  const revealed = !!card?.revealed;
  useLayoutEffect(() => {
    if (cardKey !== undefined) hostRef.current?.to(0);
  }, [cardKey]);
  useEffect(() => {
    const host = hostRef.current;
    const answer = answerRef.current;
    if (!revealed || !host || !answer) return;
    // A long question leaves its answer below the screen: bring its beginning up.
    const at = host.offsetOf(answer);
    if (at > host.top() + host.viewport() * 0.6) host.to(at - 24, true);
  }, [revealed, cardKey]);

  const style = {
    '--fs': `${settings.fontSize}px`,
    '--lh': String(settings.lineHeight),
    '--pad': MARGINS[settings.margins] ?? MARGINS.normal,
  } as CSSProperties;

  return (
    <ReaderContext value={context}>
      <div
        ref={rootRef}
        className="smk"
        lang={lang}
        data-theme={settings.theme}
        data-font={settings.font}
        data-host={native ? 'native' : 'web'}
        data-wrap={settings.codeWrap ? '' : undefined}
        data-justify={settings.justify ? '' : undefined}
        style={style}
        onClick={onClick}>
        <PageBoundary onError={(message) => send(actions.current.onError, message, true)}>
          {card ? (
            <div className="smk-article smk-card">
              <p className="smk-card-prompt">{card.prompt}</p>
              <Article key={card.key} markdown={card.front} foldAnswers={false} embedded />
              {card.revealed ? (
                <div ref={answerRef} className="smk-card-answer">
                  <Article markdown={card.back} foldAnswers={false} embedded />
                </div>
              ) : null}
            </div>
          ) : mode === 'source' ? (
            <div className="smk-article">
              <SourceView markdown={markdown ?? ''} />
            </div>
          ) : (
            <article ref={articleRef} className="smk-article">
              {frontmatter ? (
                <DocHeader
                  frontmatter={frontmatter}
                  showTitle={!leadingH1}
                  showMeta={settings.showInfo}
                  onTag={native ? (tag) => send(actions.current.onTag, tag) : null}
                />
              ) : null}
              <TaskContext value={tasks}>
                <Article markdown={body} foldAnswers={settings.foldAnswers} />
              </TaskContext>
              <DocLinks backlinks={backlinks} onOpen={(path) => send(actions.current.onOpenDoc, path)} />
              <DocFooter nav={nav} onNavigate={(path) => send(actions.current.onNavigate, path)} />
            </article>
          )}
        </PageBoundary>
        {shownSelection ? (
          <SelectionBar
            onColor={(color) => annotate(color, false)}
            onNote={() => annotate('yellow', true)}
            onRemove={shownSelection.overlapping.length ? removeSelected : null}
          />
        ) : null}
      </div>
    </ReaderContext>
  );
}
