import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ImportError, importIncoming } from '@/lib/import/importers';
import { useLibrary } from '@/stores/library';
import { useChrome } from '@/theme/chrome';

/** A file another app opened in Seamark: copy it into the library and open it. */
export default function IncomingFile() {
  const { uri } = useLocalSearchParams<{ uri: string }>();
  const router = useRouter();
  const chrome = useChrome();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        if (!uri) throw new ImportError('Nothing to open.');
        const result = await importIncoming(uri);
        await useLibrary.getState().refresh();
        if (!live) return;
        if (result.folder) router.replace({ pathname: '/folder', params: { path: result.folder } });
        else router.replace({ pathname: '/read', params: { path: result.docs[0]! } });
      } catch (err) {
        if (live) setError(err instanceof ImportError ? err.message : `Couldn’t open the file: ${(err as Error).message}`);
      }
    })();
    return () => {
      live = false;
    };
  }, [uri, router]);

  return (
    <View style={[styles.wrap, { backgroundColor: chrome.background }]}>
      <Stack.Screen options={{ title: error ? 'Couldn’t open' : 'Opening…' }} />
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
