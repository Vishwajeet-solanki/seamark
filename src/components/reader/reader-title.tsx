import { StyleSheet, Text, View } from 'react-native';

import { useReaderSession } from '@/stores/reader-session';
import type { Chrome } from '@/theme/chrome';

/** Header title: the document's title over "n min left · 42%". */
export function ReaderTitle({ path, title, chrome }: { path: string; title: string; chrome: Chrome }) {
  const doc = useReaderSession((s) => s.docs[path]);
  const fraction = doc?.fraction ?? 0;
  const minutes = doc?.minutes ?? 0;
  const left = Math.max(0, Math.round(minutes * (1 - fraction)));
  const pct = Math.round(fraction * 100);
  const subtitle = !minutes
    ? ''
    : fraction >= 0.98
      ? 'Finished'
      : fraction < 0.01
        ? `${minutes} min read`
        : `${left ? `${left} min left` : 'Almost done'} · ${pct}%`;
  return (
    <View style={styles.wrap} accessibilityRole="header" accessibilityLabel={`${title}. ${subtitle}`}>
      <Text style={[styles.title, { color: chrome.text }]} numberOfLines={1}>
        {title}
      </Text>
      {subtitle ? (
        <Text style={[styles.subtitle, { color: chrome.secondary }]} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', maxWidth: 240 },
  title: { fontSize: 15, fontWeight: '600' },
  subtitle: { fontSize: 11.5, fontWeight: '500', fontVariant: ['tabular-nums'], marginTop: 1 },
});
