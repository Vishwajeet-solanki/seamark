import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showActions } from '@/components/action-sheet';
import { Icon, type IconName } from '@/components/icon';
import { allSources, getDoc, type SourceKind } from '@/lib/db';
import { folderTitle } from '@/lib/library';
import { confirmUnlink, syncNow, updateFromSource } from '@/lib/library-actions';
import { linkedSourceOf, syncLinkedFolder } from '@/lib/linked';
import { openDocument } from '@/lib/navigation';
import { checkSource, describeSource, type CheckStatus } from '@/lib/sources';
import { basename } from '@/shared/paths';
import { useLibrary } from '@/stores/library';
import { toast } from '@/stores/toast';
import { useChrome } from '@/theme/chrome';

interface SourceItem {
  path: string;
  kind: SourceKind;
  title: string;
  origin: string;
  updatedAt: number | null;
  checkedAt: number | null;
}

const KIND_ICON: Record<SourceKind, IconName> = { github: 'github', url: 'link', linked: 'linked' };

/**
 * Every imported repository, downloaded link and linked phone folder.
 * `version` is an argument so the list follows the library: see "Reading the
 * library during render" in src/lib/library.ts.
 */
function readSources(_version: number): SourceItem[] {
  return allSources().map((s) => ({
    path: s.path,
    kind: s.kind,
    title: s.kind === 'url' ? (getDoc(s.path)?.title ?? basename(s.path)) : folderTitle(s.path),
    origin: describeSource(s),
    updatedAt: s.updatedAt,
    checkedAt: s.checkedAt,
  }));
}

function ago(time: number | null): string {
  if (!time) return 'never';
  const minutes = Math.round((Date.now() - time) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/** Imports that can be brought up to date, and folders linked to the phone. */
export default function SourcesSheet() {
  const router = useRouter();
  const chrome = useChrome();
  const insets = useSafeAreaInsets();
  const version = useLibrary((s) => s.version);
  const items = useMemo(() => readSources(version), [version]);
  const [status, setStatus] = useState<Record<string, CheckStatus | 'error'>>({});
  const [checking, setChecking] = useState(false);

  const checkAll = async () => {
    setChecking(true);
    let available = 0;
    for (const item of items) {
      try {
        if (item.kind === 'linked') {
          await syncLinkedFolder(item.path);
          setStatus((s) => ({ ...s, [item.path]: 'current' }));
        } else {
          const result = await checkSource(item.path);
          if (result.status === 'available') available++;
          setStatus((s) => ({ ...s, [item.path]: result.status }));
        }
      } catch {
        setStatus((s) => ({ ...s, [item.path]: 'error' }));
      }
    }
    await useLibrary.getState().refresh();
    setChecking(false);
    toast(available ? `${available} ${available === 1 ? 'has' : 'have'} updates: tap to bring ${available === 1 ? 'it' : 'them'} up to date` : 'Everything is up to date', available ? 'info' : 'success');
  };

  const open = (item: SourceItem) => {
    router.back();
    if (item.kind === 'url') openDocument(router, item.path, { inPane: false });
    else router.push({ pathname: '/folder', params: { path: item.path } });
  };

  const actions = (item: SourceItem) =>
    showActions({
      title: item.title,
      message: item.origin,
      actions:
        item.kind === 'linked'
          ? [
              { label: 'Sync now', icon: 'sync', onPress: () => void syncNow(item.path) },
              { label: 'Open folder', icon: 'folder', onPress: () => open(item) },
              ...(linkedSourceOf(item.path) ? [{ label: 'Unlink', icon: 'unlink' as const, onPress: () => confirmUnlink(item.path, item.title) }] : []),
            ]
          : [
              {
                label: 'Update now',
                icon: 'update',
                onPress: () =>
                  void updateFromSource(item.path).then(() => setStatus((s) => ({ ...s, [item.path]: 'current' }))),
              },
              { label: item.kind === 'url' ? 'Open document' : 'Open folder', icon: item.kind === 'url' ? 'doc' : 'folder', onPress: () => open(item) },
            ],
    });

  const badge = (path: string) => {
    const s = status[path];
    if (s === 'available') return { text: 'Update available', color: chrome.beacon };
    if (s === 'error') return { text: 'Couldn’t check', color: chrome.danger };
    if (s === 'current') return { text: 'Up to date', color: chrome.tint };
    return null;
  };

  return (
    <View style={[styles.sheet, { backgroundColor: chrome.background }]}>
      <View style={[styles.header, { borderBottomColor: chrome.separator }]}>
        <View style={styles.headerText}>
          <Text style={[styles.kicker, { color: chrome.tint }]}>Sources</Text>
          <Text style={[styles.title, { color: chrome.text }]}>Imports and linked folders</Text>
        </View>
        {items.length ? (
          <Pressable
            onPress={() => void checkAll()}
            disabled={checking}
            accessibilityRole="button"
            style={({ pressed }) => [styles.checkAll, { backgroundColor: chrome.tintSoft, opacity: pressed ? 0.8 : 1 }]}>
            {checking ? <ActivityIndicator color={chrome.tint} /> : <Text style={[styles.checkAllText, { color: chrome.tint }]}>Check all</Text>}
          </Pressable>
        ) : null}
      </View>
      <FlatList
        data={items}
        keyExtractor={(i) => i.path}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: chrome.secondary }]}>
            Repositories imported from GitHub, documents added from a link and folders linked from your phone appear here, ready to bring up to date.
          </Text>
        }
        renderItem={({ item }) => {
          const b = badge(item.path);
          return (
            <Pressable
              onPress={() => actions(item)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, { backgroundColor: pressed ? chrome.card : 'transparent' }]}>
              <View style={[styles.icon, { backgroundColor: chrome.tintSoft }]}>
                <Icon name={KIND_ICON[item.kind]} size={19} color={chrome.tint} />
              </View>
              <View style={styles.body}>
                <Text style={[styles.rowTitle, { color: chrome.text }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[styles.origin, { color: chrome.secondary }]} numberOfLines={1}>
                  {item.origin}
                </Text>
                <Text style={[styles.meta, { color: b?.color ?? chrome.tertiary }]}>
                  {b ? b.text : item.kind === 'linked' ? `Synced ${ago(item.checkedAt)}` : `Updated ${ago(item.updatedAt)}`}
                </Text>
              </View>
              <Icon name="chevron" size={14} color={chrome.tertiary} weight="semibold" />
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerText: { flex: 1, gap: 3 },
  kicker: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.7 },
  title: { fontSize: 19, fontWeight: '700' },
  checkAll: { minWidth: 96, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  checkAllText: { fontSize: 15, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 12 },
  icon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 16, fontWeight: '600' },
  origin: { fontSize: 13.5 },
  meta: { fontSize: 12.5, fontWeight: '600' },
  empty: { textAlign: 'center', padding: 32, fontSize: 15, lineHeight: 21 },
});
