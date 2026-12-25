import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { NoteRow } from '@/components/library/note-row';
import { allHighlights, docTitles, MARK_END, MARK_START, searchDocs, tagCounts, type SearchHit } from '@/lib/db';
import { folderTitle } from '@/lib/library';
import { countNotes, groupNotes } from '@/shared/all-notes';
import { isSearchable } from '@/shared/cjk';
import { prettifyName } from '@/shared/order';
import type { TagCount } from '@/shared/tags';
import { useLibrary } from '@/stores/library';
import { useReaderSession } from '@/stores/reader-session';
import { useChrome, type Chrome } from '@/theme/chrome';

/** "…the \u0001stampede\u0002 can take…" → text runs with the matches emphasised. */
function Snippet({ text, chrome }: { text: string; chrome: Chrome }) {
  const parts = text.split(new RegExp(`(${MARK_START}[^${MARK_END}]*${MARK_END})`, 'g'));
  return (
    <Text style={[styles.snippet, { color: chrome.secondary }]} numberOfLines={3}>
      {parts.map((part, i) =>
        part.startsWith(MARK_START) ? (
          <Text key={i} style={{ color: chrome.text, fontWeight: '700', backgroundColor: chrome.tintSoft }}>
            {part.slice(1, -1)}
          </Text>
        ) : (
          part
        ),
      )}
    </Text>
  );
}

function breadcrumb(folder: string): string {
  if (!folder) return 'Library';
  return folder
    .split('/')
    .map((p) => prettifyName(p, true))
    .join(' › ');
}

/**
 * Search results from the index, in the whole library or one folder.
 * `version` (the library's change counter) is an argument so newly indexed
 * documents show up: see "Reading the library during render" in src/lib/library.ts.
 */
function readHits(query: string, scope: string, _version: number): SearchHit[] {
  return isSearchable(query) ? searchDocs(query, 60, scope) : [];
}

const NOTES_SHOWN = 3;

// Highlights and notes with the same words; `notesVersion` follows changes to them.
function readNoteHits(query: string, scope: string, _version: number, _notesVersion: number) {
  if (Platform.OS === 'web' || !isSearchable(query)) return { total: 0, first: [] };
  const titles = docTitles();
  // Only what can be opened: a note's document may be gone for the moment.
  const groups = groupNotes(allHighlights(), titles, { query, folder: scope, titles: false }).filter((g) => g.here);
  const first = groups.flatMap((g) => g.items.map((highlight) => ({ highlight, title: g.title }))).slice(0, NOTES_SHOWN);
  return { total: countNotes(groups), first };
}

/** The library's tags, most used first (same `version` rule as above). */
function readTags(_version: number): TagCount[] {
  return Platform.OS === 'web' ? [] : tagCounts().slice(0, 60);
}

function readScopeTitle(scope: string, _version: number): string {
  return scope ? folderTitle(scope) : '';
}

