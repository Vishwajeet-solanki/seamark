import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { getDoc } from '@/lib/db';
import { folderTitle } from '@/lib/library';
import { allFolders, entryKind, moveEntry } from '@/lib/library-fs';
import { checkMove, UNCLASSIFIED } from '@/shared/library-rules';
import { prettifyName } from '@/shared/order';
import { basename, dirname } from '@/shared/paths';
import { useLibrary } from '@/stores/library';
import { toast } from '@/stores/toast';
import { useChrome } from '@/theme/chrome';

// Deeper folders line up here, so their names still have room on a phone.
const MAX_INDENT = 8;

interface Row {
  path: string;
  label: string;
  depth: number;
  allowed: boolean;
  /** The folder the item is in now. */
  current: boolean;
}

/** "Move to…": every folder of the library as a tree; tap one to move the item there. */
export default function MoveSheet() {
  const { path = '' } = useLocalSearchParams<{ path: string }>();
  const router = useRouter();
  const chrome = useChrome();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [isFolder] = useState(() => entryKind(path) === 'folder');
  const [title] = useState(() => (isFolder ? folderTitle(path) : (getDoc(path)?.title ?? prettifyName(basename(path), false))));

  const rows = useMemo<Row[]>(() => {
    const here = dirname(path);
    const row = (dest: string, label: string, depth: number): Row => ({
      path: dest,
      label,
      depth,
      allowed: checkMove(path, isFolder, dest).ok,
      current: dest === here,
    });
    // Documents always live in a folder; only folders can go to the top level.
    const folders = allFolders().map((f) => row(f.path, prettifyName(f.name, true), isFolder ? f.depth + 1 : f.depth));
    return isFolder ? [row('', 'Library (top level)', 0), ...folders] : folders;
  }, [path, isFolder]);

  const move = async (dest: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const target = await moveEntry(path, dest);
      useLibrary.getState().recordRename(path, target);
      toast(`Moved to ${dest ? `“${prettifyName(basename(dest), true)}”` : 'the top level'}`, 'success');
      router.back();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.sheet, { backgroundColor: chrome.background }]}>
      <View style={[styles.header, { borderBottomColor: chrome.separator }]}>
        <Text style={[styles.kicker, { color: chrome.tint }]}>Move to</Text>
        <Text style={[styles.title, { color: chrome.text }]} numberOfLines={2}>
          {title}
        </Text>
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.path || '(top)'}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: chrome.secondary }]}>Create a folder first, from the + menu.</Text>
        }
        renderItem={({ item }) => (
          <Pressable
            disabled={!item.allowed || busy}
            onPress={() => void move(item.path)}
            accessibilityRole="button"
            accessibilityState={{ disabled: !item.allowed }}
            style={({ pressed }) => [
              styles.row,
              { paddingLeft: 18 + Math.min(item.depth, MAX_INDENT) * 18, opacity: item.allowed ? 1 : 0.4, backgroundColor: pressed ? chrome.card : 'transparent' },
            ]}>
            <Icon name={item.path ? (item.path === UNCLASSIFIED ? 'unclassified' : 'folder') : 'library'} size={20} color={chrome.tint} />
            <Text style={[styles.label, { color: chrome.text }]} numberOfLines={1}>
              {item.label}
            </Text>
            {item.current ? <Text style={[styles.reason, { color: chrome.tertiary }]}>Current</Text> : null}
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 14, gap: 3, borderBottomWidth: StyleSheet.hairlineWidth },
  kicker: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.7 },
  title: { fontSize: 19, fontWeight: '700' },
  row: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 18 },
  label: { flex: 1, fontSize: 16 },
  reason: { fontSize: 13 },
  empty: { textAlign: 'center', padding: 32, fontSize: 15 },
});
