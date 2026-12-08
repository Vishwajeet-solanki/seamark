import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { deleteHighlight, getHighlight, updateHighlight } from '@/lib/db';
import { HIGHLIGHT_COLORS, HIGHLIGHT_SWATCHES, type HighlightColor } from '@/shared/annotations';
import { useReaderSession } from '@/stores/reader-session';
import { toast } from '@/stores/toast';
import { readerChrome, useReaderTheme } from '@/theme/chrome';

/** One highlight: its words, its colour, and a note to keep with it. */
export default function NoteSheet() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const chrome = readerChrome(useReaderTheme());
  const [highlight] = useState(() => getHighlight(id));
  const [note, setNote] = useState(highlight?.note ?? '');
  const [color, setColor] = useState<HighlightColor>(highlight?.color ?? 'yellow');

  if (!highlight) {
    return (
      <View style={[styles.sheet, { backgroundColor: chrome.background, paddingBottom: insets.bottom + 24 }]}>
        <Text style={[styles.title, { color: chrome.text }]}>This highlight was deleted.</Text>
      </View>
    );
  }

  const save = () => {
    updateHighlight(id, { note: note.trim(), color });
    useReaderSession.getState().notesChanged();
    router.back();
  };

  const remove = () => {
    deleteHighlight(id);
    useReaderSession.getState().notesChanged();
    toast('Highlight deleted');
    router.back();
  };

  const ink = chrome.isDark ? '#00131A' : '#FFFFFF';

  return (
    <View style={[styles.sheet, { backgroundColor: chrome.background, paddingBottom: insets.bottom + 16 }]}>
      <Text style={[styles.kicker, { color: chrome.tint }]}>{highlight.note.trim() ? 'Note' : 'Highlight'}</Text>
      <View style={[styles.quoteBox, { borderLeftColor: HIGHLIGHT_SWATCHES[color], backgroundColor: chrome.card }]}>
        <Text style={[styles.quote, { color: chrome.text }]} numberOfLines={5} selectable>
          {highlight.exact.replace(/\s+/g, ' ').trim()}
        </Text>
      </View>
      <View style={styles.colors} accessibilityRole="radiogroup" accessibilityLabel="Colour">
        {HIGHLIGHT_COLORS.map((c) => (
          <Pressable
            key={c}
            onPress={() => setColor(c)}
            accessibilityRole="radio"
            accessibilityState={{ selected: c === color }}
            accessibilityLabel={c}
            hitSlop={6}
            style={[
              styles.swatch,
              { backgroundColor: HIGHLIGHT_SWATCHES[c], borderColor: c === color ? chrome.text : 'transparent' },
            ]}
          />
        ))}
      </View>
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Add a note…"
        placeholderTextColor={chrome.tertiary}
        multiline
        autoFocus={!highlight.note}
        textAlignVertical="top"
        style={[styles.input, { color: chrome.text, backgroundColor: chrome.card, borderColor: chrome.separator }]}
      />
      <Pressable
        onPress={save}
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, { backgroundColor: chrome.tint, opacity: pressed ? 0.85 : 1 }]}>
        <Text style={[styles.buttonText, { color: ink }]}>Save</Text>
      </Pressable>
      <Pressable onPress={remove} accessibilityRole="button" style={styles.link}>
        <Text style={[styles.linkText, { color: chrome.danger }]}>Delete highlight</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: 20, paddingTop: 24, gap: 14 },
  kicker: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.7 },
  title: { fontSize: 17, fontWeight: '600' },
  quoteBox: { borderLeftWidth: 4, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  quote: { fontSize: 15.5, lineHeight: 22 },
  colors: { flexDirection: 'row', gap: 14 },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 2.5 },
  input: {
    minHeight: 110,
    maxHeight: 220,
    fontSize: 16,
    lineHeight: 22,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'android' ? 10 : 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  button: { height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 17, fontWeight: '600' },
  link: { alignSelf: 'center', paddingVertical: 6, paddingHorizontal: 12 },
  linkText: { fontSize: 15, fontWeight: '600' },
});
