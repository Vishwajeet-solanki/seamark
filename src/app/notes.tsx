import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showActions } from '@/components/action-sheet';
import { Icon } from '@/components/icon';
import { deleteHighlight, highlightsFor } from '@/lib/db';
import { shareText } from '@/lib/doc-actions';
import { HIGHLIGHT_SWATCHES, inReadingOrder, notesAsMarkdown, type Highlight } from '@/shared/annotations';
import { useFocusedDoc, useReaderSession } from '@/stores/reader-session';
import { toast } from '@/stores/toast';
import { readerChrome, useReaderTheme } from '@/theme/chrome';

const NONE: string[] = [];

/** The document's highlights; `notesVersion` is an argument so every change re-reads them. */
function readNotes(path: string, _notesVersion: number): Highlight[] {
  return path ? inReadingOrder(highlightsFor(path)) : [];
}

/** Notes and highlights of the document being read, in reading order. Tap one to go to it. */
export default function NotesSheet() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const chrome = readerChrome(useReaderTheme());
  const path = useReaderSession((s) => s.focused) ?? '';
  const notesVersion = useReaderSession((s) => s.notesVersion);
  const missing = useReaderSession((s) => (path ? (s.missing[path] ?? NONE) : NONE));
  const { title } = useFocusedDoc();
  const items = useMemo(() => readNotes(path, notesVersion), [path, notesVersion]);
  const noted = items.filter((h) => h.note.trim()).length;

  const go = (h: Highlight) => {
    useReaderSession.getState().requestScroll(h.id, 'highlight');
    router.back();
  };

  const actions = (h: Highlight) =>
    showActions({
      title: h.exact.length > 80 ? `${h.exact.slice(0, 80)}…` : h.exact,
      actions: [
        { label: h.note.trim() ? 'Edit note' : 'Add a note', icon: 'note', onPress: () => router.push({ pathname: '/note', params: { id: h.id } }) },
        { label: 'Go to it', icon: 'highlight', onPress: () => go(h) },
        {
          label: 'Delete',
          icon: 'trash',
          destructive: true,
          onPress: () => {
            deleteHighlight(h.id);
            useReaderSession.getState().notesChanged();
            toast('Highlight deleted');
          },
        },
      ],
    });

  const share = () => {
    if (!items.length) return;
    void shareText(`${title || 'Document'} – notes`, notesAsMarkdown(title || 'Document', items)).catch(() =>
      toast('Couldn’t share the notes.', 'error'),
    );
  };

  return (
    <View style={[styles.sheet, { backgroundColor: chrome.background }]}>
      <View style={[styles.header, { borderBottomColor: chrome.separator }]}>
        <View style={styles.headerText}>
          <Text style={[styles.kicker, { color: chrome.tint }]}>Notes and highlights</Text>
          <Text style={[styles.title, { color: chrome.text }]} numberOfLines={2}>
            {title || 'This document'}
          </Text>
          {items.length ? (
            <Text style={[styles.meta, { color: chrome.secondary }]}>
              {items.length} highlight{items.length === 1 ? '' : 's'}
              {noted ? ` · ${noted} with notes` : ''}
            </Text>
          ) : null}
        </View>
        {items.length ? (
          <Pressable onPress={share} accessibilityRole="button" accessibilityLabel="Share notes" hitSlop={8} style={styles.share}>
            <Icon name="share" size={20} color={chrome.tint} />
          </Pressable>
        ) : null}
      </View>
      <FlatList
        data={items}
        keyExtractor={(h) => h.id}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, paddingTop: 6 }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Icon name="highlight" size={30} color={chrome.tertiary} />
            <Text style={[styles.emptyText, { color: chrome.secondary }]}>
              Select text in the document to highlight it, or to add a note to it.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const lost = missing.includes(item.id);
          return (
            <Pressable
              onPress={() => (lost ? actions(item) : go(item))}
              onLongPress={() => actions(item)}
              delayLongPress={350}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, { backgroundColor: pressed ? chrome.card : 'transparent' }]}>
              <View style={[styles.swatch, { backgroundColor: HIGHLIGHT_SWATCHES[item.color] }]} />
              <View style={styles.body}>
                <Text style={[styles.quote, { color: chrome.text }]} numberOfLines={4}>
                  {item.exact.replace(/\s+/g, ' ').trim()}
                </Text>
                {item.note.trim() ? (
                  <Text style={[styles.note, { color: chrome.secondary }]} numberOfLines={6}>
                    {item.note.trim()}
                  </Text>
                ) : null}
                {lost ? (
                  <Text style={[styles.lost, { color: chrome.danger }]}>Not found in the document’s current text</Text>
                ) : null}
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 14,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerText: { flex: 1, gap: 3 },
  kicker: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.7 },
  title: { fontSize: 19, fontWeight: '700' },
  meta: { fontSize: 13, marginTop: 2 },
  share: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, paddingVertical: 12 },
  swatch: { width: 4, borderRadius: 2 },
  body: { flex: 1, gap: 6 },
  quote: { fontSize: 15.5, lineHeight: 22 },
  note: { fontSize: 14.5, lineHeight: 20 },
  lost: { fontSize: 12.5, fontWeight: '600' },
  empty: { alignItems: 'center', gap: 12, paddingTop: 48, paddingHorizontal: 40 },
  emptyText: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
});
