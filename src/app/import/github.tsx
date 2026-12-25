import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { SheetForm } from '@/components/sheet-form';
import { useGitHubAccount } from '@/hooks/use-github-account';
import { ImportError, importFromGitHub } from '@/lib/import/importers';
import { folderTitle } from '@/lib/library';
import { updateFromSource } from '@/lib/library-actions';
import { findRepoSource } from '@/lib/sources';
import { parseGitHubRepo } from '@/shared/github';
import { useLibrary } from '@/stores/library';
import { toast } from '@/stores/toast';
import { useChrome } from '@/theme/chrome';

const EXAMPLES = ['github.com/owner/repo', 'owner/repo', 'github.com/owner/repo/tree/main/docs'];

export default function ImportFromGitHub() {
  const { into = '' } = useLocalSearchParams<{ into?: string }>();
  const router = useRouter();
  const chrome = useChrome();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const { account } = useGitHubAccount();
  const parsed = parseGitHubRepo(input);

  // Imported before: bringing that folder up to date beats a second copy.
  const submit = () => {
    const existing = parsed ? findRepoSource(parsed) : null;
    if (!existing) {
      void importNow();
      return;
    }
    Alert.alert('Already in your library', `“${folderTitle(existing.path)}” came from this repository. Bring it up to date instead?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Import a copy', onPress: () => void importNow() },
      {
        text: 'Check for updates',
        onPress: () => {
          router.dismiss();
          void updateFromSource(existing.path);
        },
      },
    ]);
  };

  const importNow = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const result = await importFromGitHub(input, setStatus, into);
      setStatus('Adding to your library…');
      await useLibrary.getState().refresh();
      const n = result.docs.length;
      toast(`Imported ${n} document${n === 1 ? '' : 's'}`, 'success');
      router.dismiss();
      if (result.folder) router.push({ pathname: '/folder', params: { path: result.folder } });
    } catch (err) {
      setStatus(err instanceof ImportError ? err.message : `Import failed: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const target = parsed
    ? `${parsed.owner}/${parsed.repo}${parsed.branch ? ` @ ${parsed.branch}` : ''}${parsed.subdir ? ` › ${parsed.subdir}` : ''}`
    : null;

  return (
    <SheetForm
      title="Import from GitHub"
      description="Seamark downloads the repository and keeps its Markdown documents and images. Link to a folder to import just that folder."
      value={input}
      onChangeText={setInput}
      onSubmit={submit}
      submitLabel="Import"
      busy={busy}
      status={status ?? (target ? `Will import ${target}` : null)}
      inputProps={{ placeholder: 'owner/repo or a GitHub link', keyboardType: 'url' }}>
      {!input ? (
        <View style={styles.examples}>
          {EXAMPLES.map((ex) => (
            <Text key={ex} style={[styles.example, { color: chrome.tertiary }]}>
              e.g. {ex}
            </Text>
          ))}
        </View>
      ) : null}
      {account !== undefined ? (
        <Pressable onPress={() => router.push('/github-token')} accessibilityRole="button" hitSlop={6}>
          <Text style={[styles.account, { color: chrome.tint }]}>
            {account ? `Connected as ${account.login || 'GitHub user'}` : 'Private repository? Add a GitHub token'}
          </Text>
        </Pressable>
      ) : null}
    </SheetForm>
  );
}

const styles = StyleSheet.create({
  examples: { gap: 2 },
  example: { fontSize: 14 },
  account: { fontSize: 15, fontWeight: '600' },
});
