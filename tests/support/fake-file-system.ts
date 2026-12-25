/**
 * A stand-in for the parts of expo-file-system Seamark uses, backed by a temp
 * folder on disk. It copies the native modules' rules (read from
 * expo-file-system's iOS and Android sources) where Seamark depends on them:
 *
 *  - File.move(Directory) puts the file inside it; File.move(File) moves to that path.
 *  - Directory.move(existing Directory) puts it inside; to a missing one, moves to that path.
 *  - Nothing overwrites an existing entry; moving a folder into itself fails.
 *  - Paths.info() ignores a trailing slash (URL.path / java.io.File both drop it).
 */
import fs from 'node:fs';
import os from 'node:os';
import nodePath from 'node:path';

const base = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'seamark-fs-'));
const documentRoot = nodePath.join(base, 'Documents');
const cacheRoot = nodePath.join(base, 'Caches');

type Part = string | Entry;

// How a path is written on the disk: as given, or (iOS) with accents apart from their letters.
function stored(path: string): string {
  return phoneQuirks.accentsApart ? path.normalize('NFD') : path;
}

function toPath(parts: Part[]): string {
  let out = '';
  for (const part of parts) {
    if (part instanceof Entry) out = part.path;
    else if (part.startsWith('file://')) out = part.slice('file://'.length);
    else out = nodePath.join(out, part);
  }
  return stored(out.length > 1 ? out.replace(/\/+$/, '') : out);
}

function fail(message: string): never {
  throw new Error(message);
}

abstract class Entry {
  /** Absolute path on disk (not part of the real API). */
  path: string;
  constructor(...parts: Part[]) {
    this.path = toPath(parts);
  }
  get name(): string {
    return nodePath.basename(this.path);
  }
  get parentDirectory(): Directory {
    return new Directory(nodePath.dirname(this.path));
  }
  rename(newName: string) {
    const target = stored(nodePath.join(nodePath.dirname(this.path), newName));
    if (target.toLowerCase() !== this.path.toLowerCase() && fs.existsSync(target)) fail('Destination already exists');
    fs.renameSync(this.path, target);
    this.path = target;
  }
}

