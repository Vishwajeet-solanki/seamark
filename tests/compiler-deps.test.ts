import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * The app is built with the React Compiler, which memoises what a screen reads
 * by the values the read uses. Screens that show library data must re-read
 * when the library changes, so the library's `version` has to survive
 * compilation as a memo dependency. (A `void version;` line inside a memo
 * looked like one but was removed as dead code: lists only refreshed after
 * restarting the app.) See "Reading the library during render" in
 * src/lib/library.ts.
 */

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(path.join(ROOT, 'package.json'));

function compile(file: string): string {
  const babel = require('@babel/core') as typeof import('@babel/core');
  const result = babel.transformFileSync(path.join(ROOT, file), {
    babelrc: false,
    configFile: false,
    presets: [[require.resolve('@babel/preset-typescript'), { isTSX: true, allExtensions: true }]],
    // As in the app's build: compile what the compiler can, leave the rest as written.
    plugins: [[require.resolve('babel-plugin-react-compiler'), { panicThreshold: 'none' }], require.resolve('@babel/plugin-syntax-jsx')],
  });
  return result?.code ?? '';
}

/** Whether the compiler compiled a component in this file (it uses a memo cache, `_c(n)`). */
function wasCompiled(code: string): boolean {
  return /\b_c\(\d+\)/.test(code);
}

/** Screens that read the library (or the notes) during render, and the change counter each must follow. */
const SCREENS: [file: string, counter: string][] = [
  ['src/app/(tabs)/(library)/index.tsx', 'version'],
  ['src/app/(tabs)/(library)/folder.tsx', 'version'],
  ['src/app/(tabs)/search/index.tsx', 'version'],
  ['src/app/(tabs)/settings/index.tsx', 'version'],
  ['src/components/reader/reader-view.tsx', 'version'],
  ['src/components/reader/reader-view.tsx', 'notesVersion'],
  ['src/app/tag.tsx', 'version'],
  ['src/app/sources.tsx', 'version'],
  ['src/app/notes.tsx', 'notesVersion'],
  ['src/app/all-notes.tsx', 'version'],
  ['src/app/all-notes.tsx', 'notesVersion'],
  ['src/app/(tabs)/study/index.tsx', 'version'],
  ['src/app/(tabs)/study/index.tsx', 'notesVersion'],
  ['src/app/(tabs)/study/index.tsx', 'studied'],
  ['src/app/(tabs)/search/index.tsx', 'notesVersion'],
  ['src/app/(tabs)/settings/index.tsx', 'notesVersion'],
  ['src/components/library/home-notices.tsx', 'version'],
  ['src/components/library/home-notices.tsx', 'looked'],
];

describe('library screens re-read when the library changes', () => {
  it.each(SCREENS)('%s keeps `%s` as a memo dependency once compiled', (file, counter) => {
    const code = compile(file);
    // Screens the compiler skips (e.g. the reader: a try/catch it can't compile yet) run their
    // hand-written useMemo deps as written; any screen it compiles must check the counter.
    if (!wasCompiled(code)) return;
    // The compiler's memo checks read `if ($[n] !== dep ...)`.
    expect(code).toMatch(new RegExp(`\\$\\[\\d+\\] !== ${counter}\\b`));
  });

  it('compiles the library screens (so the check above is not vacuous)', () => {
    const compiled = SCREENS.map(([file]) => file).filter((file) => wasCompiled(compile(file)));
    expect(compiled).toEqual(
      expect.arrayContaining(['src/app/(tabs)/(library)/index.tsx', 'src/app/(tabs)/(library)/folder.tsx', 'src/app/tag.tsx', 'src/app/notes.tsx', 'src/app/all-notes.tsx', 'src/app/(tabs)/study/index.tsx', 'src/components/library/home-notices.tsx']),
    );
  });

  it('never "touches" a value with `void x;` to make it a dependency', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) {
          fs.readFileSync(full, 'utf8')
            .split('\n')
            .forEach((line, i) => {
              if (/^\s*void [A-Za-z_$][\w$.]*;\s*$/.test(line)) offenders.push(`${path.relative(ROOT, full)}:${i + 1}`);
            });
        }
      }
    };
    walk(path.join(ROOT, 'src'));
    expect(offenders).toEqual([]);
  });
});
