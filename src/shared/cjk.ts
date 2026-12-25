/**
 * Chinese and Japanese are written without spaces between words, so anything
 * that counts or looks up words by splitting at spaces sees a whole sentence
 * as one. Here: finding those characters, counting them, and separating them
 * for the search index. Korean puts spaces between words and needs none of
 * this. Pure.
 *
 * Character ranges are spelled out because Hermes has no `\p{Script=Han}`.
 */

/** Ideographs (with 々〆〇), hiragana and katakana (not their punctuation, such as ・). */
const RANGES =
  '\\u3005-\\u3007\\u3041-\\u3096\\u309d-\\u309f\\u30a1-\\u30fa\\u30fc-\\u30ff\\u31f0-\\u31ff\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff\\uff66-\\uff9f\\u{20000}-\\u{323af}';

const ONE = new RegExp(`[${RANGES}]`, 'u');
const EVERY = new RegExp(`[${RANGES}]`, 'gu');
const RUNS = new RegExp(`[${RANGES}]+|[^${RANGES}]+`, 'gu');
/** A character that needs separating from the letter, digit or character after it. */
const BOUNDARY = new RegExp(`[${RANGES}](?=[${RANGES}\\p{L}\\p{N}])|[\\p{L}\\p{N}](?=[${RANGES}])`, 'gu');

/**
 * Put between characters in the search index. A control character: the
 * full-text tokenizer splits at it, it takes one byte, and no document has it.
 */
const SEPARATOR = '\u001f';

export function hasCjk(text: string): boolean {
  return ONE.test(text);
}

export function countCjk(text: string): number {
  return text.match(EVERY)?.length ?? 0;
}

/** The text with every Chinese or Japanese character replaced by a space. */
export function withoutCjk(text: string): string {
  return text.replace(EVERY, ' ');
}

/** Text as the search index stores it: each Chinese or Japanese character is a word of its own. */
export function separateCjk(text: string): string {
  return hasCjk(text) ? text.replace(BOUNDARY, `$&${SEPARATOR}`) : text;
}

/** Undoes `separateCjk`, for showing what the index found. */
export function joinCjk(text: string): string {
  return text.includes(SEPARATOR) ? text.split(SEPARATOR).join('') : text;
}

/**
 * What someone typed → an FTS5 query. Every word must appear, each matched as
 * a prefix; a run of Chinese or Japanese is a phrase of its characters, in
 * order. Null when there is nothing to search for.
 */
export function ftsQuery(input: string): string | null {
  const terms: string[] = [];
  for (const word of input.toLowerCase().split(/[^\p{L}\p{N}_]+/u)) {
    if (!word) continue;
    for (const run of word.match(RUNS) ?? []) {
      terms.push(`"${hasCjk(run) ? [...run].join(' ') : run}"*`);
    }
  }
  return terms.length ? terms.slice(0, 12).join(' ') : null;
}

/** Whether a search is worth running yet: two letters, or a single Chinese or Japanese character. */
export function isSearchable(query: string): boolean {
  const q = query.trim();
  return q.length >= 2 || hasCjk(q);
}
