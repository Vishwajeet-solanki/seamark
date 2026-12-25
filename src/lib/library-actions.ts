import * as Sharing from 'expo-sharing';
import { Alert, Platform } from 'react-native';

import { showActions } from '@/components/action-sheet';
import { basename } from '@/shared/paths';
import { useBusy } from '@/stores/busy';
import { useLibrary } from '@/stores/library';
import { toast } from '@/stores/toast';

import { backupMade } from './backup-state';
import { getSource } from './db';
import { exportArchive, saveArchiveToFolder, type ExportedArchive } from './export';
import { syncLinkedFolder, unlinkFolder } from './linked';
import { describeSource, updateSource, type ConflictChoice } from './sources';

/**
 * The flows behind library actions that take a while or need a decision:
 * bringing imports up to date, syncing linked folders, exporting. Each shows
 * the busy overlay while it works and says what happened.
 */

async function shareArchive(archive: ExportedArchive) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(archive.file.uri, { mimeType: 'application/zip', UTI: 'public.zip-archive', dialogTitle: archive.name });
}

/** The busy overlay is a Modal: let it finish fading before an alert or a sheet opens. */
async function afterBusy() {
  useBusy.getState().stop();
  await new Promise((resolve) => setTimeout(resolve, 320));
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Edited in Seamark *and* changed at the source: which version wins? */
export function askAboutConflicts(paths: string[]): Promise<ConflictChoice> {
  const names = paths
    .slice(0, 4)
    .map((p) => `• ${basename(p)}`)
    .join('\n');
  const more = paths.length > 4 ? `\n…and ${paths.length - 4} more` : '';
  return new Promise((resolve) => {
    Alert.alert(
      'Changed in both places',
      `${paths.length === 1 ? 'This document was' : 'These documents were'} edited in Seamark and also changed at the source:\n\n${names}${more}`,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve('cancel') },
        { text: 'Keep my edits', onPress: () => resolve('keep') },
        { text: 'Use the new version', style: 'destructive', onPress: () => resolve('replace') },
      ],
      { cancelable: true, onDismiss: () => resolve('cancel') },
    );
  });
}

/** Re-reads the index and tells open readers which documents changed. */
async function refreshAfter(touched: string[]) {
  await useLibrary.getState().refresh();
  if (touched.length) useLibrary.getState().docsChanged(touched);
}

/** "Check for updates" on a GitHub folder or a document from a link. */
export async function updateFromSource(path: string) {
  const busy = useBusy.getState();
  busy.start('Checking for updates…');
  try {
    const report = await updateSource(path, {
      onStage: (label) => useBusy.getState().update(label),
      onConflicts: async (paths) => {
        await afterBusy();
        const choice = await askAboutConflicts(paths);
        if (choice !== 'cancel') useBusy.getState().start('Updating…');
        return choice;
      },
    });
    if (report.touched.length) await refreshAfter(report.touched);
    else useLibrary.getState().touch();
    toast(report.message, report.changed ? 'success' : 'info');
  } catch (err) {
    toast(message(err), 'error');
  } finally {
    useBusy.getState().stop();
  }
}

/** "Sync now" on a linked phone folder. */
export async function syncNow(path: string) {
  useBusy.getState().start('Syncing with your phone folder…');
  try {
    const report = await syncLinkedFolder(path);
    const changed = report.added + report.changed + report.removed;
    await refreshAfter(changed ? report.docs : []);
    const parts = [
      report.added ? `${report.added} new` : '',
      report.changed ? `${report.changed} changed` : '',
      report.removed ? `${report.removed} removed` : '',
    ].filter(Boolean);
    toast(parts.length ? `Synced: ${parts.join(', ')}` : 'Already in step with your phone folder', parts.length ? 'success' : 'info');
    if (report.failed) toast(`${report.failed} file${report.failed === 1 ? '' : 's'} couldn’t be read.`, 'error');
  } catch (err) {
    toast(message(err), 'error');
  } finally {
    useBusy.getState().stop();
  }
}

/** "Unlink" a linked folder: it stays, as an ordinary folder. */
export function confirmUnlink(path: string, title: string) {
  const source = getSource(path);
  Alert.alert(
    `Unlink “${title}”?`,
    `Seamark stops following ${source ? describeSource(source) : 'the phone folder'}. The documents stay here as an ordinary folder; nothing on your phone is changed.`,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Unlink',
        onPress: () => {
          unlinkFolder(path);
          useLibrary.getState().touch();
          toast('Unlinked');
        },
      },
    ],
  );
}

function recordBackup() {
  backupMade();
  useLibrary.getState().touch();
}

/**
 * The share sheet doesn't say whether anything was saved or sent, and a
 * backup that never happened must not quieten the reminder: so ask.
 */
function askIfBackedUp() {
  Alert.alert('Is your backup saved?', 'Seamark can’t see where a shared file went. Say yes once the copy is somewhere safe.', [
    { text: 'Not yet', style: 'cancel' },
    { text: 'Yes, it’s saved', onPress: recordBackup },
  ]);
}

/**
 * Exports a folder ("" = the whole library, as a backup with notes and
 * reading positions) as a ZIP, then offers where it goes: the share sheet, or
 * (Android) a folder on the phone.
 */
export async function exportFolder(folder: string) {
  useBusy.getState().start(folder ? 'Packing the folder…' : 'Packing your library…');
  let archive;
  try {
    archive = await exportArchive(folder);
  } catch (err) {
    useBusy.getState().stop();
    toast(`Couldn’t export: ${message(err)}`, 'error');
    return;
  }
  await afterBusy();
  const summary = `${archive.documents} document${archive.documents === 1 ? '' : 's'}${archive.backup ? ', with your highlights, notes and reading positions' : ''}.`;
  const share = async () => {
    try {
      await shareArchive(archive);
      if (!folder) askIfBackedUp();
    } catch (err) {
      toast(message(err), 'error');
    }
  };
  if (Platform.OS !== 'android') {
    await share();
    return;
  }
  showActions({
    title: archive.name,
    message: summary,
    actions: [
      {
        label: 'Save to a folder on this phone…',
        icon: 'download',
        onPress: () =>
          void saveArchiveToFolder(archive)
            .then((where) => {
              if (!where) return;
              if (!folder) recordBackup();
              toast(`Saved to “${where}”`, 'success');
            })
            .catch((err) => toast(`Couldn’t save: ${message(err)}`, 'error')),
      },
      { label: 'Share…', icon: 'share', onPress: () => void share() },
    ],
  });
}