export class File extends Entry {
  get uri(): string {
    return `file://${this.path}`;
  }
  get exists(): boolean {
    return fs.existsSync(this.path) && fs.statSync(this.path).isFile();
  }
  get size(): number {
    return fs.statSync(this.path).size;
  }
  get modificationTime(): number | null {
    return this.exists ? fs.statSync(this.path).mtimeMs : null;
  }
  info(): { exists: boolean; size?: number; modificationTime?: number; uri: string } {
    if (!this.exists) return { exists: false, uri: this.uri };
    const stat = fs.statSync(this.path);
    return { exists: true, size: stat.size, modificationTime: stat.mtimeMs, uri: this.uri };
  }
  create(options: { intermediates?: boolean; overwrite?: boolean } = {}) {
    if (options.intermediates) fs.mkdirSync(nodePath.dirname(this.path), { recursive: true });
    if (fs.existsSync(this.path) && !options.overwrite) fail('File already exists');
    fs.writeFileSync(this.path, '');
  }
  /** Like the native module (SDK 58): `write` is asynchronous; `writeSync` is not. */
  async write(content: string | Uint8Array, options?: { encoding?: string }) {
    this.writeSync(content, options);
  }
  writeSync(content: string | Uint8Array, options?: { encoding?: string }) {
    if (!fs.existsSync(nodePath.dirname(this.path))) fail('Parent does not exist');
    const data = Buffer.from(typeof content === 'string' && options?.encoding === 'base64' ? Buffer.from(content, 'base64') : content);
    if (phoneQuirks.plainWriteKeepsTail && this.path.startsWith(PHONE_ROOT) && fs.existsSync(this.path)) {
      // Like Android's "w" mode on some storage providers: written from the start, the rest left as it was.
      const old = fs.readFileSync(this.path);
      if (data.length < old.length) {
        data.copy(old, 0);
        fs.writeFileSync(this.path, old);
        return;
      }
    }
    fs.writeFileSync(this.path, data);
  }
  /** A file handle; "wt" (FileMode.Truncate) empties the file first. */
  open(mode: string) {
    if (phoneQuirks.refuseTruncatingOpen && this.path.startsWith(PHONE_ROOT)) fail('This provider does not support that mode');
    const path = this.path;
    if (mode === 'wt') fs.writeFileSync(path, '');
    return {
      writeBytesSync: (bytes: Uint8Array) => fs.appendFileSync(path, bytes),
      close: () => {},
    };
  }
  async bytes(): Promise<Uint8Array> {
    return new Uint8Array(fs.readFileSync(this.path));
  }
  bytesSync(): Uint8Array {
    return new Uint8Array(fs.readFileSync(this.path));
  }
  async text(): Promise<string> {
    return fs.readFileSync(this.path, 'utf8');
  }
  textSync(): string {
    return fs.readFileSync(this.path, 'utf8');
  }
  async base64(): Promise<string> {
    return fs.readFileSync(this.path).toString('base64');
  }
  delete() {
    if (!this.exists) fail('File does not exist');
    fs.rmSync(this.path);
  }
  private target(destination: File | Directory): string {
    if (destination instanceof Directory) {
      if (!destination.exists) fail('Destination does not exist');
      return nodePath.join(destination.path, this.name);
    }
    return destination.path;
  }
  async copy(destination: File | Directory) {
    const target = this.target(destination);
    if (fs.existsSync(target)) fail('Destination already exists');
    fs.copyFileSync(this.path, target);
  }
  async move(destination: File | Directory) {
    const target = this.target(destination);
    if (fs.existsSync(target)) fail('Destination already exists');
    if (!fs.existsSync(nodePath.dirname(target))) fail('Destination does not exist');
    fs.renameSync(this.path, target);
    this.path = target;
  }
  /** Saves what `url` serves (through the global fetch) to `destination`. Like the native module, a status outside 2xx throws. */
  static async downloadFileAsync(url: string, destination: File, options?: { headers?: Record<string, string> }): Promise<File> {
    const response = await fetch(url, options);
    if (!response.ok) fail(`Unable to download: response has status ${response.status}`);
    if (destination.exists) fail('Destination already exists');
    if (!fs.existsSync(nodePath.dirname(destination.path))) fail('Destination does not exist');
    fs.writeFileSync(destination.path, new Uint8Array(await response.arrayBuffer()));
    return destination;
  }
}

export class Directory extends Entry {
  get uri(): string {
    return `file://${this.path}/`;
  }
  get exists(): boolean {
    return fs.existsSync(this.path) && fs.statSync(this.path).isDirectory();
  }
  create(options: { intermediates?: boolean; idempotent?: boolean } = {}) {
    if (this.exists) {
      if (options.idempotent) return;
      fail('Directory already exists');
    }
    if (!options.intermediates && !fs.existsSync(nodePath.dirname(this.path))) fail('Parent does not exist');
    fs.mkdirSync(this.path, { recursive: !!options.intermediates });
  }
  delete() {
    if (!this.exists) fail('Directory does not exist');
    fs.rmSync(this.path, { recursive: true });
  }
  list(): (File | Directory)[] {
    return fs
      .readdirSync(this.path, { withFileTypes: true })
      .map((d) => (d.isDirectory() ? new Directory(nodePath.join(this.path, d.name)) : new File(nodePath.join(this.path, d.name))));
  }
  /** As on Android's document folders: a new, empty file inside this folder. */
  createFile(name: string, _mimeType: string | null): File {
    const file = new File(nodePath.join(this.path, name));
    if (file.exists) fail('File already exists');
    fs.writeFileSync(file.path, '');
    return file;
  }
  createDirectory(name: string): Directory {
    const dir = new Directory(nodePath.join(this.path, name));
    fs.mkdirSync(dir.path);
    return dir;
  }
  async move(destination: File | Directory) {
    if (destination instanceof File) fail('Cannot move a directory to a file');
    const target = destination.exists ? nodePath.join(destination.path, this.name) : destination.path;
    if (!destination.exists && !fs.existsSync(nodePath.dirname(destination.path))) fail('Destination does not exist');
    if (target === this.path || target.startsWith(`${this.path}/`)) fail('Cannot move a directory into itself');
    if (fs.existsSync(target)) fail('Destination already exists');
    fs.renameSync(this.path, target);
    this.path = target;
  }
  static async pickDirectoryAsync(): Promise<Directory> {
    return fail('No folder picker in tests');
  }
}

