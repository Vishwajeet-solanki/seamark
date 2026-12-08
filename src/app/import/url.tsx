import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';

import { SheetForm } from '@/components/sheet-form';
import { getDoc } from '@/lib/db';
import { ImportError, importFromUrl } from '@/lib/import/importers';
import { updateFromSource } from '@/lib/library-actions';
import { openDocument } from '@/lib/navigation';
import { findLinkSource } from '@/lib/sources';
import { basename } from '@/shared/paths';
import { useLibrary } from '@/stores/library';
import { toast } from '@/stores/toast';
import { useChrome } from '@/theme/chrome';

export default function ImportFromUrl() {
  const { into = '' } = useLocalSearchParams<{ into?: string }>();
  const router = useRouter();
  const chrome = useChrome();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clip, setClip] = useState<string | null>(null);

  useEffect(() => {
    Clipboard.getStringAsync()
      .then((text) => {
        const t = text.trim();
        if (/^https?:\/\/\S+$/i.test(t)) setClip(t);
      })
      .catch(() => {});
  }, []);

  // Added before: updating that document beats a second copy.
  const submit = () => {
    const existing = /^https?:\/\//i.test(url.trim()) ? findLinkSource(url) : null;
    if (!existing) {
      void addNow();
      return;
    }
    const title = getDoc(existing.path)?.title ?? basename(existing.path);
    Alert.alert('Already in your library', `“${title}” came from this link. Check it for updates instead?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Add a copy', onPress: () => void addNow() },
      {
        text: 'Check for updates',
        onPress: () => {
          router.dismiss();
          void updateFromSource(existing.path);
        },
      },
    ]);
  };

  const addNow = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await importFromUrl(url, into);
      await useLibrary.getState().refresh();
      toast('Added to your library', 'success');
      router.dismiss();
      openDocument(router, result.docs[0]!);
    } catch (err) {
      setError(err instanceof ImportError ? err.message : `Couldn’t download it: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SheetForm
      title="Add from a link"
      description="The address of a Markdown file. Links to files on GitHub, GitLab and Gist pages work too."
      value={url}
      onChangeText={setUrl}
      onSubmit={submit}
      submitLabel="Add document"
      busy={busy}
      status={error}
      inputProps={{ placeholder: 'https://…/README.md', keyboardType: 'url', textContentType: 'URL' }}>
      {clip && !url ? (
        <Pressable onPress={() => setUrl(clip)} accessibilityRole="button">
          <Text style={[styles.clip, { color: chrome.tint }]} numberOfLines={1}>
            Paste {clip}
          </Text>
        </Pressable>
      ) : null}
    </SheetForm>
  );
}

const styles = StyleSheet.create({
  clip: { fontSize: 15, fontWeight: '500' },
});
