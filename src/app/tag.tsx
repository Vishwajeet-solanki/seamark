import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { DocRow, Separator } from '@/components/library/entry-rows';
import { docsWithTag, progressByPath } from '@/lib/db';
import { docEntry } from '@/lib/library';
import { useLibrary } from '@/stores/library';
import { useChrome } from '@/theme/chrome';

/**
 * Documents carrying a tag. `version` (the library's change counter) is an
 * argument so the list follows the index: see "Reading the library during
 * render" in src/lib/library.ts.
 */
function readTagged(tag: string, _version: number) {
  const progress = progressByPath();
  return docsWithTag(tag).map((d) => docEntry(d, progress));
}

/** Every document carrying one tag, in its frontmatter or its text. */
export default function TagScreen() {
  const { name = '' } = useLocalSearchParams<{ name: string }>();
  const router = useRouter();
  const chrome = useChrome();
  const version = useLibrary((s) => s.version);
  const docs = useMemo(() => readTagged(name, version), [name, version]);

  return (
    <>
      <Stack.Screen options={{ title: `#${name}` }} />
      <FlatList
        data={docs}
        keyExtractor={(d) => d.path}
        contentInsetAdjustmentBehavior="automatic"
        style={{ backgroundColor: chrome.grouped }}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <Text style={[styles.count, { color: chrome.secondary }]}>
            {docs.length} document{docs.length === 1 ? '' : 's'}
          </Text>
        }
        ListEmptyComponent={<Text style={[styles.empty, { color: chrome.secondary }]}>No documents carry this tag any more.</Text>}
        ItemSeparatorComponent={() => (
          <View style={{ backgroundColor: chrome.card }}>
            <Separator chrome={chrome} />
          </View>
        )}
        renderItem={({ item, index }) => (
          <View style={[styles.card, index === 0 && styles.first, index === docs.length - 1 && styles.last]}>
            <DocRow
              entry={item}
              chrome={chrome}
              onPress={() => router.push({ pathname: '/read', params: { path: item.path } })}
              onLongPress={() => {}}
            />
          </View>
        )}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 120 },
  count: { fontSize: 14, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 },
  card: { marginHorizontal: 16, overflow: 'hidden' },
  first: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  last: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  empty: { textAlign: 'center', padding: 32, fontSize: 15 },
});