export default function SearchScreen() {
  const chrome = useChrome();
  const router = useRouter();
  const params = useLocalSearchParams<{ scope?: string }>();
  const scope = params.scope ?? '';
  const version = useLibrary((s) => s.version);
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setQuery(input.trim()), 160);
    return () => clearTimeout(t);
  }, [input]);

  const hits = useMemo<SearchHit[]>(() => readHits(query, scope, version), [query, scope, version]);
  const notesVersion = useReaderSession((s) => s.notesVersion);
  const notes = useMemo(() => readNoteHits(query, scope, version, notesVersion), [query, scope, version, notesVersion]);
  const tags = useMemo(() => readTags(version), [version]);
  const scopeTitle = useMemo(() => readScopeTitle(scope, version), [scope, version]);

  const scopeChip = scope ? (
    <View style={styles.scopeRow}>
      <Pressable
        onPress={() => router.setParams({ scope: '' })}
        accessibilityRole="button"
        accessibilityLabel={`Searching in ${scopeTitle}. Search everywhere instead`}
        style={[styles.scope, { backgroundColor: chrome.tintSoft }]}>
        <Icon name="folder" size={15} color={chrome.tint} />
        <Text style={[styles.scopeText, { color: chrome.tint }]} numberOfLines={1}>
          In “{scopeTitle}”
        </Text>
        <Icon name="close" size={14} color={chrome.tint} weight="semibold" />
      </Pressable>
    </View>
  ) : null;

  const tagCloud = tags.length ? (
    <View style={styles.tagsWrap}>
      <Text style={[styles.section, { color: chrome.secondary }]}>Browse by tag</Text>
      <View style={styles.tags}>
        {tags.map((t) => (
          <Pressable
            key={t.key}
            onPress={() => router.push({ pathname: '/tag', params: { name: t.tag } })}
            accessibilityRole="button"
            accessibilityLabel={`${t.tag}, ${t.count} documents`}
            style={({ pressed }) => [styles.tag, { backgroundColor: pressed ? chrome.cardPressed : chrome.card, borderColor: chrome.separator }]}>
            <Text style={[styles.tagText, { color: chrome.text }]}>#{t.tag}</Text>
            <Text style={[styles.tagCount, { color: chrome.tertiary }]}>{t.count}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  ) : null;

  const empty =
    Platform.OS === 'web' ? (
      <Text style={[styles.empty, { color: chrome.secondary }]}>Search covers the library in the iOS and Android apps.</Text>
    ) : !isSearchable(query) ? (
      <View>
        <View style={styles.emptyWrap}>
          <Icon name="search" size={34} color={chrome.tertiary} />
          <Text style={[styles.emptyTitle, { color: chrome.text }]}>{scope ? `Search “${scopeTitle}”` : 'Search every document'}</Text>
          <Text style={[styles.empty, { color: chrome.secondary }]}>
            Titles, headings, text, code and your notes{scope ? ' in this folder and the folders inside it' : ' across your whole library'}. Results open at the first match.
          </Text>
        </View>
        {scope ? null : tagCloud}
      </View>
    ) : (
      <Text style={[styles.empty, { color: chrome.secondary }]}>
        No documents {scope ? `in “${scopeTitle}” ` : ''}match “{query}”.
      </Text>
    );

  return (
    <>
      <Stack.Screen
        options={{
          headerSearchBarOptions: {
            placeholder: scope ? 'Search this folder' : 'Search your library',
            autoCapitalize: 'none',
            hideWhenScrolling: false,
            onChangeText: (e) => setInput(e.nativeEvent.text),
            onCancelButtonPress: () => setInput(''),
          },
        }}
      />
      <FlatList
        data={hits}
        keyExtractor={(h) => h.path}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        style={{ backgroundColor: chrome.grouped }}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View>
            {scopeChip}
            {notes.total ? (
              <View style={styles.notes}>
                <View style={styles.notesHead}>
                  <Text style={[styles.count, { color: chrome.secondary }]}>In your notes</Text>
                  {notes.total > notes.first.length ? (
                    <Pressable
                      onPress={() => router.push({ pathname: '/all-notes', params: { q: query } })}
                      accessibilityRole="button"
                      hitSlop={8}>
                      <Text style={[styles.seeAll, { color: chrome.tint }]}>See all {notes.total}</Text>
                    </Pressable>
                  ) : null}
                </View>
                {notes.first.map(({ highlight, title }) => (
                  <View key={highlight.id} style={[styles.noteCard, { backgroundColor: chrome.card }]}>
                    <Text style={[styles.where, styles.noteWhere, { color: chrome.tint }]} numberOfLines={1}>
                      {title}
                    </Text>
                    <NoteRow
                      highlight={highlight}
                      chrome={chrome}
                      lines={2}
                      onPress={() => router.push({ pathname: '/read', params: { path: highlight.path, highlight: highlight.id } })}
                    />
                  </View>
                ))}
              </View>
            ) : null}
            {hits.length ? (
              <Text style={[styles.count, { color: chrome.secondary }]}>
                {hits.length === 60 ? '60+' : hits.length} result{hits.length === 1 ? '' : 's'}
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={notes.total ? undefined : empty}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/read', params: { path: item.path, q: query } })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.hit, { backgroundColor: pressed ? chrome.cardPressed : chrome.card }]}>
            <Text style={[styles.where, { color: chrome.tint }]} numberOfLines={1}>
              {breadcrumb(item.folder)}
            </Text>
            <Text style={[styles.title, { color: chrome.text }]} numberOfLines={2}>
              {item.title}
            </Text>
            {item.snippet ? <Snippet text={item.snippet} chrome={chrome} /> : null}
          </Pressable>
        )}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingBottom: 120, gap: 10 },
  count: { fontSize: 13, fontWeight: '600', paddingHorizontal: 4, paddingTop: 6, paddingBottom: 2 },
  notes: { gap: 8, paddingBottom: 8 },
  notesHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  seeAll: { fontSize: 14, fontWeight: '600', paddingHorizontal: 4 },
  noteCard: { borderRadius: 16, overflow: 'hidden' },
  noteWhere: { paddingHorizontal: 16, paddingTop: 12, marginBottom: -4 },
  hit: { borderRadius: 16, padding: 14, gap: 4 },
  where: { fontSize: 12, fontWeight: '700', letterSpacing: 0.3 },
  title: { fontSize: 16, fontWeight: '600', lineHeight: 21 },
  snippet: { fontSize: 14, lineHeight: 20 },
  emptyWrap: { alignItems: 'center', gap: 10, paddingTop: 48, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  empty: { fontSize: 15, lineHeight: 21, textAlign: 'center', paddingTop: 8, paddingHorizontal: 16 },
  scopeRow: { flexDirection: 'row', paddingTop: 6 },
  scope: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, maxWidth: '100%' },
  scopeText: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  tagsWrap: { paddingTop: 28, gap: 10 },
  section: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, paddingHorizontal: 4 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  tagText: { fontSize: 14, fontWeight: '600' },
  tagCount: { fontSize: 12.5, fontVariant: ['tabular-nums'] },
});
