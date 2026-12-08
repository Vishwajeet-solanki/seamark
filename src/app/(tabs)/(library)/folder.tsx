import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { showActions } from '@/components/action-sheet';
import { Icon } from '@/components/icon';
import { EntryList, libraryRoutes } from '@/components/library/entry-list';
import { TOOLBAR_ICONS } from '@/components/toolbar-icons';
import { useImport } from '@/hooks/use-import';
import { getSource, recentDocs } from '@/lib/db';
import { folderActions } from '@/lib/doc-actions';
import { folderTitle, listFolder } from '@/lib/library';
import { openDocument } from '@/lib/navigation';
import { describeSource } from '@/lib/sources';
import { followRenames } from '@/shared/library-rules';
import { useLibrary } from '@/stores/library';
import { useChrome } from '@/theme/chrome';

function describeCounts(folders: number, docs: number): string {
  const parts: string[] = [];
  if (folders) parts.push(`${folders} folder${folders === 1 ? '' : 's'}`);
  if (docs || !folders) parts.push(`${docs} document${docs === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

/**
 * Everything a folder screen shows, read from disk and the index. `version`
 * (the library's change counter) is an argument so every change re-reads it:
 * see "Reading the library during render" in src/lib/library.ts.
 */
function readFolderScreen(path: string, _version: number) {
  const list = listFolder(path);
  const inside = recentDocs(40).find((d) => d.path.startsWith(`${path}/`) && !d.finished);
  const folders = list.filter((e) => e.kind === 'folder').length;
  const docs = list.reduce((n, e) => n + (e.kind === 'folder' ? e.docCount : 1), 0);
  const source = getSource(path);
  return {
    entries: list,
    title: folderTitle(path),
    resume: inside ?? null,
    summary: describeCounts(folders, docs),
    origin: source ? `${source.kind === 'linked' ? 'Linked to' : 'From'} ${describeSource(source)}` : null,
    linked: source?.kind === 'linked',
  };
}

export default function FolderScreen() {
  const { path = '' } = useLocalSearchParams<{ path: string }>();
  const chrome = useChrome();
  const router = useRouter();
  const version = useLibrary((s) => s.version);
  const { showMenu } = useImport();

  // Renamed or moved (this folder or one above it): follow it to where it is now.
  useFocusEffect(
    useCallback(() => {
      const now = followRenames(useLibrary.getState().renamed, path);
      if (now !== path) router.replace({ pathname: '/folder', params: { path: now } });
    }, [path, router]),
  );

  const { entries, title, resume, summary, origin, linked } = useMemo(() => readFolderScreen(path, version), [path, version]);

  const add = () => showMenu(path);

  const menu = () =>
    showActions({
      title,
      message: origin ?? undefined,
      actions: folderActions(path, title, libraryRoutes(router), { deleted: () => router.back() }),
    });

  const header = (
    <View style={styles.header}>
      <Text style={[styles.count, { color: chrome.secondary }]}>
        {summary}
        {origin ? ` · ${origin}` : ''}
      </Text>
      {resume ? (
        <Text
          accessibilityRole="button"
          onPress={() => openDocument(router, resume.path)}
          style={[styles.resume, { color: chrome.tint, backgroundColor: chrome.tintSoft }]}
          numberOfLines={2}>
          Continue: {resume.title}
        </Text>
      ) : null}
    </View>
  );

  const empty = (
    <View style={styles.empty}>
      <Text style={[styles.emptyText, { color: chrome.secondary }]}>
        {linked
          ? 'The linked phone folder has no Markdown documents yet. Add some there, then pull down to sync.'
          : 'This folder is empty. Add documents, a ZIP archive or a folder here, or move things in with “Move to…”.'}
      </Text>
      <Pressable
        onPress={add}
        accessibilityRole="button"
        style={({ pressed }) => [styles.emptyButton, { backgroundColor: pressed ? chrome.cardPressed : chrome.tintSoft }]}>
        <Icon name="add" size={18} color={chrome.tint} />
        <Text style={[styles.emptyButtonText, { color: chrome.tint }]}>Add to this folder</Text>
      </Pressable>
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon={TOOLBAR_ICONS.add} accessibilityLabel="Add to this folder" onPress={add} />
        <Stack.Toolbar.Button icon={TOOLBAR_ICONS.more} accessibilityLabel="Folder actions" onPress={menu} />
      </Stack.Toolbar>
      <EntryList entries={entries} chrome={chrome} header={header} empty={empty} />
    </>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 14, gap: 10 },
  count: { fontSize: 14 },
  resume: { fontSize: 15, fontWeight: '600', paddingHorizontal: 14, paddingVertical: 11, borderRadius: 12, overflow: 'hidden' },
  empty: { alignItems: 'center', paddingTop: 40, paddingHorizontal: 32, gap: 16 },
  emptyText: { textAlign: 'center', fontSize: 15, lineHeight: 21 },
  emptyButton: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 12 },
  emptyButtonText: { fontSize: 16, fontWeight: '600' },
});
