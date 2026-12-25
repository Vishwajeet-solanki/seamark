import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SheetForm } from '@/components/sheet-form';
import { useGitHubAccount } from '@/hooks/use-github-account';
import { verifyToken } from '@/lib/github';
import { forgetGitHubAccount, saveGitHubAccount, type GitHubAccount } from '@/lib/github-token';
import { looksLikeGitHubToken } from '@/shared/github';
import { toast } from '@/stores/toast';
import { useChrome, type Chrome } from '@/theme/chrome';

const TOKEN_PAGE = 'https://github.com/settings/personal-access-tokens/new';
// GitHub fills its form in from the address, which leaves only the repositories to choose.
const NEW_TOKEN = `${TOKEN_PAGE}?name=Seamark&contents=read`;

const STEPS = [
  'Tap “Create a token on GitHub” below and sign in. The name and “Contents: Read-only” are already filled in.',
  'Under “Repository access”, choose “Only select repositories” and pick yours. If an organisation owns them, choose it as “Resource owner” first.',
  'Tap “Generate token”, copy it, and paste it above.',
];

/**
 * The reader's own GitHub token, for private repositories: add one, see whose
 * it is, or remove it. It is checked with GitHub before it is kept, and kept
 * in the phone's secure storage.
 */
export default function GitHubTokenSheet() {
  const chrome = useChrome();
  const [replacing, setReplacing] = useState(false);
  const { account, reload } = useGitHubAccount();

  if (account === undefined) {
    return (
      <View style={[styles.sheet, styles.loading, { backgroundColor: chrome.background }]}>
        <ActivityIndicator color={chrome.tint} />
      </View>
    );
  }
  return account && !replacing ? (
    <Connected account={account} chrome={chrome} onReplace={() => setReplacing(true)} onRemoved={reload} />
  ) : (
    <AddToken chrome={chrome} />
  );
}

function AddToken({ chrome }: { chrome: Chrome }) {
  const router = useRouter();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const submit = async () => {
    const token = input.trim();
    if (!looksLikeGitHubToken(token)) {
      setStatus('That doesn’t look like a GitHub token. They start with “github_pat_” or “ghp_”.');
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const account = await verifyToken(token);
      await saveGitHubAccount(account);
      toast(account.login ? `Connected to GitHub as ${account.login}` : 'Connected to GitHub', 'success');
      router.back();
    } catch (err) {
      setStatus((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const create = () =>
    void WebBrowser.openBrowserAsync(NEW_TOKEN, { controlsColor: chrome.tint, toolbarColor: chrome.background }).catch(() =>
      toast(`Couldn’t open GitHub. The page is ${TOKEN_PAGE}`, 'error'),
    );

  return (
    <SheetForm
      title="Private repositories"
      description="To read your private repositories, Seamark needs a token: a limited key you make on GitHub. It is kept in this phone’s secure storage, left out of backups, and sent only to GitHub."
      value={input}
      onChangeText={setInput}
      onSubmit={() => void submit()}
      submitLabel="Connect"
      busy={busy}
      status={status}
      inputProps={{
        placeholder: 'Paste your token (github_pat_…)',
        // The steps come first: the keyboard would cover them.
        autoFocus: false,
        secureTextEntry: true,
        autoComplete: 'off',
        textContentType: 'none',
        importantForAutofill: 'no',
      }}>
      <View style={styles.steps}>
        <Text style={[styles.stepsTitle, { color: chrome.text }]}>Don’t have one yet?</Text>
        {STEPS.map((step, i) => (
          <View key={step} style={styles.numbered}>
            <Text style={[styles.step, styles.number, { color: chrome.secondary }]}>{i + 1}.</Text>
            <Text style={[styles.step, styles.stepText, { color: chrome.secondary }]}>{step}</Text>
          </View>
        ))}
        <Pressable onPress={create} accessibilityRole="link" hitSlop={6}>
          <Text style={[styles.link, { color: chrome.tint }]}>Create a token on GitHub</Text>
        </Pressable>
      </View>
    </SheetForm>
  );
}

function Connected({
  account,
  chrome,
  onReplace,
  onRemoved,
}: {
  account: GitHubAccount;
  chrome: Chrome;
  onReplace: () => void;
  onRemoved: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [now] = useState(() => Date.now());
  const expired = account.expiresAt !== null && account.expiresAt < now;
  const date = account.expiresAt === null ? null : new Date(account.expiresAt).toLocaleDateString(undefined, { dateStyle: 'long' });

  const remove = async () => {
    try {
      await forgetGitHubAccount();
      toast('GitHub token removed');
      onRemoved();
    } catch (err) {
      toast(`Couldn’t remove it: ${(err as Error).message}`, 'error');
    }
  };

  return (
    <View style={[styles.sheet, { backgroundColor: chrome.background, paddingBottom: insets.bottom + 16 }]}>
      <Text style={[styles.title, { color: chrome.text }]}>Private repositories</Text>
      <View style={[styles.card, { backgroundColor: chrome.cardPressed }]}>
        <Text style={[styles.login, { color: chrome.text }]}>{account.login ? `Connected as ${account.login}` : 'Connected to GitHub'}</Text>
        <Text style={[styles.step, { color: expired ? chrome.danger : chrome.secondary }]}>
          {date ? (expired ? `The token expired on ${date}.` : `The token works until ${date}.`) : 'The token has no end date.'}
        </Text>
      </View>
      <Text style={[styles.step, { color: chrome.secondary }]}>
        Repositories this token may read can be imported like public ones. Removing it here leaves what you imported; to end the token itself,
        revoke it on GitHub.
      </Text>
      <Pressable
        onPress={onReplace}
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, { backgroundColor: chrome.tintSoft, opacity: pressed ? 0.8 : 1 }]}>
        <Text style={[styles.buttonText, { color: chrome.tint }]}>Use another token</Text>
      </Pressable>
      <Pressable onPress={() => void remove()} accessibilityRole="button" style={styles.remove}>
        <Text style={[styles.link, { color: chrome.danger }]}>Remove the token</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: 20, paddingTop: 24, gap: 12 },
  loading: { minHeight: 200, justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '700' },
  steps: { gap: 8 },
  stepsTitle: { fontSize: 15, fontWeight: '600' },
  numbered: { flexDirection: 'row', gap: 6 },
  step: { fontSize: 14.5, lineHeight: 20 },
  number: { minWidth: 14 },
  stepText: { flex: 1 },
  link: { fontSize: 15, fontWeight: '600' },
  card: { borderRadius: 14, padding: 14, gap: 3 },
  login: { fontSize: 16.5, fontWeight: '600' },
  button: { height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  buttonText: { fontSize: 17, fontWeight: '600' },
  remove: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 12 },
});
