import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useEvent } from '@/hooks/use-event';
import { deleteDraft, getDoc, getDraft, saveDraft } from '@/lib/db';
import { currentText, saveDocumentText } from '@/lib/editing';
import { linkedSourceOf } from '@/lib/linked';
import { DRAFT_EVERY, draftOffer, timeAgo } from '@/shared/drafts';
import { hashText } from '@/shared/hash';
import {
  insertCodeBlock,
  insertLink,
  toggleLinePrefix,
  wrapSelection,
  type EditResult,
  type Selection,
} from '@/shared/markdown-edit';
import { basename } from '@/shared/paths';
import { useLibrary } from '@/stores/library';
import { toast } from '@/stores/toast';
import { useChrome } from '@/theme/chrome';

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });

interface Tool {
  label: string;
  hint: string;
  run: (text: string, selection: Selection) => EditResult;
}

const TOOLS: Tool[] = [
  { label: 'H', hint: 'Heading', run: (t, s) => toggleLinePrefix(t, s, '## ') },
  { label: 'B', hint: 'Bold', run: (t, s) => wrapSelection(t, s, '**') },
  { label: 'I', hint: 'Italic', run: (t, s) => wrapSelection(t, s, '_') },
  { label: '•', hint: 'Bulleted list', run: (t, s) => toggleLinePrefix(t, s, '- ') },
  { label: '1.', hint: 'Numbered list', run: (t, s) => toggleLinePrefix(t, s, '1. ') },
  { label: '☐', hint: 'Checklist', run: (t, s) => toggleLinePrefix(t, s, '- [ ] ') },
  { label: '❝', hint: 'Quote', run: (t, s) => toggleLinePrefix(t, s, '> ') },
  { label: '`', hint: 'Code', run: (t, s) => wrapSelection(t, s, '`', '`', 'code') },
  { label: '{ }', hint: 'Code block', run: insertCodeBlock },
  { label: 'Link', hint: 'Link', run: insertLink },
];

/**
 * A plain Markdown editor for quick changes and new notes: the text, and a
 * row of formatting buttons above the keyboard. Saving re-indexes the
 * document and reloads it wherever it is open.
 *
 * What isn't saved yet is stored as a draft every few seconds, and at once
 * when the app goes to the background: if the phone closes the app, opening
 * the document's editor again offers it back.
 */
