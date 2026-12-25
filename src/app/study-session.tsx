import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { slug } from 'github-slugger';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';

import { showActions } from '@/components/action-sheet';
import { Icon, type IconName } from '@/components/icon';
import { ProgressTrack } from '@/components/library/entry-rows';
import { ReaderSurface, type ReaderEvents } from '@/components/reader/reader-surface';
import { useEvent } from '@/hooks/use-event';
import { destinationOf, openExternal } from '@/lib/follow-link';
import { loadCard, MORE_CARDS, newCardsLeft, recordAnswer, sittingCards, studyDay, takeBack, takeOut, type CardText } from '@/lib/study';
import { GRADES, intervalLabel, type Grade } from '@/shared/fsrs';
import type { MarkdownViewRef } from '@/shared/reader-ref';
import type { CardFace, ReaderSettings } from '@/shared/reader-types';
import { answerInSession, answerIntervals, dropFromSession, startSession, undoInSession } from '@/shared/study';
import { useReaderSession } from '@/stores/reader-session';
import { useSettings } from '@/stores/settings';
import { useStudy } from '@/stores/study';
import { toast } from '@/stores/toast';
import { readerChrome, useReaderTheme, type Chrome } from '@/theme/chrome';

const GRADE_NAMES: Record<Grade, string> = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' };
/** What each answer means, for screen readers. */
const GRADE_MEANINGS: Record<Grade, string> = {
  again: 'I didn’t remember',
  hard: 'I remembered with effort',
  good: 'I remembered',
  easy: 'I remembered at once',
};

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

function HeaderButton({ icon, label, onPress, chrome, disabled }: { icon: IconName; label: string; onPress: () => void; chrome: Chrome; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={4}
      style={({ pressed }) => [styles.headerButton, { opacity: disabled ? 0.3 : pressed ? 0.6 : 1 }]}>
      <Icon name={icon} size={21} color={chrome.tint} />
    </Pressable>
  );
}

/**
 * Studying: one card at a time, its question first, then its answer and how
 * well it was remembered. Every answer is saved as it is given, so leaving
 * halfway loses nothing. Cards are drawn by the document renderer, so maths,
 * code, diagrams and images look as they do in the document.
 */
