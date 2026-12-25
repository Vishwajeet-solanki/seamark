import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { showActions } from '@/components/action-sheet';
import { Icon, type IconName } from '@/components/icon';
import { SectionTitle, Separator } from '@/components/library/entry-rows';
import { countHighlights } from '@/lib/db';
import { GUIDE_PATH } from '@/lib/documents';
import { MORE_CARDS, putBackAll, studyDay, studyOverview, type Deck, type StudyOverview } from '@/lib/study';
import { isDocName } from '@/shared/paths';
import { useLibrary } from '@/stores/library';
import { useReaderSession } from '@/stores/reader-session';
import { useSettings } from '@/stores/settings';
import { useStudy } from '@/stores/study';
import { toast } from '@/stores/toast';
import { useChrome, type Chrome } from '@/theme/chrome';

interface Counters {
  version: number;
  notesVersion: number;
  studied: number;
}

/**
 * Decks, what is due and how it is going. The change counters are arguments
 * so every change counts again: see "Reading the library during render" in
 * src/lib/library.ts.
 */
function readStudy(today: number, withHighlights: boolean, newPerDay: number, _counters: Counters) {
  if (Platform.OS === 'web') return null;
  return { ...studyOverview(today, withHighlights, newPerDay), highlights: countHighlights() };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Hero({ data, chrome, onStudy, onMore }: { data: StudyOverview; chrome: Chrome; onStudy: () => void; onMore: () => void }) {
  const ink = chrome.isDark ? '#00131A' : '#FFFFFF';
  const { counts, ready } = data;
  const fresh = ready - counts.due;
  const nextDay = data.week.findIndex((n, day) => day > 0 && n > 0);

  if (ready > 0) {
    return (
      <View style={[styles.hero, { backgroundColor: chrome.card }]}>
        <Text style={[styles.kicker, { color: chrome.tint }]}>Today</Text>
        <Text style={[styles.heroCount, { color: chrome.text }]}>{plural(ready, 'card')}</Text>
        <Text style={[styles.heroText, { color: chrome.secondary }]}>
          {[counts.due ? `${counts.due} to go over again` : '', fresh ? `${fresh} new` : ''].filter(Boolean).join(' · ')}
        </Text>
        <Pressable
          onPress={onStudy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, { backgroundColor: chrome.tint, opacity: pressed ? 0.85 : 1 }]}>
          <Text style={[styles.buttonText, { color: ink }]}>{data.answered ? 'Carry on' : 'Study now'}</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={[styles.hero, { backgroundColor: chrome.card }]}>
      <Text style={[styles.kicker, { color: chrome.tint }]}>Today</Text>
      <View style={styles.doneRow}>
        <Icon name="done" size={26} color={chrome.tint} />
        <Text style={[styles.heroDone, { color: chrome.text }]}>{data.answered ? 'Done for today' : 'Nothing due today'}</Text>
      </View>
      <Text style={[styles.heroText, { color: chrome.secondary }]}>
        {nextDay > 0
          ? `${plural(data.week[nextDay]!, 'card')} ${data.week[nextDay] === 1 ? 'comes' : 'come'} back ${nextDay === 1 ? 'tomorrow' : `in ${nextDay} days`}.`
          : 'Nothing comes back this week.'}
      </Text>
      {counts.fresh ? (
        <Pressable
          onPress={onMore}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, { backgroundColor: pressed ? chrome.cardPressed : chrome.tintSoft }]}>
          <Text style={[styles.buttonText, { color: chrome.tint }]}>Learn {plural(Math.min(counts.fresh, MORE_CARDS), 'more new card')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Stat({ value, label, icon, chrome }: { value: string; label: string; icon?: IconName; chrome: Chrome }) {
  return (
    <View style={[styles.stat, { backgroundColor: chrome.card }]} accessible accessibilityLabel={`${label}: ${value}`}>
      <View style={styles.statTop}>
        {icon ? <Icon name={icon} size={17} color={chrome.beacon} /> : null}
        <Text style={[styles.statValue, { color: chrome.text }]}>{value}</Text>
      </View>
      <Text style={[styles.statLabel, { color: chrome.secondary }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const BAR = 54;

/** How many cards come back on each of the next seven days. */
function Week({ week, chrome }: { week: number[]; chrome: Chrome }) {
  const most = Math.max(1, ...week);
  const weekday = new Date().getDay();
  const spoken = week.map((n, i) => `${i ? DAY_NAMES[(weekday + i) % 7] : 'Today'} ${n}`).join(', ');
  return (
    <View style={[styles.week, { backgroundColor: chrome.card }]} accessible accessibilityLabel={`Cards coming back: ${spoken}`}>
      {week.map((n, i) => (
        <View key={i} style={styles.day}>
          <Text style={[styles.dayCount, { color: n ? chrome.text : chrome.tertiary }]}>{n}</Text>
          <View style={styles.barSpace}>
            <View
              style={[
                styles.bar,
                { height: Math.max(3, Math.round((n / most) * BAR)), backgroundColor: !n ? chrome.separator : i ? `${chrome.tint}73` : chrome.tint },
              ]}
            />
          </View>
          <Text style={[styles.dayName, { color: i ? chrome.secondary : chrome.tint }]}>{i ? DAY_NAMES[(weekday + i) % 7] : 'Today'}</Text>
        </View>
      ))}
    </View>
  );
}

function DeckRow({ deck, chrome, onPress, onLongPress }: { deck: Deck; chrome: Chrome; onPress: () => void; onLongPress: () => void }) {
  const { counts, ready } = deck;
  const meta = [plural(counts.total, 'card'), counts.known ? `${counts.known} known well` : '', counts.suspended ? `${counts.suspended} taken out` : '']
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`${deck.title}. ${meta}. ${ready ? `${ready} to study` : 'Nothing due'}`}
      style={({ pressed }) => [styles.deck, { backgroundColor: pressed ? chrome.cardPressed : chrome.card }]}>
      <View style={[styles.badge, { backgroundColor: chrome.tintSoft }]}>
        <Icon name={isDocName(deck.scope) ? 'doc' : 'folder'} size={20} color={chrome.tint} />
      </View>
      <View style={styles.deckBody}>
        <Text style={[styles.deckTitle, { color: chrome.text }]} numberOfLines={2}>
          {deck.title}
        </Text>
        <Text style={[styles.deckMeta, { color: chrome.tertiary }]}>{meta}</Text>
      </View>
      {ready ? (
        <View style={[styles.pill, { backgroundColor: chrome.tint }]}>
          <Text style={[styles.pillText, { color: chrome.isDark ? '#00131A' : '#FFFFFF' }]}>{ready}</Text>
        </View>
      ) : (
        <Icon name="done" size={20} color={chrome.tertiary} />
      )}
    </Pressable>
  );
}

const EXAMPLE = '> **Question:** What does TTL stand for?\n>\n> **Answer:** Time to live.';

/** The Study tab: flashcards made from the library, and which of them are due. */
export default function StudyScreen() {
  const chrome = useChrome();
  const router = useRouter();
  const version = useLibrary((s) => s.version);
  const notesVersion = useReaderSession((s) => s.notesVersion);
  const studied = useStudy((s) => s.version);
  const newPerDay = useSettings((s) => s.newPerDay);
  const withHighlights = useSettings((s) => s.studyHighlights);
  // The day may have turned since the tab was last looked at.
  const [today, setToday] = useState(studyDay);
  useFocusEffect(useCallback(() => setToday(studyDay()), []));

  const data = useMemo(
    () => readStudy(today, withHighlights, newPerDay, { version, notesVersion, studied }),
    [today, withHighlights, newPerDay, version, notesVersion, studied],
  );

  const study = (scope: string, more = false) =>
    router.push({ pathname: '/study-session', params: more ? { scope, more: '1' } : { scope } });

  const actions = (deck: Deck) =>
    showActions({
      title: deck.title,
      actions: [
        { label: 'Study', icon: 'study', onPress: () => study(deck.scope) },
        ...(deck.counts.fresh
          ? [{ label: `Learn ${plural(Math.min(deck.counts.fresh, MORE_CARDS), 'new card')} now`, icon: 'add' as const, onPress: () => study(deck.scope, true) }]
          : []),
        ...(deck.counts.suspended
          ? [
              {
                label: `Put back ${plural(deck.counts.suspended, 'card')} taken out`,
                icon: 'undo' as const,
                onPress: () => {
                  const n = putBackAll(deck.scope);
                  useStudy.getState().changed();
                  toast(`${plural(n, 'card')} back in “${deck.title}”`);
                },
              },
            ]
          : []),
        isDocName(deck.scope)
          ? { label: 'Open the document', icon: 'doc', onPress: () => router.push({ pathname: '/read', params: { path: deck.scope } }) }
          : { label: 'Show the folder', icon: 'folder', onPress: () => router.push({ pathname: '/folder', params: { path: deck.scope } }) },
      ],
    });

  if (!data) {
    return (
      <View style={[styles.web, { backgroundColor: chrome.grouped }]}>
        <Text style={[styles.introText, { color: chrome.secondary }]}>Studying works in the iOS and Android apps.</Text>
      </View>
    );
  }

  const cards = data.counts.total + data.counts.suspended;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: chrome.grouped }} contentContainerStyle={styles.content}>
      {cards ? (
        <>
          <Hero data={data} chrome={chrome} onStudy={() => study('')} onMore={() => study('', true)} />
          <View style={styles.stats}>
            <Stat value={plural(data.streak, 'day')} label="In a row" icon={data.streak ? 'flame' : undefined} chrome={chrome} />
            <Stat value={String(data.answered)} label="Answered today" chrome={chrome} />
            <Stat value={data.recall === null ? '–' : `${Math.round(data.recall * 100)}%`} label="Remembered" chrome={chrome} />
          </View>
          {data.week.some(Boolean) ? (
            <>
              <SectionTitle chrome={chrome}>Coming back</SectionTitle>
              <Week week={data.week} chrome={chrome} />
            </>
          ) : null}
          <SectionTitle chrome={chrome}>Decks</SectionTitle>
          <View style={styles.list}>
            {data.decks.map((deck, i) => (
              <View key={deck.scope} style={{ backgroundColor: chrome.card }}>
                {i ? <Separator chrome={chrome} /> : null}
                <DeckRow deck={deck} chrome={chrome} onPress={() => study(deck.scope)} onLongPress={() => actions(deck)} />
              </View>
            ))}
          </View>
        </>
      ) : (
        <View style={[styles.hero, { backgroundColor: chrome.card }]}>
          <Icon name="study" size={34} color={chrome.tint} />
          <Text style={[styles.introTitle, { color: chrome.text }]}>Remember what you read</Text>
          <Text style={[styles.introText, { color: chrome.secondary }]}>
            Seamark turns your documents into flashcards and brings each one back just before you would forget it. Everything stays on this
            phone.
          </Text>
          <Text style={[styles.introText, { color: chrome.secondary }]}>
            {withHighlights ? 'Highlight something while reading, or write' : 'Write'} questions with their answers in a document:
          </Text>
          <View style={[styles.example, { backgroundColor: chrome.grouped }]}>
            <Text style={[styles.exampleText, { color: chrome.text }]}>{EXAMPLE}</Text>
          </View>
          <Pressable
            onPress={() => router.push({ pathname: '/read', params: { path: GUIDE_PATH, anchor: 'study' } })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.button, { backgroundColor: pressed ? chrome.cardPressed : chrome.tintSoft }]}>
            <Text style={[styles.buttonText, { color: chrome.tint }]}>How studying works</Text>
          </Pressable>
        </View>
      )}

      <View style={[styles.list, styles.links]}>
        <Pressable
          onPress={() => router.push('/all-notes')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.deck, { backgroundColor: pressed ? chrome.cardPressed : chrome.card }]}>
          <View style={[styles.badge, { backgroundColor: chrome.tintSoft }]}>
            <Icon name="highlight" size={20} color={chrome.tint} />
          </View>
          <View style={styles.deckBody}>
            <Text style={[styles.deckTitle, { color: chrome.text }]}>All notes and highlights</Text>
            <Text style={[styles.deckMeta, { color: chrome.tertiary }]}>{data.highlights ? plural(data.highlights, 'highlight') : 'None yet'}</Text>
          </View>
          <Icon name="chevron" size={14} color={chrome.tertiary} weight="semibold" />
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 8, paddingBottom: 120 },
  web: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  hero: { marginHorizontal: 16, borderRadius: 20, padding: 20, gap: 6 },
  kicker: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.7 },
  heroCount: { fontSize: 38, fontWeight: '800', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  heroDone: { fontSize: 24, fontWeight: '700', flexShrink: 1 },
  heroText: { fontSize: 15, lineHeight: 21 },
  button: { minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 12, paddingHorizontal: 16, paddingVertical: 12 },
  buttonText: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  stats: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 10 },
  stat: { flex: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 12, gap: 2 },
  statTop: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statValue: { fontSize: 19, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12.5 },
  week: { marginHorizontal: 16, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 14, flexDirection: 'row' },
  day: { flex: 1, alignItems: 'center', gap: 5 },
  barSpace: { height: BAR, justifyContent: 'flex-end' },
  bar: { width: 22, borderRadius: 5 },
  dayCount: { fontSize: 12.5, fontWeight: '600', fontVariant: ['tabular-nums'] },
  dayName: { fontSize: 11.5, fontWeight: '600' },
  list: { marginHorizontal: 16, borderRadius: 16, overflow: 'hidden' },
  links: { marginTop: 22 },
  deck: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 13 },
  badge: { width: 40, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  deckBody: { flex: 1, gap: 3 },
  deckTitle: { fontSize: 16, fontWeight: '600', lineHeight: 21 },
  deckMeta: { fontSize: 12.5, fontWeight: '500' },
  pill: { minWidth: 30, height: 26, borderRadius: 13, paddingHorizontal: 9, alignItems: 'center', justifyContent: 'center' },
  pillText: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  introTitle: { fontSize: 22, fontWeight: '700', marginTop: 6 },
  introText: { fontSize: 15, lineHeight: 22 },
  example: { borderRadius: 12, padding: 14, marginTop: 4 },
  exampleText: { fontSize: 13.5, lineHeight: 20, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
});
