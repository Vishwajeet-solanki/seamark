import { Stack, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { showActions } from '@/components/action-sheet';
import { ContinueReading } from '@/components/library/continue-reading';
import { EmptyLibrary } from '@/components/library/empty-library';
import { EntryList } from '@/components/library/entry-list';
import { SectionTitle } from '@/components/library/entry-rows';
import { HomeNotices } from '@/components/library/home-notices';
import { TOOLBAR_ICONS } from '@/components/toolbar-icons';
import { useImport } from '@/hooks/use-import';
import { docTitles, favoriteDocs, progressByPath } from '@/lib/db';
import { GUIDE_PATH } from '@/lib/documents';
import { continueReading, docEntry, listFolder } from '@/lib/library';
import { exportFolder } from '@/lib/library-actions';
import { canLinkFolders } from '@/lib/linked';
import { openDocument } from '@/lib/navigation';
import { useLibrary } from '@/stores/library';
import { useChrome } from '@/theme/chrome';

/**
 * Everything the Library home shows, read from disk and the index. `version`
 * (the library's change counter) is an argument so every change re-reads it:
 * see "Reading the library during render" in src/lib/library.ts.
 */
function readHome(_version: number) {
  if (Platform.OS === 'web') return { entries: [], recents: [], favorites: [], documents: 0 };
  const progressMap = progressByPath();
  return {
    entries: listFolder(''),
    recents: continueReading(8),
    favorites: favoriteDocs().map((d) => docEntry(d, progressMap)),
    documents: docTitles().size,
  };
}

export default function LibraryScreen() {
  const chrome = useChrome();
  const router = useRouter();
  const version = useLibrary((s) => s.version);
  const progress = useLibrary((s) => s.progress);
  const { showMenu, openOnWeb, addFiles, addZip, addFolder, newFolder, newNote, linkFolder, fromGitHub } = useImport();

  const data = useMemo(() => readHome(version), [version]);

  const open = (path: string) => openDocument(router, path);
  const isEmpty = data.entries.length === 0;

  const more = () =>
    showActions({
      title: 'Library',
      actions: [
        { label: 'Back up the library…', icon: 'export', onPress: () => void exportFolder('') },
        { label: 'All notes and highlights', icon: 'highlight', onPress: () => router.push('/all-notes') },
        { label: 'Imports and linked folders', icon: 'update', onPress: () => router.push('/sources') },
        { label: 'Search everything', icon: 'search', onPress: () => router.navigate('/search') },
      ],
    });

  const header = (
    <View>
      {progress ? (
        <Text style={[styles.indexing, { color: chrome.secondary }]}>
          Indexing {progress.done} of {progress.total}…
        </Text>
      ) : null}
      {Platform.OS !== 'web' ? <HomeNotices documents={data.documents} chrome={chrome} /> : null}
      {data.recents.length ? (
        <>
          <SectionTitle chrome={chrome}>Continue reading</SectionTitle>
          <ContinueReading docs={data.recents} chrome={chrome} onOpen={open} />
        </>
      ) : null}
      {data.favorites.length ? (
        <>
          <SectionTitle chrome={chrome}>Favourites</SectionTitle>
          <View style={[styles.favorites, { backgroundColor: chrome.card }]}>
            {data.favorites.slice(0, 6).map((f, i) => (
              <Text
                key={f.path}
                onPress={() => open(f.path)}
                numberOfLines={1}
                accessibilityRole="link"
                style={[
                  styles.favorite,
                  { color: chrome.text, borderTopColor: chrome.separator, borderTopWidth: i ? StyleSheet.hairlineWidth : 0 },
                ]}>
                ★  {f.title}
              </Text>
            ))}
          </View>
        </>
      ) : null}
      {!isEmpty ? <SectionTitle chrome={chrome}>Documents</SectionTitle> : null}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: 'Library' }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon={TOOLBAR_ICONS.add} accessibilityLabel="Add documents or a folder" onPress={() => showMenu('')} />
        {Platform.OS !== 'web' && !isEmpty ? (
          <Stack.Toolbar.Button icon={TOOLBAR_ICONS.more} accessibilityLabel="Library actions" onPress={more} />
        ) : null}
      </Stack.Toolbar>
      <EntryList
        entries={data.entries}
        chrome={chrome}
        header={header}
        empty={
          <EmptyLibrary
            chrome={chrome}
            actions={
              Platform.OS === 'web'
                ? [
                    { icon: 'add', label: 'Open a Markdown file', onPress: () => void openOnWeb(), primary: true },
                    { icon: 'help', label: 'Read the Seamark guide', onPress: () => open(GUIDE_PATH) },
                  ]
                : [
                    { icon: 'add', label: 'Add Markdown files', onPress: () => addFiles(''), primary: true },
                    { icon: 'zip', label: 'Add a ZIP archive or backup', onPress: () => addZip('') },
                    ...(canLinkFolders()
                      ? [{ icon: 'linked' as const, label: 'Link a folder on this phone', onPress: () => linkFolder('') }]
                      : []),
                    { icon: 'folder', label: 'Copy in a folder', onPress: () => addFolder('') },
                    { icon: 'github', label: 'Import from GitHub', onPress: () => fromGitHub('') },
                    { icon: 'newNote', label: 'Write a new note', onPress: () => newNote('') },
                    { icon: 'newFolder', label: 'Create a folder', onPress: () => newFolder('') },
                    { icon: 'help', label: 'Read the Seamark guide', onPress: () => router.push({ pathname: '/read', params: { path: GUIDE_PATH } }) },
                  ]
            }
          />
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  indexing: { fontSize: 13, paddingHorizontal: 20, paddingTop: 8 },
  favorites: { marginHorizontal: 16, borderRadius: 16, overflow: 'hidden' },
  favorite: { fontSize: 16, fontWeight: '500', paddingHorizontal: 16, paddingVertical: 13 },
});
