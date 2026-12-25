import * as Clipboard from 'expo-clipboard';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, SectionList, StyleSheet, Text, View } from 'react-native';

import { showActions } from '@/components/action-sheet';
import { Icon } from '@/components/icon';
import { NoteRow } from '@/components/library/note-row';
import { TOOLBAR_ICONS } from '@/components/toolbar-icons';
import { allHighlights, deleteHighlight, docTitles } from '@/lib/db';
import { shareText } from '@/lib/doc-actions';
import { openDocument } from '@/lib/navigation';
import { countNotes, groupNotes, groupsAsMarkdown, noteFolders, type NoteGroup } from '@/shared/all-notes';
import { HIGHLIGHT_COLORS, HIGHLIGHT_SWATCHES, type Highlight, type HighlightColor } from '@/shared/annotations';
import { prettifyName } from '@/shared/order';
import { useLibrary } from '@/stores/library';
import { useReaderSession } from '@/stores/reader-session';
import { toast } from '@/stores/toast';
import { useChrome, type Chrome } from '@/theme/chrome';

/**
 * Every highlight there is. Both change counters are arguments, so the list
 * follows edits to notes and to the library: see "Reading the library during
 * render" in src/lib/library.ts.
 */
function readAll(_version: number, _notesVersion: number): { highlights: Highlight[]; titles: Map<string, string> } {
  if (Platform.OS === 'web') return { highlights: [], titles: new Map() };
  return { highlights: allHighlights(), titles: docTitles() };
}

