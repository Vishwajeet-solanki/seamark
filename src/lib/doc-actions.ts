import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';

import type { SheetAction } from '@/components/action-sheet';
import { useLibrary } from '@/stores/library';
import { useSettings } from '@/stores/settings';
import { useSplitView } from '@/stores/split-view';
import { toast } from '@/stores/toast';

import { docsUnder, isFavorite, setFavorite, sourceContaining } from './db';
import { confirmUnlink, exportFolder, syncNow, updateFromSource } from './library-actions';
import { deleteEntry } from './library-fs';
import { fileAt } from './storage';
import { countCards } from './study';

export async function shareFile(path: string, title: string) {
  if (!(await Sharing.isAvailableAsync())) {
    toast('Sharing is not available on this device.', 'error');
    return;
  }
  await Sharing.shareAsync(fileAt(path).uri, {
    mimeType: 'text/markdown',
    UTI: 'net.daringfireball.markdown',
    dialogTitle: title,
  });
}

/** Shares text that has no file of its own (the guide, an in-memory document) as a temporary .md file. */
export async function shareText(name: string, text: string) {
  const file = new File(Paths.cache, name.endsWith('.md') ? name : `${name}.md`);
  if (file.exists) file.delete();
  file.create();
  file.writeSync(text);
  await Sharing.shareAsync(file.uri, { mimeType: 'text/markdown', UTI: 'net.daringfireball.markdown', dialogTitle: name });
}

export function toggleFavorite(path: string): boolean {
  const next = !isFavorite(path);
  setFavorite(path, next);
  useLibrary.getState().touch();
  toast(next ? 'Added to favourites' : 'Removed from favourites');
  return next;
}

export function confirmDelete(path: string, title: string, isFolder: boolean, after?: () => void) {
  const count = isFolder ? docsUnder(path).length : 1;
  Alert.alert(
    `Delete “${title}”?`,
    isFolder
      ? `This removes the folder, everything in it and its ${count} document${count === 1 ? '' : 's'} from Seamark. This can’t be undone.`
      : 'This removes the document from Seamark. This can’t be undone.',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          try {
            deleteEntry(path);
            useSplitView.getState().forget(path);
            useLibrary.getState().touch();
            toast('Deleted');
            after?.();
          } catch (err) {
            toast(`Couldn’t delete: ${(err as Error).message}`, 'error');
          }
        },
      },
    ],
  );
}

export interface EntryRoutes {
  rename: (path: string) => void;
  move: (path: string) => void;
  newFolder: (parent: string) => void;
  edit: (path: string) => void;
  /** Search inside a folder. */
  search: (folder: string) => void;
  study: (scope: string) => void;
}

/** "Remove" for a linked folder: the copy goes, the phone folder stays. */
function confirmRemoveLinked(path: string, title: string, after?: () => void) {
  Alert.alert(`Remove “${title}” from Seamark?`, 'Its copy here is removed and Seamark stops following it. The folder on your phone is not touched.', [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Remove',
      style: 'destructive',
      onPress: () => {
        try {
          deleteEntry(path);
          useSplitView.getState().forget(path);
          useLibrary.getState().touch();
          toast('Removed');
          after?.();
        } catch (err) {
          toast(`Couldn’t remove it: ${(err as Error).message}`, 'error');
        }
      },
    },
  ]);
}

/**
 * What can be done with a folder, for its long-press sheet and its screen's
 * "…" menu. Inside a linked phone folder, things are renamed, moved and
 * deleted on the phone; the linked folder itself can be synced, unlinked,
 * renamed, moved or removed.
 */
export function folderActions(path: string, title: string, go: EntryRoutes, after?: { deleted?: () => void }): SheetAction[] {
  const source = sourceContaining(path);
  const linkedRoot = source?.kind === 'linked' && source.path === path;
  const insideLinked = source?.kind === 'linked' && source.path !== path;
  const imported = (source?.kind === 'github' || source?.kind === 'url') && source.path === path;

  const actions: SheetAction[] = [];
  if (linkedRoot) actions.push({ label: 'Sync now', icon: 'sync', onPress: () => void syncNow(path) });
  if (imported) actions.push({ label: 'Check for updates', icon: 'update', onPress: () => void updateFromSource(path) });
  const cards = countCards(path, useSettings.getState().studyHighlights);
  if (cards) actions.push({ label: `Study its ${cards} flashcard${cards === 1 ? '' : 's'}`, icon: 'study', onPress: () => go.study(path) });
  actions.push({ label: 'Search in this folder', icon: 'search', onPress: () => go.search(path) });
  if (!source || source.kind !== 'linked') actions.push({ label: 'New folder inside', icon: 'newFolder', onPress: () => go.newFolder(path) });
  if (!insideLinked) {
    actions.push({ label: 'Rename', icon: 'rename', onPress: () => go.rename(path) });
    actions.push({ label: 'Move to…', icon: 'move', onPress: () => go.move(path) });
  }
  actions.push({ label: 'Export as ZIP', icon: 'export', onPress: () => void exportFolder(path) });
  if (linkedRoot) {
    actions.push({ label: 'Unlink (keep a copy)', icon: 'unlink', onPress: () => confirmUnlink(path, title) });
    actions.push({ label: 'Remove from Seamark', icon: 'trash', destructive: true, onPress: () => confirmRemoveLinked(path, title, after?.deleted) });
  } else if (!insideLinked) {
    actions.push({ label: 'Delete folder', icon: 'trash', destructive: true, onPress: () => confirmDelete(path, title, true, after?.deleted) });
  }
  return actions;
}

/** The long-press actions for a document or folder in the library. */
export function entryActions(entry: { path: string; title: string; kind: 'doc' | 'folder' }, go: EntryRoutes): SheetAction[] {
  if (entry.kind === 'folder') return folderActions(entry.path, entry.title, go);
  const favourite = isFavorite(entry.path);
  const source = sourceContaining(entry.path);
  const insideLinked = source?.kind === 'linked';
  const fromLink = source?.kind === 'url' && source.path === entry.path;
  const actions: SheetAction[] = [
    {
      label: favourite ? 'Remove from favourites' : 'Add to favourites',
      icon: favourite ? 'starOutline' : 'star',
      onPress: () => toggleFavorite(entry.path),
    },
    { label: 'Edit', icon: 'edit', onPress: () => go.edit(entry.path) },
  ];
  if (fromLink) actions.push({ label: 'Check for updates', icon: 'update', onPress: () => void updateFromSource(entry.path) });
  if (!insideLinked) {
    actions.push({ label: 'Rename', icon: 'rename', onPress: () => go.rename(entry.path) });
    actions.push({ label: 'Move to…', icon: 'move', onPress: () => go.move(entry.path) });
  }
  actions.push({ label: 'Share', icon: 'share', onPress: () => void shareFile(entry.path, entry.title) });
  if (!insideLinked) {
    actions.push({ label: 'Delete', icon: 'trash', destructive: true, onPress: () => confirmDelete(entry.path, entry.title, false) });
  }
  return actions;
}
