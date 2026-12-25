import { useRouter } from 'expo-router';
import type { ReactElement } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { entryActions, type EntryRoutes } from '@/lib/doc-actions';
import type { LibraryEntry } from '@/lib/library';
import { openDocument } from '@/lib/navigation';
import { useLibrary } from '@/stores/library';
import type { Chrome } from '@/theme/chrome';

import { showActions } from '../action-sheet';
import { DocRow, FolderRow, Separator } from './entry-rows';

/** Where library actions lead (sheets and screens). */
export function libraryRoutes(router: ReturnType<typeof useRouter>): EntryRoutes {
  return {
    rename: (path) => router.push({ pathname: '/rename', params: { path } }),
    move: (path) => router.push({ pathname: '/move', params: { path } }),
    newFolder: (parent) => router.push({ pathname: '/new-folder', params: { parent } }),
    edit: (path) => router.push({ pathname: '/edit', params: { path } }),
    search: (folder) => router.navigate({ pathname: '/search', params: { scope: folder } }),
    study: (scope) => router.push({ pathname: '/study-session', params: { scope } }),
  };
}

/** A folder's contents as a grouped list, with pull-to-refresh and long-press actions. */
export function EntryList({
  entries,
  chrome,
  header,
  empty,
}: {
  entries: LibraryEntry[];
  chrome: Chrome;
  header?: ReactElement | null;
  empty?: ReactElement | null;
}) {
  const router = useRouter();
  const indexing = useLibrary((s) => s.indexing);

  const open = (entry: LibraryEntry) => {
    if (entry.kind === 'folder') router.push({ pathname: '/folder', params: { path: entry.path } });
    else openDocument(router, entry.path);
  };

  const actions = (entry: LibraryEntry) =>
    showActions({
      title: entry.title,
      actions: entryActions(entry, libraryRoutes(router)),
    });

  return (
    <FlatList
      data={entries}
      keyExtractor={(e) => `${e.kind}:${e.path}`}
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: chrome.grouped }}
      contentContainerStyle={styles.content}
      ListHeaderComponent={header ?? undefined}
      ListEmptyComponent={empty ?? undefined}
      refreshControl={
        // Pulling down also re-reads linked phone folders, however recently they were synced.
        <RefreshControl refreshing={indexing} onRefresh={() => void useLibrary.getState().refresh({ linkedMaxAge: 0 })} tintColor={chrome.tint} />
      }
      ItemSeparatorComponent={() => (
        <View style={{ backgroundColor: chrome.card }}>
          <Separator chrome={chrome} />
        </View>
      )}
      renderItem={({ item, index }) => {
        const first = index === 0;
        const last = index === entries.length - 1;
        const shape = [styles.card, first && styles.first, last && styles.last];
        return (
          <View style={shape}>
            {item.kind === 'folder' ? (
              <FolderRow entry={item} chrome={chrome} onPress={() => open(item)} onLongPress={() => actions(item)} />
            ) : (
              <DocRow entry={item} chrome={chrome} onPress={() => open(item)} onLongPress={() => actions(item)} />
            )}
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 120 },
  card: { marginHorizontal: 16, overflow: 'hidden' },
  first: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  last: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
});
