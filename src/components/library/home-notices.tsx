import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { backupState, snoozeBackup, startBackupClock } from '@/lib/backup-state';
import { draftedDocs } from '@/lib/db';
import { exportFolder } from '@/lib/library-actions';
import { backupReminder } from '@/shared/backup-reminder';
import { timeAgo } from '@/shared/drafts';
import { useLibrary } from '@/stores/library';
import { useSettings } from '@/stores/settings';
import type { Chrome } from '@/theme/chrome';

import { Icon } from '../icon';

/**
 * What needs the reader's attention, or nothing at all. `version` (the
 * library's change counter) and `looked` (goes up when the screen comes back)
 * are arguments so both re-read it: see "Reading the library during render"
 * in src/lib/library.ts.
 */
function readNotices(documents: number, every: number, _version: number, _looked: number) {
  const now = Date.now();
  return {
    drafts: draftedDocs().map((d) => ({ ...d, when: timeAgo(d.updatedAt, now) })),
    reminder: backupReminder(backupState(), every, documents, now),
  };
}

/** Writing that was never saved, and (now and then) a reminder to back up, at the top of the library. */
export function HomeNotices({ documents, chrome }: { documents: number; chrome: Chrome }) {
  const router = useRouter();
  const version = useLibrary((s) => s.version);
  const every = useSettings((s) => s.backupEvery);
  const [looked, setLooked] = useState(0);
  useFocusEffect(useCallback(() => setLooked((n) => n + 1), []));
  useEffect(() => {
    if (documents) startBackupClock();
  }, [documents]);

  const { drafts, reminder } = useMemo(() => readNotices(documents, every, version, looked), [documents, every, version, looked]);
  if (!drafts.length && !reminder) return null;

  const later = () => {
    snoozeBackup();
    setLooked((n) => n + 1);
  };

  return (
    <View style={styles.wrap}>
      {drafts.map((draft) => (
        <Pressable
          key={draft.path}
          onPress={() => router.push({ pathname: '/edit', params: { path: draft.path } })}
          accessibilityRole="button"
          accessibilityHint="Opens the editor"
          style={({ pressed }) => [styles.card, styles.row, { backgroundColor: pressed ? chrome.cardPressed : chrome.card }]}>
          <Icon name="edit" size={22} color={chrome.tint} />
          <View style={styles.body}>
            <Text style={[styles.title, { color: chrome.text }]} numberOfLines={2}>
              Unsaved changes in “{draft.title}”
            </Text>
            <Text style={[styles.meta, { color: chrome.secondary }]}>Written {draft.when}. Tap to carry on.</Text>
          </View>
          <Icon name="chevron" size={14} color={chrome.tertiary} weight="semibold" />
        </Pressable>
      ))}
      {reminder ? (
        <View style={[styles.card, { backgroundColor: chrome.card }]}>
          <View style={styles.row}>
            <Icon name="backup" size={22} color={chrome.tint} />
            <View style={styles.body}>
              <Text style={[styles.title, { color: chrome.text }]}>Time for a backup?</Text>
              <Text style={[styles.meta, { color: chrome.secondary }]}>
                {reminder} Your documents and notes are only on this phone, so a copy somewhere else keeps them safe.
              </Text>
            </View>
          </View>
          <View style={styles.buttons}>
            <Pressable onPress={later} accessibilityRole="button" style={({ pressed }) => [styles.button, { opacity: pressed ? 0.6 : 1 }]}>
              <Text style={[styles.buttonText, { color: chrome.secondary }]}>Later</Text>
            </Pressable>
            <Pressable
              onPress={() => void exportFolder('')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.button, { backgroundColor: chrome.tintSoft, opacity: pressed ? 0.7 : 1 }]}>
              <Text style={[styles.buttonText, { color: chrome.tint }]}>Back up…</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 10, gap: 10 },
  card: { borderRadius: 16, paddingHorizontal: 16, paddingVertical: 13, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  body: { flex: 1, gap: 2 },
  title: { fontSize: 15.5, fontWeight: '600', lineHeight: 21 },
  meta: { fontSize: 13.5, lineHeight: 19 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  button: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 11 },
  buttonText: { fontSize: 15, fontWeight: '600' },
});
