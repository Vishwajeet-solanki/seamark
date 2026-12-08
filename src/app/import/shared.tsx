import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { clearSharedPayloads, getResolvedSharedPayloadsAsync } from 'expo-sharing';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ImportError, importShared } from '@/lib/import/importers';
import { UNCLASSIFIED } from '@/shared/library-rules';
import { useLibrary } from '@/stores/library';
import { toast } from '@/stores/toast';
import { useChrome } from '@/theme/chrome';

/**
 * Content shared to Seamark from another app's share sheet (files, Markdown
 * text, a link to a Markdown file): add it to the library and open it.
 */
export default function IncomingShare() {
  // `at` changes with every share, so a second share re-runs the import even if this screen is still up.
  const { at } = useLocalSearchParams<{ at?: string }>();
  const router = useRouter();
  const chrome = useChrome();
  // The error belongs to one share: a newer share starts with a clean screen.
  const [failure, setFailure] = useState<{ at: string | undefined; message: string } | null>(null);
  const error = failure && failure.at === at ? failure.message : null;

  useEffect(() => {
    let live = true;
    const setError = (message: string) => setFailure({ at, message });
    (async () => {
      try {
        const payloads = await getResolvedSharedPayloadsAsync();
        let result;
        try {
          result = await importShared(payloads);
        } finally {
          // Clearing deletes the shared files, so only once they have been copied.
          clearSharedPayloads();
        }
        await useLibrary.getState().refresh();
        if (!live) return;
        const n = result.docs.length;
        toast(`Added ${n} document${n === 1 ? '' : 's'}`, 'success');
        if (result.folder) router.replace({ pathname: '/folder', params: { path: result.folder } });
        else if (n === 1) router.replace({ pathname: '/read', params: { path: result.docs[0]! } });
        else router.replace({ pathname: '/folder', params: { path: UNCLASSIFIED } });
      } catch (err) {
        if (live) setError(err instanceof ImportError ? err.message : `Couldn’t add what was shared: ${(err as Error).message}`);
      }
    })();
    return () => {
      live = false;
    };
  }, [at, router]);

  return (
    <View style={[styles.wrap, { backgroundColor: chrome.background }]}>
      <Stack.Screen options={{ title: error ? 'Couldn’t add it' : 'Adding…' }} />
      {error ? (
        <>
          <Text style={[styles.text, { color: chrome.text }]}>{error}</Text>
          <Pressable onPress={() => router.replace('/')} style={[styles.button, { backgroundColor: chrome.tint }]}>
            <Text style={styles.buttonText}>Go to the library</Text>
          </Pressable>
        </>
      ) : (
        <ActivityIndicator color={chrome.tint} size="large" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16 },
  text: { fontSize: 16, textAlign: 'center', lineHeight: 22 },
  button: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
