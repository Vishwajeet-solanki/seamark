import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useLibrary } from '@/stores/library';
import { useSplitView } from '@/stores/split-view';

// The library store reaches the indexer, which reaches the native modules: stand-ins for those.
vi.mock('expo-file-system', async () => await import('./support/fake-file-system'));
vi.mock('@/lib/db', async () => await import('./support/fake-db'));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));

const open = () => useSplitView.getState().selected;

beforeEach(() => {
  useSplitView.setState({ active: true, selected: null });
  useLibrary.setState({ renamed: {} });
});

describe('the reading pane beside the library (wide screens)', () => {
  it('keeps showing a document that is renamed or moved, at its new path', () => {
    useSplitView.getState().select('Courses/HLD/01-intro.md', { anchor: 'caching' });

    useLibrary.getState().recordRename('Courses/HLD/01-intro.md', 'Courses/HLD/01-start.md');
    expect(open()?.path).toBe('Courses/HLD/01-start.md');
    // It reopens where the reader had got to, not at the section it was first opened at.
    expect(open()?.anchor).toBeUndefined();

    useLibrary.getState().recordRename('Courses', 'Shelf/Courses'); // a folder above it moved
    expect(open()?.path).toBe('Shelf/Courses/HLD/01-start.md');
  });

  it('ignores renames of anything else', () => {
    useSplitView.getState().select('Courses/HLD/01-intro.md');
    useLibrary.getState().recordRename('Courses/HLD/02-db.md', 'Courses/HLD/02-storage.md');
    useLibrary.getState().recordRename('Course', 'Old course'); // a prefix of the name, not a folder above it
    expect(open()?.path).toBe('Courses/HLD/01-intro.md');
  });

  it('closes when the document, or a folder above it, is deleted', () => {
    useSplitView.getState().select('Courses/HLD/01-intro.md');
    useSplitView.getState().forget('Courses/HLD/02-db.md');
    expect(open()?.path).toBe('Courses/HLD/01-intro.md');
    useSplitView.getState().forget('Courses');
    expect(open()).toBeNull();
  });
});
