import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import type { SFSymbol } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';

import { showActions } from '@/components/action-sheet';
import type { IconName } from '@/components/icon';
import { FindBar } from '@/components/reader/find-bar';
import { PaneHeader } from '@/components/reader/pane-header';
import { ReaderSurface, type ReaderEvents } from '@/components/reader/reader-surface';
import { ReaderTitle } from '@/components/reader/reader-title';
import { SpeechBar } from '@/components/reader/speech-bar';
import { WebReaderActions } from '@/components/reader/web-actions';
import { TOOLBAR_ICONS } from '@/components/toolbar-icons';
import { useEvent } from '@/hooks/use-event';
import { loadImageAssets, remoteImageAssets } from '@/lib/assets';
import {
  addHighlight,
  deleteHighlight,
  getReading,
  getSource,
  highlightsFor,
  isFavorite,
  linkingDocs,
  markOpened,
  saveReading,
} from '@/lib/db';
import { shareFile, shareText, toggleFavorite } from '@/lib/doc-actions';
import { isLibraryPath, loadDocument, urlOfPath, type LoadedDocument } from '@/lib/documents';
import { tickTask } from '@/lib/editing';
import { loadEmbeds } from '@/lib/embeds';
import { destinationOf, openExternal } from '@/lib/follow-link';
import { bookNav } from '@/lib/library';
import { updateFromSource } from '@/lib/library-actions';
import { makePdf, sharePdf } from '@/lib/print';
import { countCards } from '@/lib/study';
import { toMark, type Highlight } from '@/shared/annotations';
import { backlinkKeys } from '@/shared/doc-links';
import type { Embeds } from '@/shared/embeds';
import { rawUrlFor } from '@/shared/github';
import { dirname } from '@/shared/paths';
import type { BridgeValue, MarkdownViewRef } from '@/shared/reader-ref';
import type { DocNav, NavLink, PageExport, ProgressInfo, ReaderSettings, RestorePoint, SpeechScript } from '@/shared/reader-types';
import { useBusy } from '@/stores/busy';
import { useLibrary } from '@/stores/library';
import { useReaderSession } from '@/stores/reader-session';
import { useSettings } from '@/stores/settings';
import { attachSpeechMarker, useSpeech } from '@/stores/speech';
import { useSplitView } from '@/stores/split-view';
import { toast } from '@/stores/toast';
import { readerChrome, useReaderTheme } from '@/theme/chrome';

