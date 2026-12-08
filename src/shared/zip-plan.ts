import { commonTopFolder, isDocName } from './paths';

/**
 * How a zip archive's entries land in the library. Pure (the bytes are
 * handled elsewhere), so the layout rules can be tested.
 *
 *   Notes.zip                      Notes.zip
 *   └── Notes/                     ├── a.md
 *       ├── a.md                   └── b/c.md
 *       └── b/c.md
 *   → Notes/a.md, Notes/b/c.md     → Notes/a.md, Notes/b/c.md
 *
 * The archive's own folders are kept exactly, at every depth. A single folder
 * wrapping everything becomes the new library folder (its name, or the given
 * name for downloads such as GitHub's "repo-main"); otherwise a folder named
 * after the archive holds the top-level entries.
 */

export interface ZipPlanOptions {
  /** The archive's name without ".zip": the folder name when nothing else names it. */
  archiveName: string;
  /** Use the archive's single wrapper folder name, if it has one (true for user archives). */
  keepWrapperName: boolean;
  /** Only keep entries under this folder (after the wrapper), e.g. a repository's docs/. */
  subdir?: string | null;
}

export interface ZipPlan {
  folderName: string;
  /** Archive entry path → path inside the new folder. */
  files: { entry: string; path: string }[];
  docCount: number;
}

export function planZipImport(entries: string[], options: ZipPlanOptions): ZipPlan {
  const wrapper = commonTopFolder(entries);
  let files = entries.map((entry) => ({ entry, path: wrapper ? entry.slice(wrapper.length + 1) : entry }));

  if (options.subdir) {
    const prefix = `${options.subdir.replace(/^\/+|\/+$/g, '')}/`;
    files = files.filter((f) => f.path.startsWith(prefix)).map((f) => ({ ...f, path: f.path.slice(prefix.length) }));
  }
  files = files.filter((f) => f.path);

  const folderName =
    wrapper && options.keepWrapperName && !options.subdir ? wrapper : options.archiveName.trim() || 'Imported';

  return { folderName, files, docCount: files.filter((f) => isDocName(f.path)).length };
}

/** Whether bytes start like a zip archive ("PK\x03\x04", or an empty archive's "PK\x05\x06"). */
export function looksLikeZip(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
}