export const FileMode = { ReadWrite: 'rw', ReadOnly: 'r', WriteOnly: 'w', Append: 'wa', Truncate: 'wt' } as const;

/** How the stand-in phone storage behaves: some Android providers can't truncate, or ignore it. */
export const phoneQuirks = { refuseTruncatingOpen: false, plainWriteKeepsTail: false, accentsApart: false };

export const Paths = {
  document: new Directory(documentRoot),
  cache: new Directory(cacheRoot),
  info(...uris: string[]): { exists: boolean; isDirectory: boolean | null } {
    const path = toPath([uris.join('/')]);
    if (!fs.existsSync(path)) return { exists: false, isDirectory: null };
    return { exists: true, isDirectory: fs.statSync(path).isDirectory() };
  },
};

/** Where the app's library lives in these tests (Android layout: Documents/library). */
export const LIBRARY_ROOT = nodePath.join(documentRoot, 'library');

/** Empties Documents, the cache and the stand-in phone folder (the library folder itself stays, as the app caches it). */
export function resetFakeFileSystem() {
  phoneQuirks.refuseTruncatingOpen = false;
  phoneQuirks.plainWriteKeepsTail = false;
  phoneQuirks.accentsApart = false;
  for (const dir of [documentRoot, cacheRoot, PHONE_ROOT]) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.mkdirSync(LIBRARY_ROOT, { recursive: true });
}

/** Every entry in the library, as sorted relative paths; folders end with "/". */
export function libraryTree(): string[] {
  const out: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${d.name}` : d.name;
      if (d.isDirectory()) {
        out.push(`${rel}/`);
        walk(nodePath.join(dir, d.name), rel);
      } else out.push(rel);
    }
  };
  walk(LIBRARY_ROOT, '');
  return out.sort();
}

/** Makes a folder in the library as-is (no name clean-up), as the Files app or a sync tool might. */
export function rawFolder(relativePath: string) {
  fs.mkdirSync(nodePath.join(LIBRARY_ROOT, relativePath), { recursive: true });
}

/** Writes a file outside the library, as another app would hand it over. */
export function outsideFile(name: string, content: string | Uint8Array): File {
  const path = nodePath.join(cacheRoot, 'incoming', name);
  fs.mkdirSync(nodePath.dirname(path), { recursive: true });
  fs.writeFileSync(path, content);
  return new File(path);
}

/** A folder outside the library standing in for one on the phone (a linked folder's original). */
export const PHONE_ROOT = nodePath.join(base, 'Phone');

/** Writes (or with `null`, deletes) files in the stand-in phone folder; paths are relative to it. */
export function phoneFiles(files: Record<string, string | null>) {
  for (const [rel, content] of Object.entries(files)) {
    const path = nodePath.join(PHONE_ROOT, rel);
    if (content === null) fs.rmSync(path, { force: true });
    else {
      fs.mkdirSync(nodePath.dirname(path), { recursive: true });
      fs.writeFileSync(path, content);
      // Each write is a new version, as far as modification times are concerned.
      const later = new Date(Date.now() + Math.floor(Math.random() * 100_000));
      fs.utimesSync(path, later, later);
    }
  }
}

export function phoneTree(): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string, prefix: string) => {
    if (!fs.existsSync(dir)) return;
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${d.name}` : d.name;
      if (d.isDirectory()) walk(nodePath.join(dir, d.name), rel);
      else out[rel] = fs.readFileSync(nodePath.join(dir, d.name), 'utf8');
    }
  };
  walk(PHONE_ROOT, '');
  return out;
}

/** Reads a library file's text (test assertions). */
export function libraryText(relativePath: string): string {
  return fs.readFileSync(nodePath.join(LIBRARY_ROOT, relativePath), 'utf8');
}