export default function EditScreen() {
  const { path = '', fresh } = useLocalSearchParams<{ path: string; fresh?: string }>();
  const router = useRouter();
  const chrome = useChrome();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState<string | null>(null);
  const [original, setOriginal] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const selection = useRef<Selection>({ start: 0, end: 0 });
  const [forced, setForced] = useState<Selection | undefined>(undefined);
  const leaving = useRef(false);
  /** The draft in the database, as far as this editor knows (null: none). */
  const stored = useRef<string | null>(null);
  const [title] = useState(() => getDoc(path)?.title ?? basename(path));
  const [linked] = useState(() => !!linkedSourceOf(path));
  const dirty = text !== null && text !== original;

  useEffect(() => {
    let live = true;
    currentText(path)
      .then((content) => {
        if (!live) return;
        if (content === null) throw new Error('it is no longer in the library.');
        setText(content);
        setOriginal(content);
        // A new note: the cursor goes after its title, ready to write.
        if (fresh) setForced({ start: content.length, end: content.length });

        const draft = getDraft(path);
        const offer = draftOffer(draft, content, hashText(content));
        if (!draft || offer === 'none') {
          if (draft) deleteDraft(path);
          return;
        }
        const when = timeAgo(draft.updatedAt, Date.now());
        Alert.alert(
          'Restore your unsaved changes?',
          offer === 'conflict'
            ? `You were editing this document ${when}, and it has changed since. Restoring brings back your version; nothing is replaced until you save.`
            : `Seamark closed while you were editing this document ${when}. What you wrote was kept.`,
          [
            { text: 'Discard them', style: 'destructive', onPress: () => deleteDraft(path) },
            {
              text: 'Restore',
              onPress: () => {
                stored.current = draft.text;
                setText(draft.text);
              },
            },
          ],
          // The answer decides the draft's fate, so a tap beside the question isn't one.
          { cancelable: false },
        );
      })
      .catch((err: unknown) => live && setError(err instanceof Error ? err.message : String(err)));
    return () => {
      live = false;
    };
  }, [path, fresh]);

  const keepDraft = useEvent(() => {
    if (leaving.current || text === null) return;
    try {
      if (dirty) {
        if (stored.current === text) return;
        saveDraft({ path, text, base: hashText(original), updatedAt: Date.now() });
        stored.current = text;
      } else if (stored.current !== null) {
        // Changed back to how it was: nothing left to restore.
        deleteDraft(path);
        stored.current = null;
      }
    } catch {
      // the next one, in a few seconds, tries again
    }
  });

  useEffect(() => {
    const timer = setInterval(keepDraft, DRAFT_EVERY);
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') keepDraft();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
      // Closed some other way than Save or Discard (a link opened over it): kept.
      keepDraft();
    };
  }, [keepDraft]);

  const close = useEvent(() => {
    leaving.current = true;
    deleteDraft(path);
    if (fresh) router.replace({ pathname: '/read', params: { path } });
    else router.back();
  });

  const leave = useEvent(() => {
    if (!dirty) {
      close();
      return;
    }
    Alert.alert('Discard your changes?', 'What you changed since the last save will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: close },
    ]);
  });

  // Android's back button asks first, too.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (leaving.current || !dirty) return false;
      leave();
      return true;
    });
    return () => sub.remove();
  }, [dirty, leave]);

  /** Asks before saving over a version newer than the one this edit started from. */
  const replaceNewer = () =>
    new Promise<boolean>((resolve) =>
      Alert.alert(
        'This document changed while you were editing',
        'Saving replaces the newer version with yours.',
        [
          { text: 'Keep editing', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Replace it', style: 'destructive', onPress: () => resolve(true) },
        ],
        { cancelable: false },
      ),
    );

  const save = async () => {
    if (text === null || saving) return;
    setSaving(true);
    try {
      const now = await currentText(path);
      if (now !== null && now !== original && now !== text && !(await replaceNewer())) return;
      const { linkedError } = await saveDocumentText(path, text);
      setOriginal(text);
      useLibrary.getState().docsChanged([path]);
      if (linkedError) toast(`Saved in Seamark, but not in your phone folder: ${linkedError}`, 'error');
      else toast('Saved', 'success');
      close();
    } catch (err) {
      toast(`Couldn’t save: ${(err as Error).message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const apply = (tool: Tool) => {
    if (text === null) return;
    const result = tool.run(text, selection.current);
    setText(result.text);
    selection.current = result.selection;
    // The selection goes in once the new text has (a selection past the old text's end is refused).
    requestAnimationFrame(() => setForced(result.selection));
  };

  return (
    <View style={[styles.flex, { backgroundColor: chrome.background }]}>
      <Stack.Screen
        options={{
          title: fresh ? 'New note' : 'Edit',
          headerTintColor: chrome.tint,
          gestureEnabled: !dirty,
          headerLeft: () => (
            <Pressable onPress={leave} accessibilityRole="button" hitSlop={8} style={styles.headerButton}>
              <Text style={[styles.headerText, { color: chrome.tint }]}>Cancel</Text>
            </Pressable>
          ),
          headerRight: () => (
            <Pressable
              onPress={() => void save()}
              disabled={!dirty && !fresh}
              accessibilityRole="button"
              hitSlop={8}
              style={[styles.headerButton, { opacity: dirty || fresh ? 1 : 0.4 }]}>
              {saving ? (
                <ActivityIndicator color={chrome.tint} />
              ) : (
                <Text style={[styles.headerText, styles.headerSave, { color: chrome.tint }]}>Save</Text>
              )}
            </Pressable>
          ),
        }}
      />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 44}>
        <Text style={[styles.caption, { color: chrome.secondary }]} numberOfLines={1}>
          {title}
          {linked ? ' · saved to your phone folder too' : ''}
        </Text>
        {error ? (
          <Text style={[styles.error, { color: chrome.danger }]}>Couldn’t open the document: {error}</Text>
        ) : text === null ? (
          <ActivityIndicator style={styles.loading} color={chrome.tint} />
        ) : (
          <TextInput
            value={text}
            onChangeText={setText}
            selection={forced}
            onSelectionChange={(e) => {
              selection.current = e.nativeEvent.selection;
              if (forced) setForced(undefined);
            }}
            multiline
            autoFocus={!!fresh}
            autoCapitalize="sentences"
            textAlignVertical="top"
            scrollEnabled
            placeholder="Write in Markdown…"
            placeholderTextColor={chrome.tertiary}
            style={[styles.input, { color: chrome.text }]}
          />
        )}
        <View style={[styles.tools, { borderTopColor: chrome.separator, backgroundColor: chrome.card, paddingBottom: Platform.OS === 'ios' ? 6 : insets.bottom + 6 }]}>
          <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toolRow}>
            {TOOLS.map((tool) => (
              <Pressable
                key={tool.hint}
                onPress={() => apply(tool)}
                accessibilityRole="button"
                accessibilityLabel={tool.hint}
                style={({ pressed }) => [styles.tool, { backgroundColor: pressed ? chrome.cardPressed : chrome.grouped }]}>
                <Text
                  style={[
                    styles.toolText,
                    { color: chrome.text },
                    tool.label === 'B' && { fontWeight: '800' },
                    tool.label === 'I' && { fontStyle: 'italic' },
                  ]}>
                  {tool.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerButton: { paddingHorizontal: 6, paddingVertical: 4, minWidth: 44, alignItems: 'center' },
  headerText: { fontSize: 17 },
  headerSave: { fontWeight: '600' },
  caption: { fontSize: 12.5, fontWeight: '600', paddingHorizontal: 16, paddingTop: 10 },
  error: { padding: 20, fontSize: 15 },
  loading: { marginTop: 40 },
  input: { flex: 1, fontFamily: MONO, fontSize: 15, lineHeight: 22, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 24 },
  tools: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  toolRow: { paddingHorizontal: 10, gap: 8 },
  tool: { minWidth: 40, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  toolText: { fontSize: 16, fontWeight: '600' },
});