const ios = process.env.EXPO_OS === 'ios';
const native = Platform.OS !== 'web';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Previous / next in the document's book and the documents linking to it, as
 * JSON. `version` (the library's change counter) is an argument so library
 * changes re-read it: see "Reading the library during render" in src/lib/library.ts.
 */
function readNeighbourhood(path: string, inLibrary: boolean, title: string, _version: number): string {
  if (!inLibrary) return JSON.stringify({ nav: null, backlinks: null });
  let backlinks: NavLink[] = [];
  try {
    backlinks = linkingDocs(backlinkKeys(path, title), path);
  } catch {
    // an index from before links were recorded
  }
  return JSON.stringify({ nav: bookNav(path), backlinks: backlinks.length ? backlinks : null });
}

/** The document's highlights; `notesVersion` changes whenever any are added, edited or removed. */
function readHighlights(path: string, inLibrary: boolean, _notesVersion: number): Highlight[] {
  return inLibrary && native ? highlightsFor(path) : [];
}

/** Whether the document came from a link (and so can be checked for updates). */
function readFromLink(path: string, inLibrary: boolean, _version: number): boolean {
  return inLibrary && native && getSource(path)?.kind === 'url';
}

/** Flashcards in the document: its questions and (when they are studied) its highlights. */
function readCards(path: string, inLibrary: boolean, withHighlights: boolean, _version: number, _notesVersion: number): number {
  return inLibrary && native ? countCards(path, withHighlights) : 0;
}

interface MenuItem {
  key: string;
  label: string;
  icon: IconName;
  sf: SFSymbol;
  hidden?: boolean;
  onPress: () => void;
}

export interface ReaderViewProps {
  path: string;
  anchor?: string;
  q?: string;
  /** The highlight to open at. */
  highlight?: string;
  /** In the library's reading pane (two-pane layout) rather than a screen of its own. */
  embedded?: boolean;
}

/**
 * The reader: one document, its toolbar and menus, find, read-aloud, and the
 * ways out when the page can't be drawn. A screen of its own (`/read`), or
 * the right-hand pane beside the library on wide screens.
 */
export function ReaderView({ path, anchor, q, highlight, embedded = false }: ReaderViewProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useReaderTheme();
  const chrome = readerChrome(theme);
  const prefs = useSettings(
    useShallow((s) => ({
      font: s.font,
      fontSize: s.fontSize,
      lineHeight: s.lineHeight,
      margins: s.margins,
      justify: s.justify,
      codeWrap: s.codeWrap,
      diagramLayout: s.diagramLayout,
      foldAnswers: s.foldAnswers,
      showInfo: s.showInfo,
      keepAwake: s.keepAwake,
    })),
  );
  const settings = useMemo<ReaderSettings>(
    () => ({
      theme,
      font: prefs.font,
      fontSize: prefs.fontSize,
      lineHeight: prefs.lineHeight,
      margins: prefs.margins,
      justify: prefs.justify,
      codeWrap: prefs.codeWrap,
      diagramLayout: prefs.diagramLayout,
      foldAnswers: prefs.foldAnswers,
      showInfo: prefs.showInfo,
    }),
    [theme, prefs.font, prefs.fontSize, prefs.lineHeight, prefs.margins, prefs.justify, prefs.codeWrap, prefs.diagramLayout, prefs.foldAnswers, prefs.showInfo],
  );

  const viewRef = useRef<MarkdownViewRef>(null);
  const [doc, setDoc] = useState<LoadedDocument | null>(null);
  const [assets, setAssets] = useState<Record<string, string> | null>(null);
  const [embeds, setEmbeds] = useState<Embeds | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [favourite, setFavourite] = useState(false);
  // When the page doesn't come up: what it reported, whether it gave up, and the ways out.
  const [trouble, setTrouble] = useState<{ messages: string[]; fatal: boolean }>({ messages: [], fatal: false });
  const [stalled, setStalled] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [plain, setPlain] = useState(false);
  const mode = useReaderSession((s) => (s.focused === path ? s.mode : 'rendered'));
  const find = useReaderSession((s) => s.find);
  const scrollRequest = useReaderSession((s) => s.scrollRequest);
  const notesVersion = useReaderSession((s) => s.notesVersion);
  const version = useLibrary((s) => s.version);
  const revision = useLibrary((s) => s.revisions[path] ?? 0);
  const speaking = useSpeech((s) => s.path === path && s.status !== 'idle');
  const inLibrary = isLibraryPath(path);

  // Where to open: a highlight (once it is on the page) or a linked #section, else where the reader left off.
  const restore = useMemo<RestorePoint | null>(() => {
    if (highlight) return null;
    if (anchor) return { headingId: anchor };
    if (!inLibrary) return null;
    try {
      const saved = getReading(path);
      if (saved && saved.fraction > 0.01 && saved.fraction < 0.98) {
        return { headingId: saved.heading_id, offset: saved.scroll_offset, fraction: saved.fraction };
      }
    } catch {
      // no saved position
    }
    return null;
  }, [path, anchor, highlight, inLibrary]);

  // ── navigation: its own screens, or the reading pane ─────────────────
  const openDoc = useEvent((target: string, targetAnchor?: string | null) => {
    if (embedded) useSplitView.getState().select(target, { anchor: targetAnchor ?? undefined });
    else router.push({ pathname: '/read', params: targetAnchor ? { path: target, anchor: targetAnchor } : { path: target } });
  });

  // ── checklists ──────────────────────────────────────────────────────
  /** The text in force: what was loaded, with the ticks made since (which the page shows by itself). */
  const currentText = useRef('');
  /** The last reload our own tick asked for: the page has it already, so nothing is loaded again. */
  const ownRevision = useRef(-1);
  /** Hands the page the text with its ticks in, before something draws it afresh. */
  const catchUp = () => setDoc((d) => (d && d.text !== currentText.current ? { ...d, text: currentText.current } : d));

  // ── load ────────────────────────────────────────────────────────────
  // Each document gets its own reader; `revision` reloads it after it was edited or updated.
  useEffect(() => {
    if (revision <= ownRevision.current) return;
    let live = true;
    (async () => {
      try {
        const loaded = await loadDocument(path);
        const webBase = urlOfPath(path);
        const images = loaded.inLibrary
          ? await loadImageAssets(loaded.text, path)
          : webBase
            ? remoteImageAssets(loaded.text, rawUrlFor(webBase))
            : {};
        const notes = loaded.inLibrary && native ? await loadEmbeds(loaded.text, path) : null;
        if (!live) return;
        currentText.current = loaded.text;
        setAssets(images);
        setEmbeds(notes);
        setDoc(loaded);
        if (loaded.inLibrary) {
          markOpened(path);
          setFavourite(isFavorite(path));
        }
        useReaderSession.getState().focus(path, loaded.minutes, loaded.title);
      } catch (err) {
        if (live) setError((err as Error).message);
      }
    })();
    return () => {
      live = false;
    };
  }, [path, revision]);

  // A page that hasn't drawn after a while has failed (a WebView too old for it, a script that
  // didn't load): offer the plain text and the reason, rather than a spinner that never ends.
  useEffect(() => {
    if (!doc || ready || plain) return;
    const timer = setTimeout(() => setStalled(true), 9000);
    return () => clearTimeout(timer);
  }, [doc, ready, plain, attempt]);

  const retry = () => {
    catchUp();
    setTrouble({ messages: [], fatal: false });
    setStalled(false);
    setReady(false);
    setPlain(false);
    setAttempt((n) => n + 1);
  };

  // Book navigation and "Linked from", keyed by their JSON so a library refresh that changes
  // nothing keeps the same objects (new ones would re-send the whole document to the WebView).
  const title = doc?.title ?? '';
  const aroundJson = useMemo(() => readNeighbourhood(path, !!doc?.inLibrary, title, version), [doc?.inLibrary, path, title, version]);
  const around = useMemo(() => JSON.parse(aroundJson) as { nav: DocNav | null; backlinks: NavLink[] | null }, [aroundJson]);
  const fromLink = useMemo(() => readFromLink(path, inLibrary, version), [path, inLibrary, version]);
  const studyHighlights = useSettings((s) => s.studyHighlights);
  const cards = useMemo(
    () => readCards(path, inLibrary, studyHighlights, version, notesVersion),
    [path, inLibrary, studyHighlights, version, notesVersion],
  );

  // ── highlights and notes ────────────────────────────────────────────
  const shownHighlight = useRef(false);
  const highlights = useMemo(() => readHighlights(path, inLibrary, notesVersion), [path, inLibrary, notesVersion]);
  useEffect(() => {
    if (!ready || !doc?.inLibrary) return;
    viewRef.current?.setHighlights(highlights.map(toMark) as unknown as BridgeValue);
    if (highlight && !shownHighlight.current) {
      shownHighlight.current = true;
      viewRef.current?.scrollToHighlight(highlight);
    }
  }, [ready, highlights, highlight, doc?.inLibrary]);

  // ── reading position ────────────────────────────────────────────────
  const pending = useRef<ProgressInfo | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flush = useEvent(() => {
    clearTimeout(saveTimer.current);
    if (pending.current && inLibrary) {
      try {
        saveReading(path, pending.current);
      } catch {
        // best effort
      }
    }
    pending.current = null;
  });

  useFocusEffect(
    useCallback(() => {
      const session = useReaderSession.getState();
      if (doc && session.focused !== path) session.focus(path, doc.minutes, doc.title);
      if (prefs.keepAwake) void activateKeepAwakeAsync('seamark-reader').catch(() => {});
      return () => {
        deactivateKeepAwake('seamark-reader').catch?.(() => {});
        flush();
      };
    }, [doc, path, prefs.keepAwake, flush]),
  );

  // Leaving the document (another one in the pane, the screen closing): save the spot, stop reading aloud.
  const detachMarker = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      flush();
      detachMarker.current?.();
      if (useSpeech.getState().path === path) useSpeech.getState().stop();
    },
    [path, flush],
  );

  useEffect(() => {
    if (!scrollRequest || scrollRequest.path !== path) return;
    if (scrollRequest.kind === 'highlight') viewRef.current?.scrollToHighlight(scrollRequest.id);
    else viewRef.current?.scrollToId(scrollRequest.id);
  }, [scrollRequest, path]);

  const closeFind = useEvent(() => {
    viewRef.current?.clearFind();
    useReaderSession.getState().setFind({ open: false, query: '', count: 0, index: -1 });
  });

  // Android back closes find first.
  useEffect(() => {
    if (!find.open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeFind();
      return true;
    });
    return () => sub.remove();
  }, [find.open, closeFind]);

  // ── requests the page answers (a printable copy, the text to read aloud) ──
  const requests = useRef(new Map<string, (value: unknown, error: string | null) => void>());
  const ask = useEvent(
    <T,>(command: 'exportPage' | 'speechScript', timeout = 60_000): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
        const timer = setTimeout(() => {
          requests.current.delete(id);
          reject(new Error('The page didn’t answer.'));
        }, timeout);
        requests.current.set(id, (value, err) => {
          clearTimeout(timer);
          requests.current.delete(id);
          if (err || value == null) reject(new Error(err ?? 'The page didn’t answer.'));
          else resolve(value as T);
        });
        const view = viewRef.current;
        if (!view) {
          requests.current.get(id)?.(null, 'The document isn’t showing yet.');
          return;
        }
        view[command](id);
      }),
  );
  const answer = (id: string, value: unknown, err: string | null) => requests.current.get(id)?.(value, err);

  // ── events from the renderer ────────────────────────────────────────
  const onReady = useEvent(async () => {
    setReady(true);
    if (q) {
      useReaderSession.getState().setFind({ open: true, query: q });
      viewRef.current?.find(q);
    }
  });

  const onError = useEvent(async (message: string, fatal: boolean) => {
    setTrouble((t) => ({
      messages: t.messages.includes(message) || t.messages.length >= 4 ? t.messages : [...t.messages, message],
      fatal: t.fatal || fatal,
    }));
  });

  const onProgress = useEvent(async (p: ProgressInfo) => {
    useReaderSession.getState().setPosition(path, p.fraction, p.headingId);
    pending.current = p;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, 1200);
  });

  const onLink = useEvent(async (href: string, from: string | null) => {
    const to = destinationOf(href, from ?? path);
    if (to.kind === 'missing') toast(`“${to.name}” isn’t in your library.`, 'error');
    else if (to.kind === 'external') await openExternal(to.url, chrome);
    else if (to.path === path && to.anchor) viewRef.current?.scrollToId(to.anchor);
    else if (to.path !== path) openDoc(to.path, to.anchor);
  });

  const onToggleTask = useEvent(async (line: number, checked: boolean) => {
    const library = useLibrary.getState();
    void Haptics.selectionAsync().catch(() => {});
    try {
      const outcome = await tickTask(path, () => currentText.current, line, checked);
      if (!outcome.done) {
        toast('This document had changed, so it was loaded again. Please tick that once more.');
        library.docsChanged([path]);
        return;
      }
      currentText.current = outcome.text;
      ownRevision.current = (useLibrary.getState().revisions[path] ?? 0) + 1;
      library.docsChanged([path]);
      if (outcome.linkedError) toast(`Saved in Seamark, but not in your phone folder: ${outcome.linkedError}`, 'error');
    } catch (err) {
      viewRef.current?.clearTicks();
      toast(`Couldn’t save that tick: ${(err as Error).message}`, 'error');
    }
  });

  // Opened at a highlight whose words were edited away since: say so, once.
  const toldLost = useRef(false);
  const onLost = useEvent(() => {
    if (toldLost.current) return;
    toldLost.current = true;
    toast('Those words aren’t in the document any more.');
  });

  const onNavigate = useEvent(async (next: string) => {
    flush();
    if (embedded) useSplitView.getState().select(next);
    else router.replace({ pathname: '/read', params: { path: next } });
  });

  const events = useMemo<ReaderEvents>(
    () => ({
      onReady,
      onProgress,
      onLink,
      onToggleTask,
      onNavigate,
      onError,
      onOutline: async (items) => useReaderSession.getState().setOutline(path, items),
      onOpenDiagram: async (payload) => {
        useReaderSession.getState().showDiagram(payload);
        router.push('/diagram');
      },
      onOpenImage: async (payload) => {
        useReaderSession.getState().showImage(payload);
        router.push('/diagram');
      },
      onOpenTable: async (payload) => {
        useReaderSession.getState().showTable(payload);
        router.push('/diagram');
      },
      onOpenDoc: async (target) => openDoc(target),
      onTag: async (tag) => router.push({ pathname: '/tag', params: { name: tag } }),
      onCopy: async (text) => {
        await Clipboard.setStringAsync(text);
        void Haptics.selectionAsync().catch(() => {});
        toast('Copied to clipboard');
      },
      onFind: async (result) => {
        useReaderSession.getState().setFind({ count: result.count, index: result.index });
      },
      onAnnotate: async ({ quote, color, withNote }) => {
        if (!isLibraryPath(path) || !native) return;
        try {
          const created = addHighlight(path, quote, color);
          useReaderSession.getState().notesChanged();
          void Haptics.selectionAsync().catch(() => {});
          if (withNote) router.push({ pathname: '/note', params: { id: created.id } });
        } catch (err) {
          toast(`Couldn’t save the highlight: ${(err as Error).message}`, 'error');
        }
      },
      onRemoveHighlights: async (ids) => {
        for (const id of ids) deleteHighlight(id);
        useReaderSession.getState().notesChanged();
        toast(ids.length === 1 ? 'Highlight removed' : `${ids.length} highlights removed`);
      },
      onOpenHighlight: async (id) => router.push({ pathname: '/note', params: { id } }),
      onAnnotations: async ({ missing }) => {
        useReaderSession.getState().setMissing(path, missing);
        if (highlight && missing.includes(highlight)) onLost();
      },
      onExport: async (id, page, err) => answer(id, page, err),
      onSpeech: async (id, script) => answer(id, script, script ? null : 'There is nothing to read aloud.'),
    }),
    [onReady, onProgress, onLink, onToggleTask, onNavigate, onError, onLost, openDoc, path, highlight, router],
  );

  // ── actions ─────────────────────────────────────────────────────────
  const openFind = () => useReaderSession.getState().setFind({ open: true });
  const toggleSource = () => {
    catchUp();
    useReaderSession.getState().setMode(mode === 'source' ? 'rendered' : 'source');
  };
  const share = () => {
    if (!doc) return;
    if (doc.inLibrary) void shareFile(path, doc.title);
    else void shareText(doc.title, doc.text);
  };

  const exportPdf = useEvent(async () => {
    if (!doc) return;
    if (mode === 'source') {
      useReaderSession.getState().setMode('rendered');
      await delay(800);
    }
    const busy = useBusy.getState();
    busy.start('Drawing the diagrams…');
    try {
      const page = await ask<PageExport>('exportPage');
      useBusy.getState().update('Making the PDF…');
      const file = await makePdf(page, doc.title, prefs.font);
      useBusy.getState().stop();
      await delay(320);
      await sharePdf(file, doc.title);
    } catch (err) {
      toast(`Couldn’t make a PDF: ${(err as Error).message}`, 'error');
    } finally {
      useBusy.getState().stop();
    }
  });

  const readAloud = useEvent(async () => {
    const speech = useSpeech.getState();
    if (speech.path === path && speech.status !== 'idle') {
      speech.stop();
      return;
    }
    if (mode === 'source') {
      useReaderSession.getState().setMode('rendered');
      await delay(600);
    }
    try {
      const script = await ask<SpeechScript>('speechScript', 15_000);
      if (!script.blocks.length) {
        toast('There is no text to read aloud.');
        return;
      }
      detachMarker.current?.();
      detachMarker.current = attachSpeechMarker((index) => viewRef.current?.speakAt(index));
      void speech.start(path, title, script);
    } catch (err) {
      toast(`Couldn’t read aloud: ${(err as Error).message}`, 'error');
    }
  });

  const menu: MenuItem[] = [
    { key: 'find', label: 'Find in document', icon: 'search', sf: 'magnifyingglass', onPress: openFind },
    {
      key: 'notes',
      label: highlights.length ? `Notes and highlights (${highlights.length})` : 'Notes and highlights',
      icon: 'highlight',
      sf: 'highlighter',
      hidden: !inLibrary || !native,
      onPress: () => router.push('/notes'),
    },
    {
      key: 'study',
      label: cards === 1 ? 'Study its flashcard' : `Study its ${cards} flashcards`,
      icon: 'study',
      sf: 'rectangle.on.rectangle.angled',
      hidden: !cards,
      onPress: () => router.push({ pathname: '/study-session', params: { scope: path } }),
    },
    {
      key: 'speak',
      label: speaking ? 'Stop reading aloud' : 'Read aloud',
      icon: 'speak',
      sf: 'speaker.wave.2',
      hidden: !native,
      onPress: () => void readAloud(),
    },
    {
      key: 'source',
      label: mode === 'source' ? 'View document' : 'View Markdown source',
      icon: 'source',
      sf: mode === 'source' ? 'doc.richtext' : 'chevron.left.forwardslash.chevron.right',
      onPress: toggleSource,
    },
    {
      key: 'edit',
      label: 'Edit',
      icon: 'edit',
      sf: 'pencil.line',
      hidden: !inLibrary || !native,
      onPress: () => router.push({ pathname: '/edit', params: { path } }),
    },
    {
      key: 'favourite',
      label: favourite ? 'Remove from favourites' : 'Add to favourites',
      icon: favourite ? 'starOutline' : 'star',
      sf: favourite ? 'star.slash' : 'star',
      hidden: !inLibrary,
      onPress: () => setFavourite(toggleFavorite(path)),
    },
    {
      key: 'folder',
      label: 'Show in folder',
      icon: 'folder',
      sf: 'folder',
      hidden: !inLibrary || !dirname(path),
      onPress: () => router.push({ pathname: '/folder', params: { path: dirname(path) } }),
    },
    {
      key: 'update',
      label: 'Check for updates',
      icon: 'update',
      sf: 'arrow.down.circle',
      hidden: !fromLink,
      onPress: () => void updateFromSource(path),
    },
    { key: 'pdf', label: 'Export as PDF', icon: 'pdf', sf: 'doc.richtext', hidden: !native, onPress: () => void exportPdf() },
    { key: 'share', label: 'Share', icon: 'share', sf: 'square.and.arrow.up', onPress: share },
  ];
  const shownMenu = menu.filter((item) => !item.hidden);

  const showPlain = () => {
    catchUp();
    setPlain(true);
  };

  // The page gave up (it said so), or never came up in time.
  const showTrouble = !!doc && !plain && !error && (trouble.fatal || (!ready && stalled));

  const header = embedded ? (
    <PaneHeader
      path={path}
      title={title}
      chrome={chrome}
      actions={[
        { icon: 'contents', label: 'Contents', onPress: () => router.push('/reader-toc'), disabled: !ready },
        { icon: 'appearance', label: 'Appearance', onPress: () => router.push('/reader-appearance') },
        { icon: 'fullscreen', label: 'Open full screen', onPress: () => router.push({ pathname: '/read', params: { path } }) },
        {
          icon: 'more',
          label: 'More',
          onPress: () => showActions({ title, actions: shownMenu.map((m) => ({ label: m.label, icon: m.icon, onPress: m.onPress })) }),
        },
      ]}
    />
  ) : (
    <>
      <Stack.Screen
        options={{
          headerTitle: () => <ReaderTitle path={path} title={title} chrome={chrome} />,
          headerTintColor: chrome.tint,
          // iOS keeps its native (glass) bar; elsewhere the bar takes the page's colour.
          headerStyle: Platform.OS === 'ios' ? undefined : { backgroundColor: chrome.background },
          contentStyle: { backgroundColor: chrome.background },
          headerShadowVisible: false,
          headerRight:
            Platform.OS === 'web'
              ? () => (
                  <WebReaderActions
                    chrome={chrome}
                    actions={[
                      { icon: 'search', label: 'Find in document', onPress: openFind },
                      { icon: 'contents', label: 'Contents', onPress: () => router.push('/reader-toc') },
                      { icon: 'appearance', label: 'Appearance', onPress: () => router.push('/reader-appearance') },
                      { icon: 'source', label: mode === 'source' ? 'View document' : 'View Markdown source', onPress: toggleSource },
                    ]}
                  />
                )
              : undefined,
        }}
      />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={TOOLBAR_ICONS.contents}
          accessibilityLabel="Contents"
          disabled={!ready}
          onPress={() => router.push('/reader-toc')}
        />
        <Stack.Toolbar.Button icon={TOOLBAR_ICONS.appearance} accessibilityLabel="Appearance" onPress={() => router.push('/reader-appearance')} />
        <Stack.Toolbar.Menu icon={TOOLBAR_ICONS.more} accessibilityLabel="More">
          {menu.map((item) => (
            <Stack.Toolbar.MenuAction key={item.key} hidden={item.hidden} icon={ios ? item.sf : undefined} onPress={item.onPress}>
              {item.label}
            </Stack.Toolbar.MenuAction>
          ))}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
    </>
  );

  return (
    <>
      {header}
      <View style={[styles.flex, { backgroundColor: chrome.background }]}>
        {doc && !plain ? (
          <ReaderSurface
            key={attempt}
            markdown={doc.text}
            docId={path}
            settings={settings}
            assets={assets}
            embeds={embeds}
            restore={restore}
            nav={around.nav}
            backlinks={around.backlinks}
            annotatable={!!doc.inLibrary && native}
            mode={mode}
            viewRef={viewRef}
            events={events}
          />
        ) : null}

        {doc && plain ? (
          <ScrollView style={styles.flex} contentContainerStyle={[styles.plain, { paddingBottom: insets.bottom + 32 }]}>
            <Pressable onPress={retry} accessibilityRole="button" style={[styles.plainBanner, { backgroundColor: chrome.card }]}>
              <Text style={[styles.plainBannerText, { color: chrome.secondary }]}>
                Plain text. <Text style={{ color: chrome.tint, fontWeight: '600' }}>Try the formatted view again</Text>
              </Text>
            </Pressable>
            <Text
              selectable
              style={{ color: chrome.text, fontSize: prefs.fontSize, lineHeight: Math.round(prefs.fontSize * prefs.lineHeight) }}>
              {doc.text}
            </Text>
          </ScrollView>
        ) : null}

        {!ready && !error && !plain && !showTrouble ? (
          <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: chrome.background }]} pointerEvents="none">
            <ActivityIndicator color={chrome.tint} />
          </View>
        ) : null}

        {showTrouble ? (
          <View style={[StyleSheet.absoluteFill, styles.center, styles.error, { backgroundColor: chrome.background }]}>
            <Text style={[styles.errorTitle, { color: chrome.text }]}>Seamark couldn’t draw this document</Text>
            <Text style={[styles.errorBody, { color: chrome.secondary }]} selectable>
              {trouble.messages.length ? trouble.messages.join('\n') : 'The reader page didn’t finish loading.'}
            </Text>
            {Platform.OS === 'android' ? (
              <Text style={[styles.errorHint, { color: chrome.secondary }]}>
                If this keeps happening, update “Android System WebView” from the Play Store.
              </Text>
            ) : null}
            <Pressable onPress={showPlain} accessibilityRole="button" style={[styles.errorButton, { backgroundColor: chrome.tint }]}>
              <Text style={styles.errorButtonText}>Show plain text</Text>
            </Pressable>
            <Pressable onPress={retry} accessibilityRole="button" style={styles.errorLink}>
              <Text style={[styles.errorLinkText, { color: chrome.tint }]}>Try again</Text>
            </Pressable>
          </View>
        ) : null}

        {error ? (
          <View style={[StyleSheet.absoluteFill, styles.center, styles.error, { backgroundColor: chrome.background }]}>
            <Text style={[styles.errorTitle, { color: chrome.text }]}>Couldn’t open this document</Text>
            <Text style={[styles.errorBody, { color: chrome.secondary }]}>{error}</Text>
            <Pressable
              onPress={() => (embedded ? useSplitView.getState().clear() : router.back())}
              accessibilityRole="button"
              style={[styles.errorButton, { backgroundColor: chrome.tint }]}>
              <Text style={styles.errorButtonText}>{embedded ? 'Close' : 'Go back'}</Text>
            </Pressable>
          </View>
        ) : null}

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.dock, { paddingBottom: insets.bottom }]}
          pointerEvents="box-none">
          {find.open ? (
            <FindBar
              chrome={chrome}
              count={find.count}
              index={find.index}
              initialQuery={find.query}
              onQuery={(query) => {
                useReaderSession.getState().setFind({ query });
                if (query.trim()) viewRef.current?.find(query);
                else viewRef.current?.clearFind();
              }}
              onStep={(d) => viewRef.current?.findStep(d)}
              onClose={closeFind}
            />
          ) : speaking ? (
            <SpeechBar chrome={chrome} />
          ) : null}
        </KeyboardAvoidingView>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  error: { padding: 32, gap: 10 },
  errorTitle: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  errorBody: { fontSize: 15, textAlign: 'center', lineHeight: 21 },
  errorButton: { marginTop: 10, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 12 },
  errorButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  errorHint: { fontSize: 13, textAlign: 'center', lineHeight: 18 },
  errorLink: { paddingHorizontal: 16, paddingVertical: 10 },
  errorLinkText: { fontSize: 16, fontWeight: '600' },
  plain: { paddingHorizontal: 20, paddingTop: 12, gap: 16 },
  plainBanner: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  plainBannerText: { fontSize: 14, lineHeight: 19 },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
