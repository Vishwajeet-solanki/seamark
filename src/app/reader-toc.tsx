import { useRouter } from 'expo-router';
import { useMemo, useRef } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFocusedDoc, useReaderSession } from '@/stores/reader-session';
import { readerChrome, useReaderTheme } from '@/theme/chrome';

/** Contents of the document being read; the current section is marked. */
export default function ContentsSheet() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const chrome = readerChrome(useReaderTheme());
  const { title: docTitle, outline, activeId, fraction, minutes } = useFocusedDoc();
  const listRef = useRef<FlatList>(null);
  const title = docTitle || 'Contents';

  const minLevel = useMemo(() => Math.min(...outline.map((o) => o.level), 6), [outline]);
  const activeIndex = Math.max(0, outline.findIndex((o) => o.id === activeId));
  const left = Math.max(0, Math.round(minutes * (1 - fraction)));

  return (
    <View style={[styles.sheet, { backgroundColor: chrome.background }]}>
      <View style={[styles.header, { borderBottomColor: chrome.separator }]}>
        <Text style={[styles.kicker, { color: chrome.tint }]}>Contents</Text>
        <Text style={[styles.title, { color: chrome.text }]} numberOfLines={2}>
          {title}
        </Text>
        {minutes ? (
          <Text style={[styles.meta, { color: chrome.secondary }]}>
            {Math.round(fraction * 100)}% read{fraction < 0.98 && left ? ` · ${left} min left` : ''}
          </Text>
        ) : null}
      </View>
      <FlatList
        ref={listRef}
        data={outline}
        keyExtractor={(item, i) => `${item.id}:${i}`}
        initialScrollIndex={outline.length > 8 ? Math.max(0, activeIndex - 3) : undefined}
        getItemLayout={(_, index) => ({ length: 48, offset: 48 * index, index })}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: chrome.secondary }]}>This document has no headings.</Text>
        }
        renderItem={({ item }) => {
          const active = item.id === activeId;
          return (
            <Pressable
              onPress={() => {
                useReaderSession.getState().requestScroll(item.id);
                router.back();
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [
                styles.row,
                { paddingLeft: 20 + (item.level - minLevel) * 16, backgroundColor: pressed ? chrome.card : 'transparent' },
              ]}>
              <View style={[styles.marker, { backgroundColor: active ? chrome.tint : 'transparent' }]} />
              <Text
                numberOfLines={1}
                style={[
                  styles.item,
                  {
                    color: active ? chrome.tint : item.level - minLevel > 0 ? chrome.secondary : chrome.text,
                    fontWeight: active || item.level === minLevel ? '600' : '400',
                  },
                ]}>
                {item.text}
              </Text>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 14, gap: 3, borderBottomWidth: StyleSheet.hairlineWidth },
  kicker: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.7 },
  title: { fontSize: 19, fontWeight: '700' },
  meta: { fontSize: 13, marginTop: 2 },
  row: { height: 48, flexDirection: 'row', alignItems: 'center', paddingRight: 20, gap: 10 },
  marker: { position: 'absolute', left: 8, width: 3, height: 22, borderRadius: 2 },
  item: { flex: 1, fontSize: 15.5 },
  empty: { textAlign: 'center', padding: 32, fontSize: 15 },
});
