import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { Platform } from 'react-native';

import { showActions } from '@/components/action-sheet';
import { holdInMemory } from '@/lib/documents';
import {
  ImportError,
  importFiles,
  importFolder,
  importFromClipboard,
  importZipFile,
  type ImportResult,
  type ImportStage,
} from '@/lib/import/importers';
import { folderTitle } from '@/lib/library';
import { canLinkFolders, isInsideLinked, linkedSourceOf, linkPhoneFolder } from '@/lib/linked';
import { openDocument } from '@/lib/navigation';
import { UNCLASSIFIED } from '@/shared/library-rules';
import { basename, dirname } from '@/shared/paths';
import { useBusy } from '@/stores/busy';
import { useLibrary } from '@/stores/library';
import { toast } from '@/stores/toast';

type Task = (stage: ImportStage) => Promise<ImportResult | null>;

/** The folder every imported document went into, if they share one. */
function sharedHome(docs: string[]): string | null {
  const home = docs.length ? dirname(docs[0]!) : '';
  return home && docs.every((d) => dirname(d) === home) ? home : null;
}

function summary(result: ImportResult): string {
  const n = result.docs.length;
  const docs = `${n} document${n === 1 ? '' : 's'}`;
  if (result.restored) return `Restored ${docs} from your backup, with their notes and reading positions`;
  const home = result.folder ?? sharedHome(result.docs);
  const where = home ? ` to “${basename(home)}”` : '';
  const skipped = result.skipped ? ` (${result.skipped} other file${result.skipped === 1 ? '' : 's'} skipped)` : '';
  return `Added ${docs}${where}${skipped}`;
}

/** Shows, or updates, the "working on it" overlay. */
const stage: ImportStage = (label) => {
  const busy = useBusy.getState();
  if (busy.label === null) busy.start(label);
  else busy.update(label);
};

/**
 * Starting points for adding documents, shared by the Library's start screen,
 * the "+" menus and folder screens. Each lands in the folder it was started
 * from ("" = the top of the library; single documents there go into
 * Unclassified).
 */
export function useImport() {
  const router = useRouter();

  /**
   * Runs an import, re-indexes, says what happened, and opens what came in:
   * the document itself, or its folder. Nothing covers the screen until there
   * is work to wait for, so the system picker opens over a quiet app; every
   * failure is reported (only a cancelled picker stays silent).
   */
  const run = async (task: Task, open = true): Promise<ImportResult | null> => {
    try {
      const result = await task(stage);
      if (!result) return null;
      stage('Adding to your library…');
      await useLibrary.getState().refresh();
      toast(summary(result), 'success');
      if (open && !result.restored) {
        if (result.folder) router.push({ pathname: '/folder', params: { path: result.folder } });
        else if (result.docs.length === 1) openDocument(router, result.docs[0]!);
        // Several documents added at the top went into Unclassified: show them there.
        else if (sharedHome(result.docs) === UNCLASSIFIED) router.push({ pathname: '/folder', params: { path: UNCLASSIFIED } });
      }
      return result;
    } catch (err) {
      const message = err instanceof ImportError ? err.message : `Import failed: ${(err as Error)?.message ?? String(err)}`;
      toast(message, 'error');
      return null;
    } finally {
      useBusy.getState().stop();
    }
  };

  const addFiles = (into = '') => void run((s) => importFiles(into, s));
  const addZip = (into = '') => void run((s) => importZipFile(into, s));
  const addFolder = (into = '') => void run((s) => importFolder(into, s));
  const addFromClipboard = (into = '') =>
    void run((s) => {
      s('Saving…');
      return importFromClipboard(into);
    });
  const newFolder = (parent = '') => router.push({ pathname: '/new-folder', params: { parent } });
  const newNote = (into = '') => router.push({ pathname: '/new-note', params: { into } });
  const fromGitHub = (into = '') => router.push({ pathname: '/import/github', params: { into } });
  const fromLink = (into = '') => router.push({ pathname: '/import/url', params: { into } });
  const linkFolder = (into = '') => void run((s) => linkPhoneFolder(into, s));

  /** The web build has no library: open a file straight into the reader. */
  const openOnWeb = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ type: ['text/markdown', 'text/plain', '.md', '.markdown'], multiple: false });
    if (picked.canceled) return;
    const asset = picked.assets[0]!;
    const text = asset.file ? await asset.file.text() : await (await fetch(asset.uri)).text();
    router.push({ pathname: '/read', params: { path: holdInMemory(asset.name, text) } });
  };

  /** The "+" menu for a folder ("" = the top of the library): new folders and every way of adding documents. */
  const showMenu = (into = '') => {
    if (Platform.OS === 'web') {
      void openOnWeb();
      return;
    }
    const where = into ? `“${folderTitle(into)}”` : 'your library';
    // A linked phone folder mirrors the phone: new notes are written there; everything else is added on the phone.
    if (into && linkedSourceOf(into)) {
      showActions({
        title: `Add to ${where}`,
        message: 'This folder is linked to a folder on your phone. New notes are saved there too; add other files on the phone.',
        actions: [{ label: 'New note', icon: 'newNote', onPress: () => newNote(into) }],
      });
      return;
    }
    showActions({
      title: `Add to ${where}`,
      message: into ? undefined : `Single documents go into ${UNCLASSIFIED}; folders and archives keep their own folders.`,
      actions: [
        { label: 'New note', icon: 'newNote', onPress: () => newNote(into) },
        { label: 'New folder', icon: 'newFolder', onPress: () => newFolder(into) },
        { label: 'Files…', icon: 'doc', onPress: () => addFiles(into) },
        { label: 'Folder (a copy)…', icon: 'folder', onPress: () => addFolder(into) },
        ...(canLinkFolders() && !isInsideLinked(into)
          ? [{ label: 'Link a phone folder…', icon: 'linked' as const, onPress: () => linkFolder(into) }]
          : []),
        { label: 'ZIP archive or backup…', icon: 'zip', onPress: () => addZip(into) },
        { label: 'GitHub repository…', icon: 'github', onPress: () => fromGitHub(into) },
        { label: 'From a link…', icon: 'link', onPress: () => fromLink(into) },
        { label: 'Paste from clipboard', icon: 'clipboard', onPress: () => addFromClipboard(into) },
      ],
    });
  };

  return { showMenu, openOnWeb, addFiles, addZip, addFolder, newFolder, newNote, linkFolder, fromGitHub };
}
