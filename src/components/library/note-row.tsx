import { Pressable, StyleSheet, Text, View } from 'react-native';

import { HIGHLIGHT_SWATCHES, type Highlight } from '@/shared/annotations';
import type { Chrome } from '@/theme/chrome';

/** One highlight in a list: its colour, its words, and the note kept with it. */
export function NoteRow({
  highlight,
  chrome,
  onPress,
  onLongPress,
  lines = 4,
}: {
  highlight: Highlight;
  chrome: Chrome;
  onPress: () => void;
  onLongPress?: () => void;
  lines?: number;
}) {
  const note = highlight.note.trim();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? chrome.cardPressed : chrome.card }]}>
      <View style={[styles.swatch, { backgroundColor: HIGHLIGHT_SWATCHES[highlight.color] }]} />
      <View style={styles.body}>
        <Text style={[styles.quote, { color: chrome.text }]} numberOfLines={lines}>
          {highlight.exact.replace(/\s+/g, ' ').trim()}
        </Text>
        {note ? (
          <Text style={[styles.note, { color: chrome.secondary }]} numberOfLines={lines + 2}>
            {note}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 13 },
  swatch: { width: 4, borderRadius: 2 },
  body: { flex: 1, gap: 6 },
  quote: { fontSize: 15.5, lineHeight: 22 },
  note: { fontSize: 14.5, lineHeight: 20 },
});
