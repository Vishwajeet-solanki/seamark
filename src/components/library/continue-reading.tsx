import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { RecentDoc } from '@/lib/db';
import { prettifyName } from '@/shared/order';
import { basename } from '@/shared/paths';
import type { Chrome } from '@/theme/chrome';

import { ProgressTrack } from './entry-rows';

/** The documents being read, newest first, as cards to jump back in. */
export function ContinueReading({
  docs,
  chrome,
  onOpen,
}: {
  docs: RecentDoc[];
  chrome: Chrome;
  onOpen: (path: string) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
      {docs.map((doc) => {
        const left = Math.max(1, Math.round(doc.minutes * (1 - doc.fraction)));
        const where = doc.folder ? prettifyName(basename(doc.folder), true) : 'Library';
        return (
          <Pressable
            key={doc.path}
            onPress={() => onOpen(doc.path)}
            accessibilityRole="button"
            accessibilityLabel={`Continue ${doc.title}, ${Math.round(doc.fraction * 100)} percent read`}
            style={({ pressed }) => [
              styles.card,
              { backgroundColor: pressed ? chrome.cardPressed : chrome.card, borderColor: chrome.separator },
            ]}>
            <Text style={[styles.where, { color: chrome.tint }]} numberOfLines={1}>
              {where}
            </Text>
            <Text style={[styles.title, { color: chrome.text }]} numberOfLines={3}>
              {doc.title}
            </Text>
            <View style={styles.footer}>
              <ProgressTrack value={doc.finished ? 1 : doc.fraction} chrome={chrome} />
              <Text style={[styles.left, { color: chrome.tertiary }]}>
                {doc.finished ? 'Finished' : doc.fraction < 0.02 ? `${doc.minutes} min` : `${left} min left`}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: { paddingHorizontal: 16, gap: 12 },
  card: {
    width: 220,
    minHeight: 132,
    padding: 14,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'space-between',
    gap: 6,
  },
  where: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  title: { fontSize: 16, fontWeight: '600', lineHeight: 21, flexShrink: 1 },
  footer: { gap: 6 },
  left: { fontSize: 12, fontWeight: '500' },
});
