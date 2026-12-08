import fs from 'node:fs';
import path from 'node:path';

/**
 * Real documents to test against. By default the .md files of the sibling
 * blog_website project (read in place, never copied into the app); point
 * SEAMARK_CORPUS at any other folder of Markdown to test with that instead.
 * Corpus tests skip when the folder is not there.
 */
export const CORPUS_ROOT = process.env.SEAMARK_CORPUS ?? path.resolve(__dirname, '../../blog_website');

const SKIP_DIRS = new Set(['node_modules', '.next', '.git', '.expo', 'dist', 'build']);

function walk(dir: string, out: string[]) {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name), out);
    } else if (/\.(md|markdown)$/i.test(entry.name)) {
      out.push(path.join(dir, entry.name));
    }
  }
}

let cached: string[] | null = null;

export function corpusFiles(): string[] {
  if (cached) return cached;
  const out: string[] = [];
  if (fs.existsSync(CORPUS_ROOT)) walk(CORPUS_ROOT, out);
  cached = out.sort();
  return cached;
}

export function readCorpus(file: string): string {
  return fs.readFileSync(file, 'utf8');
}

export function relativeToCorpus(file: string): string {
  return path.relative(CORPUS_ROOT, file).split(path.sep).join('/');
}

export const hasCorpus = corpusFiles().length > 0;
