import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ReaderView } from '@/components/reader/reader-view';
import { useSplitView } from '@/stores/split-view';
import { useChrome, type Chrome } from '@/theme/chrome';

/** Wide enough for the library and a document side by side (tablets, unfolded foldables). */
const SPLIT_WIDTH = 720;

function ReadingPane({ chrome }: { chrome: Chrome }) {
  const selected = useSplitView((s) => s.selected);
  if (!selected) {
    return (
      <View style={[styles.placeholder, { backgroundColor: chrome.background }]}>
        <Icon name="book" size={44} color={chrome.tertiary} />
        <Text style={[styles.placeholderTitle, { color: chrome.text }]}>Choose a document</Text>
        <Text style={[styles.placeholderText, { color: chrome.secondary }]}>It opens here, beside your library.</Text>
      </View>
    );
  }
  return (
    <ReaderView
      key={`${selected.path}:${selected.nonce}`}
      path={selected.path}
      anchor={selected.anchor}
      q={selected.q}
      highlight={selected.highlight}
      embedded
    />
  );
}

/**
 * The Library tab: a stack of folders. On a wide screen the stack keeps a
 * column on the left and documents open in a reading pane beside it.
 */
export default function LibraryStack() {
  const chrome = useChrome();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const split = Platform.OS !== 'web' && width >= SPLIT_WIDTH;
  const wasSplit = useRef(split);

  useEffect(() => {
    useSplitView.getState().setActive(split);
    // Folded up (or rotated narrow) with a document open: carry on reading it full screen.
    if (wasSplit.current && !split) {
      const open = useSplitView.getState().selected;
      useSplitView.getState().clear();
      if (open) router.push({ pathname: '/read', params: { path: open.path } });
    }
    wasSplit.current = split;
  }, [split, router]);

  useEffect(() => () => useSplitView.getState().setActive(false), []);

  const stack = (
    <Stack
      screenOptions={{
        headerTintColor: chrome.tint,
        headerLargeTitle: true,
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: chrome.grouped },
      }}>
      <Stack.Screen name="index" options={{ title: 'Library' }} />
      <Stack.Screen name="folder" options={{ title: '' }} />
    </Stack>
  );

  // One tree either way, so the folder stack survives folding and unfolding.
  return (
    <View style={[styles.row, { backgroundColor: chrome.grouped }]}>
      <View style={split ? { width: Math.min(440, Math.max(320, Math.round(width * 0.38))) } : styles.pane}>{stack}</View>
      {split ? (
        <>
          <View style={[styles.divider, { backgroundColor: chrome.separator }]} />
          <View style={styles.pane}>
            <ReadingPane chrome={chrome} />
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row' },
  divider: { width: StyleSheet.hairlineWidth },
  pane: { flex: 1 },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 32 },
  placeholderTitle: { fontSize: 19, fontWeight: '700' },
  placeholderText: { fontSize: 15 },
});