export default function StudySessionScreen() {
  const { scope = '', more } = useLocalSearchParams<{ scope?: string; more?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useReaderTheme();
  const chrome = readerChrome(theme);
  const onTint = chrome.isDark ? '#00131A' : '#FFFFFF';
  useKeepAwake();

  // One day for the whole sitting: past midnight, taking an answer back still finds it.
  const [today] = useState(studyDay);
  const [session, setSession] = useState(() => startSession(sittingCards(scope, today, more ? MORE_CARDS : 0)));
  const [face, setFace] = useState<(CardText & { key: string; path: string }) | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [plain, setPlain] = useState(false);
  const [ready, setReady] = useState(false);
  const notesVersion = useReaderSession((s) => s.notesVersion);

  const card = session.queue[0];
  const key = card ? `${card.path}\n${card.id}\n${session.history.length}` : null;
  const showing = !!face && face.key === key;
  const open = showing && revealed === key;
  const total = session.done + session.queue.length;

  // Bring up the next card. One whose question was edited away since is passed over.
  useEffect(() => {
    if (!card || !key) return;
    let live = true;
    void loadCard(card)
      .catch(() => null)
      .then((text) => {
        if (!live) return;
        if (text) setFace({ ...text, key, path: card.path });
        else setSession((s) => (s.queue[0] === card ? { ...s, queue: s.queue.slice(1) } : s));
      });
    return () => {
      live = false;
    };
  }, [card, key, notesVersion]);

  // The Study tab counts again once the sitting is over, not after every answer behind it.
  useEffect(() => () => useStudy.getState().changed(), []);

  // A renderer that never comes up (an old WebView) must not stand between the reader and the card.
  useEffect(() => {
    if (ready || plain || !face) return;
    const timer = setTimeout(() => setPlain(true), 9000);
    return () => clearTimeout(timer);
  }, [ready, plain, face]);

  const prefs = useSettings(
    useShallow((s) => ({ font: s.font, fontSize: s.fontSize, lineHeight: s.lineHeight, margins: s.margins, codeWrap: s.codeWrap, diagramLayout: s.diagramLayout })),
  );
  const { font, fontSize, lineHeight, margins, codeWrap, diagramLayout } = prefs;
  const settings = useMemo<ReaderSettings>(
    () => ({ theme, font, fontSize, lineHeight, margins, codeWrap, diagramLayout, justify: false, foldAnswers: false, showInfo: false }),
    [theme, font, fontSize, lineHeight, margins, codeWrap, diagramLayout],
  );

  // ── answering ───────────────────────────────────────────────────────
  const answer = (grade: Grade) => {
    if (!card || !open) return;
    void Haptics.selectionAsync().catch(() => {});
    try {
      const review = recordAnswer(card, grade, today);
      setSession(answerInSession(session, grade, review));
    } catch (err) {
      toast(`Couldn’t save that answer: ${(err as Error).message}`, 'error');
    }
  };

  const undo = () => {
    const back = undoInSession(session);
    if (!back) return;
    takeBack(back.undone, today);
    setSession(back.session);
  };

  const remove = () => {
    if (!card) return;
    takeOut(card);
    setSession(dropFromSession(session));
    toast('Taken out. The deck’s menu puts it back.');
  };

  const learnMore = () => {
    setFace(null);
    setSession(startSession(sittingCards(scope, today, MORE_CARDS)));
  };

  // ── the document behind the card ────────────────────────────────────
  const openSource = () => {
    if (!face) return;
    const params = face.highlight ? { path: face.path, highlight: face.highlight } : face.section ? { path: face.path, anchor: slug(face.section) } : { path: face.path };
    router.push({ pathname: '/read', params });
  };

  const menu = () => {
    if (!face || !showing) return;
    const highlight = face.highlight;
    showActions({
      title: face.title,
      actions: [
        { label: 'Open in the document', icon: 'doc', onPress: openSource },
        ...(highlight
          ? [{ label: 'Edit the highlight', icon: 'note' as const, onPress: () => router.push({ pathname: '/note', params: { id: highlight } }) }]
          : [{ label: 'Edit the document', icon: 'edit' as const, onPress: () => router.push({ pathname: '/edit', params: { path: face.path } }) }]),
        { label: 'Take this card out', icon: 'hidden', onPress: remove },
      ],
    });
  };

  const viewRef = useRef<MarkdownViewRef>(null);
  const onLink = useEvent(async (href: string, from: string | null) => {
    if (!face) return;
    const to = destinationOf(href, from ?? face.path);
    if (to.kind === 'missing') toast(`“${to.name}” isn’t in your library.`, 'error');
    else if (to.kind === 'external') await openExternal(to.url, chrome);
    else router.push({ pathname: '/read', params: to.anchor ? { path: to.path, anchor: to.anchor } : { path: to.path } });
  });
  const events = useMemo<ReaderEvents>(() => {
    const nothing = async () => {};
    const viewer = () => router.push('/diagram');
    return {
      onLink,
      onReady: async () => setReady(true),
      onError: async (_message, fatal) => {
        if (fatal) setPlain(true);
      },
      onOpenDiagram: async (payload) => {
        useReaderSession.getState().showDiagram(payload);
        viewer();
      },
      onOpenImage: async (payload) => {
        useReaderSession.getState().showImage(payload);
        viewer();
      },
      onOpenTable: async (payload) => {
        useReaderSession.getState().showTable(payload);
        viewer();
      },
      onTag: async (tag) => router.push({ pathname: '/tag', params: { name: tag } }),
      onCopy: async (text) => {
        await Clipboard.setStringAsync(text);
        toast('Copied to clipboard');
      },
      onOutline: nothing,
      onProgress: nothing,
      onToggleTask: nothing,
      onOpenDoc: nothing,
      onFind: nothing,
      onNavigate: nothing,
      onAnnotate: nothing,
      onRemoveHighlights: nothing,
      onOpenHighlight: nothing,
      onAnnotations: nothing,
      onExport: nothing,
      onSpeech: nothing,
    };
  }, [onLink, router]);

  const { prompt, front, back } = face ?? { prompt: '', front: '', back: '' };
  const faceKey = face?.key ?? '';
  const shownCard = useMemo<CardFace>(
    () => ({ key: faceKey, prompt, front, back, revealed: revealed === faceKey }),
    [faceKey, prompt, front, back, revealed],
  );

  const intervals = card ? answerIntervals(card.review, today) : null;

  return (
    <View style={[styles.screen, { backgroundColor: chrome.background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <HeaderButton icon="close" label="Stop studying" onPress={() => router.back()} chrome={chrome} />
        <View style={styles.progress}>
          <ProgressTrack value={total ? session.done / total : 1} chrome={chrome} />
          <Text style={[styles.left, { color: chrome.secondary }]}>{session.queue.length ? `${session.queue.length} left` : 'Finished'}</Text>
        </View>
        <HeaderButton icon="undo" label="Take back the last answer" onPress={undo} chrome={chrome} disabled={!session.history.length} />
        <HeaderButton icon="more" label="More about this card" onPress={menu} chrome={chrome} disabled={!showing} />
      </View>

      {card && face ? (
        <>
          <Pressable onPress={openSource} accessibilityRole="link" accessibilityHint="Opens the document" style={styles.source}>
            <Text style={[styles.sourceText, { color: chrome.secondary }]} numberOfLines={1}>
              {face.section ? `${face.title} › ${face.section}` : face.title}
            </Text>
          </Pressable>
          <View style={styles.flex}>
            {plain ? (
              <ScrollView style={styles.flex} contentContainerStyle={styles.plain}>
                <Text style={[styles.plainPrompt, { color: chrome.tint }]}>{prompt}</Text>
                <Text selectable style={{ color: chrome.text, fontSize, lineHeight: Math.round(fontSize * lineHeight) }}>
                  {open ? `${front}\n\n———\n\n${back}` : front}
                </Text>
              </ScrollView>
            ) : (
              <ReaderSurface
                markdown=""
                docId="study"
                settings={settings}
                assets={face.assets}
                restore={null}
                nav={null}
                backlinks={null}
                annotatable={false}
                mode="rendered"
                card={shownCard}
                viewRef={viewRef}
                events={events}
              />
            )}
            {!ready && !plain ? (
              <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: chrome.background }]} pointerEvents="none">
                <ActivityIndicator color={chrome.tint} />
              </View>
            ) : null}
          </View>
          <View style={[styles.dock, { paddingBottom: insets.bottom + 12, borderTopColor: chrome.separator }]}>
            {open && intervals ? (
              GRADES.map((grade) => {
                const main = grade === 'good';
                return (
                  <Pressable
                    key={grade}
                    onPress={() => answer(grade)}
                    accessibilityRole="button"
                    accessibilityLabel={`${GRADE_NAMES[grade]}. ${GRADE_MEANINGS[grade]}. Next in ${intervalLabel(intervals[grade])}`}
                    style={({ pressed }) => [
                      styles.grade,
                      { backgroundColor: main ? chrome.tint : chrome.card, borderColor: main ? chrome.tint : chrome.separator, opacity: pressed ? 0.75 : 1 },
                    ]}>
                    <Text
                      maxFontSizeMultiplier={1.4}
                      style={[styles.gradeText, { color: main ? onTint : grade === 'again' ? chrome.danger : chrome.text }]}>
                      {GRADE_NAMES[grade]}
                    </Text>
                    <Text maxFontSizeMultiplier={1.3} style={[styles.gradeWhen, { color: main ? onTint : chrome.secondary }]}>
                      {intervalLabel(intervals[grade])}
                    </Text>
                  </Pressable>
                );
              })
            ) : (
              <Pressable
                onPress={() => setRevealed(key)}
                disabled={!showing}
                accessibilityRole="button"
                style={({ pressed }) => [styles.reveal, { backgroundColor: chrome.tint, opacity: !showing ? 0.5 : pressed ? 0.85 : 1 }]}>
                <Text style={[styles.revealText, { color: onTint }]}>Show answer</Text>
              </Pressable>
            )}
          </View>
        </>
      ) : card ? (
        <View style={[styles.flex, styles.center]}>
          <ActivityIndicator color={chrome.tint} />
        </View>
      ) : (
        <Finished
          answered={session.answered}
          recalled={session.recalled}
          cards={session.done}
          scope={scope}
          chrome={chrome}
          onMore={learnMore}
          onDone={() => router.back()}
          bottom={insets.bottom}
        />
      )}
    </View>
  );
}

/** The end of a sitting: how it went, and more new cards for whoever wants them. */
function Finished({
  answered,
  recalled,
  cards,
  scope,
  chrome,
  onMore,
  onDone,
  bottom,
}: {
  answered: number;
  recalled: number;
  cards: number;
  scope: string;
  chrome: Chrome;
  onMore: () => void;
  onDone: () => void;
  bottom: number;
}) {
  const [left] = useState(() => newCardsLeft(scope));
  return (
    <View style={[styles.flex, styles.center, styles.finished, { paddingBottom: bottom + 24 }]}>
      <Icon name="done" size={56} color={chrome.tint} />
      <Text style={[styles.finishedTitle, { color: chrome.text }]} accessibilityRole="header">
        {answered ? 'That’s all for now' : 'Nothing is due'}
      </Text>
      <Text style={[styles.finishedText, { color: chrome.secondary }]}>
        {answered
          ? `You went over ${plural(cards, 'card')} and remembered ${Math.round((recalled / answered) * 100)}% of the time. Seamark brings each one back when it is due.`
          : 'Cards come back when it is time to go over them again.'}
      </Text>
      <View style={styles.finishedButtons}>
        {left ? (
          <Pressable
            onPress={onMore}
            accessibilityRole="button"
            style={({ pressed }) => [styles.reveal, styles.wide, { backgroundColor: chrome.tintSoft, opacity: pressed ? 0.8 : 1 }]}>
            <Text style={[styles.revealText, { color: chrome.tint }]}>Learn {plural(Math.min(left, MORE_CARDS), 'more new card')}</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={onDone}
          accessibilityRole="button"
          style={({ pressed }) => [styles.reveal, styles.wide, { backgroundColor: chrome.tint, opacity: pressed ? 0.85 : 1 }]}>
          <Text style={[styles.revealText, { color: chrome.isDark ? '#00131A' : '#FFFFFF' }]}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 6 },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  progress: { flex: 1, flexDirection: 'column', gap: 5, paddingHorizontal: 6 },
  left: { fontSize: 12, fontWeight: '600', textAlign: 'center', fontVariant: ['tabular-nums'] },
  source: { alignItems: 'center', paddingHorizontal: 24, paddingVertical: 6 },
  sourceText: { fontSize: 13, fontWeight: '500' },
  dock: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  grade: { flex: 1, minHeight: 58, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 8 },
  gradeText: { fontSize: 16, fontWeight: '700' },
  gradeWhen: { fontSize: 12, fontWeight: '500', fontVariant: ['tabular-nums'] },
  reveal: { flex: 1, minHeight: 54, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  revealText: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  wide: { flex: undefined, alignSelf: 'stretch' },
  plain: { padding: 20, gap: 12 },
  plainPrompt: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.7 },
  finished: { paddingHorizontal: 32, gap: 12 },
  finishedTitle: { fontSize: 24, fontWeight: '700', marginTop: 6, textAlign: 'center' },
  finishedText: { fontSize: 16, lineHeight: 23, textAlign: 'center' },
  finishedButtons: { alignSelf: 'stretch', gap: 10, paddingTop: 14 },
});
