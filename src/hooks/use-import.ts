import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { AppState, Platform } from 'react-native';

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

/**
 * How long an import runs before the "working on it" overlay appears. A
 * document or two is done sooner, so the overlay never opens (and closes)
 * while the system picker is still closing.
 */
const OVERLAY_DELAY_MS = 400;

/**
 * How long the system picker, and the overlay, take to close. A screen
 * opened while they are still closing can be lost: the document was added
 * but never opened.
 */
const SETTLE_MS = 350;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Resolves once Seamark is in front again (it is in the background while a system picker is up). */
function inForeground(): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve();
  return new Promise((resolve) => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      sub.remove();
      resolve();
    });
  });
}

/** The "working on it" overlay for one import: shown only once it has taken a moment. */
function overlay() {
  let label = '';
  let shown = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stage: ImportStage = (next) => {
    label = next;
    if (shown) useBusy.getState().update(next);
    else
      timer ??= setTimeout(() => {
        shown = true;
        useBusy.getState().start(label);
      }, OVERLAY_DELAY_MS);
  };
  const close = () => {
    clearTimeout(timer);
    if (shown) useBusy.getState().stop();
    shown = false;
  };
  return { stage, close };
}

/**
 * Starting points for adding documents, shared by the Library's start screen,
 * the "+" menus and folder screens. Each lands in the folder it was started
 * from ("" = the top of the library; single documents there go into
 * Unclassified).
 */
export function useImport() {
  const router = useRouter();

  /** Opens what an import brought in: the document itself, or the folder it went into. */
  const openResult = (result: ImportResult) => {
    if (result.folder) router.push({ pathname: '/folder', params: { path: result.folder } });
    else if (result.docs.length === 1) openDocument(router, result.docs[0]!);
    // Several documents added at the top went into Unclassified: show them there.
    else if (sharedHome(result.docs) === UNCLASSIFIED) router.push({ pathname: '/folder', params: { path: UNCLASSIFIED } });
  };

  /**
   * Runs an import, re-indexes, says what happened, and opens what came in.
   * Nothing covers the screen until there is work to wait for, so the system
   * picker opens over a quiet app; every failure is reported (only a
   * cancelled picker stays silent).
   */
  const run = async (task: Task, open = true): Promise<ImportResult | null> => {
    const busy = overlay();
    try {
      const result = await task(busy.stage);
      if (!result) return null;
      busy.stage('Adding to your library…');
      await useLibrary.getState().refresh();
      busy.close();
      toast(summary(result), 'success');
      if (open && !result.restored) {
        // The picker and the overlay are still closing: open the document once they have gone.
        await inForeground();
        await wait(SETTLE_MS);
        openResult(result);
      }
      return result;
    } catch (err) {
      const message = err instanceof ImportError ? err.message : `Import failed: ${(err as Error)?.message ?? String(err)}`;
      toast(message, 'error');
      return null;
    } finally {
      busy.close();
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