function Chip({
  label,
  selected,
  chrome,
  onPress,
  color,
}: {
  label: string;
  selected: boolean;
  chrome: Chrome;
  onPress: () => void;
  color?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? chrome.tintSoft : pressed ? chrome.cardPressed : chrome.card,
          borderColor: selected ? chrome.tint : chrome.separator,
        },
      ]}>
      {color ? <View style={[styles.dot, { backgroundColor: color }]} /> : null}
      <Text style={[styles.chipText, { color: selected ? chrome.tint : chrome.text }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const COLOR_NAMES: Record<HighlightColor, string> = { yellow: 'Yellow', green: 'Green', blue: 'Blue', pink: 'Pink' };

/** All highlights and notes in the library, by document. Tap one to open the document there. */
export default function AllNotesScreen() {
  const params = useLocalSearchParams<{ q?: string }>();
  const router = useRouter();
  const chrome = useChrome();
  const version = useLibrary((s) => s.version);
  const notesVersion = useReaderSession((s) => s.notesVersion);
  // A search carried over from the Search tab, until something is typed here.
  const [given, setGiven] = useState(params.q ?? '');
  const [typed, setTyped] = useState('');
  const query = typed || given;
  const [colors, setColors] = useState<HighlightColor[]>([]);
  const [folder, setFolder] = useState('');
  const [noted, setNoted] = useState(false);

  const { highlights, titles } = useMemo(() => readAll(version, notesVersion), [version, notesVersion]);
  const folders = useMemo(() => noteFolders(highlights), [highlights]);
  const groups = useMemo(
    () => groupNotes(highlights, titles, { query, colors, folder, noted }),
    [highlights, titles, query, colors, folder, noted],
  );
  const sections = useMemo(() => groups.map((group) => ({ group, data: group.items })), [groups]);
  const shown = countNotes(groups);
  const filtered = !!query.trim() || colors.length > 0 || !!folder || noted;

  const toggleColor = (color: HighlightColor) =>
    setColors((now) => (now.includes(color) ? now.filter((c) => c !== color) : [...now, color]));

  const clear = () => {
    setGiven('');
    setTyped('');
    setColors([]);
    setFolder('');
    setNoted(false);
  };

  const open = (h: Highlight) => openDocument(router, h.path, { highlight: h.id, inPane: false });

  const actions = (h: Highlight, here: boolean) =>
    showActions({
      title: h.exact.length > 80 ? `${h.exact.slice(0, 80)}…` : h.exact,
      message: here ? undefined : 'The document it was made in isn’t in your library now.',
      actions: [
        ...(here ? [{ label: 'Open the document here', icon: 'doc' as const, onPress: () => open(h) }] : []),
        { label: h.note.trim() ? 'Edit note' : 'Add a note', icon: 'note', onPress: () => router.push({ pathname: '/note', params: { id: h.id } }) },
        {
          label: 'Copy',
          icon: 'clipboard',
          onPress: () => void Clipboard.setStringAsync([h.exact, h.note.trim()].filter(Boolean).join('\n\n')).then(() => toast('Copied to clipboard')),
        },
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
    if (!shown) return;
    const name = folder ? `Notes from ${prettifyName(folder, true)}` : 'Notes and highlights';
    void shareText(name, groupsAsMarkdown(name, groups)).catch(() => toast('Couldn’t share the notes.', 'error'));
  };

  const header = highlights.length ? (
    <View style={styles.header}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
        {given ? <Chip label={`“${given}” ✕`} selected chrome={chrome} onPress={() => setGiven('')} /> : null}
        <Chip label="With notes" selected={noted} chrome={chrome} onPress={() => setNoted((on) => !on)} />
        {HIGHLIGHT_COLORS.map((c) => (
          <Chip
            key={c}
            label={COLOR_NAMES[c]}
            color={HIGHLIGHT_SWATCHES[c]}
            selected={colors.includes(c)}
            chrome={chrome}
            onPress={() => toggleColor(c)}
          />
        ))}
      </ScrollView>
      {folders.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
          <Chip label="All folders" selected={!folder} chrome={chrome} onPress={() => setFolder('')} />
          {folders.map((f) => (
            <Chip key={f} label={prettifyName(f, true)} selected={f === folder} chrome={chrome} onPress={() => setFolder(f === folder ? '' : f)} />
          ))}
        </ScrollView>
      ) : null}
      <Text style={[styles.count, { color: chrome.secondary }]}>
        {filtered ? `${shown} of ${highlights.length}` : highlights.length} highlight{highlights.length === 1 ? '' : 's'}
      </Text>
    </View>
  ) : null;

  const empty = (
    <View style={styles.empty}>
      <Icon name={highlights.length ? 'search' : 'highlight'} size={34} color={chrome.tertiary} />
      <Text style={[styles.emptyTitle, { color: chrome.text }]}>{highlights.length ? 'Nothing matches' : 'No highlights yet'}</Text>
      <Text style={[styles.emptyText, { color: chrome.secondary }]}>
        {highlights.length
          ? 'Try fewer words, or another colour or folder.'
          : 'Select text in a document to highlight it or add a note. Everything you mark is gathered here.'}
      </Text>
      {highlights.length ? (
        <Pressable onPress={clear} accessibilityRole="button" style={styles.clear}>
          <Text style={[styles.clearText, { color: chrome.tint }]}>Show all</Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <>
      <Stack.Screen
        options={{
          title: 'All notes',
          headerSearchBarOptions: {
            placeholder: 'Search your notes',
            autoCapitalize: 'none',
            hideWhenScrolling: false,
            onChangeText: (e) => {
              setTyped(e.nativeEvent.text);
              if (e.nativeEvent.text) setGiven('');
            },
            onCancelButtonPress: () => setTyped(''),
          },
        }}
      />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon={TOOLBAR_ICONS.share} accessibilityLabel="Export these notes as Markdown" disabled={!shown} onPress={share} />
      </Stack.Toolbar>
      <SectionList
        sections={sections}
        keyExtractor={(h) => h.id}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        style={{ backgroundColor: chrome.grouped }}
        contentContainerStyle={styles.content}
        ListHeaderComponent={header ?? undefined}
        ListEmptyComponent={empty}
        renderSectionHeader={({ section }) => <DocumentHeading group={section.group} chrome={chrome} />}
        ItemSeparatorComponent={() => (
          <View style={[styles.lineWrap, { backgroundColor: chrome.card }]}>
            <View style={[styles.line, { backgroundColor: chrome.separator }]} />
          </View>
        )}
        renderItem={({ item, index, section }) => (
          <View style={[styles.card, index === 0 && styles.first, index === section.data.length - 1 && styles.last]}>
            <NoteRow
              highlight={item}
              chrome={chrome}
              onPress={() => (section.group.here ? open(item) : actions(item, false))}
              onLongPress={() => actions(item, section.group.here)}
            />
          </View>
        )}
      />
    </>
  );
}

function DocumentHeading({ group, chrome }: { group: NoteGroup; chrome: Chrome }) {
  return (
    <View style={styles.heading} accessibilityRole="header">
      <Text style={[styles.title, { color: chrome.text }]} numberOfLines={2}>
        {group.title}
      </Text>
      <Text style={[styles.where, { color: chrome.secondary }]} numberOfLines={1}>
        {group.here ? group.where || 'Library' : 'Not in your library now'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 60 },
  header: { paddingTop: 10, gap: 10 },
  chips: { paddingHorizontal: 16, gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 240,
  },
  chipText: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  count: { fontSize: 13, fontWeight: '600', paddingHorizontal: 20, paddingTop: 2 },
  heading: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8, gap: 2 },
  title: { fontSize: 16.5, fontWeight: '700', lineHeight: 22 },
  where: { fontSize: 13 },
  card: { marginHorizontal: 16, overflow: 'hidden' },
  first: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  last: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  lineWrap: { marginHorizontal: 16 },
  line: { height: StyleSheet.hairlineWidth, marginLeft: 32 },
  empty: { alignItems: 'center', gap: 10, paddingTop: 56, paddingHorizontal: 36 },
  emptyTitle: { fontSize: 18, fontWeight: '700' },
  emptyText: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  clear: { paddingVertical: 8, paddingHorizontal: 16 },
  clearText: { fontSize: 16, fontWeight: '600' },
});
