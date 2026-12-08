/**
 * The Markdown editor's formatting buttons, as pure text transforms: each
 * takes the text and the selection and returns the new text and where the
 * cursor (or selection) should be.
 */

export interface Selection {
  start: number;
  end: number;
}

export interface EditResult {
  text: string;
  selection: Selection;
}

function ordered(sel: Selection): Selection {
  return sel.start <= sel.end ? sel : { start: sel.end, end: sel.start };
}

/**
 * Wraps the selection in `before`/`after` (bold, italic, code). With nothing
 * selected, inserts a placeholder and selects it; on text already wrapped,
 * unwraps it.
 */
export function wrapSelection(text: string, selection: Selection, before: string, after = before, placeholder = 'text'): EditResult {
  const { start, end } = ordered(selection);
  const selected = text.slice(start, end);
  // Already wrapped (the markers sit just outside the selection): unwrap.
  if (selected && text.slice(start - before.length, start) === before && text.slice(end, end + after.length) === after) {
    const next = text.slice(0, start - before.length) + selected + text.slice(end + after.length);
    return { text: next, selection: { start: start - before.length, end: end - before.length } };
  }
  const inner = selected || placeholder;
  const next = text.slice(0, start) + before + inner + after + text.slice(end);
  return { text: next, selection: { start: start + before.length, end: start + before.length + inner.length } };
}

/** The start of the line `index` is on, and the end of the line `endIndex` is on. */
function lineBounds(text: string, start: number, end: number): Selection {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const nl = text.indexOf('\n', Math.max(end - (end > start && text[end - 1] === '\n' ? 1 : 0), start));
  return { start: lineStart, end: nl < 0 ? text.length : nl };
}

const LINE_PREFIX = /^(\s*)(#{1,6}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s?)?/;

/**
 * Gives every selected line a block prefix ("# ", "- ", "1. ", "> ",
 * "- [ ] "), replacing any other block prefix; if all lines already have it,
 * removes it.
 */
export function toggleLinePrefix(text: string, selection: Selection, prefix: string): EditResult {
  const sel = ordered(selection);
  const bounds = lineBounds(text, sel.start, sel.end);
  const lines = text.slice(bounds.start, bounds.end).split('\n');
  const numbered = /^\d+[.)]\s+$/.test(prefix);
  const has = (line: string) => {
    const m = LINE_PREFIX.exec(line);
    const current = m?.[2] ?? '';
    return numbered ? /^\d+[.)]\s+$/.test(current) : current.trimEnd() === prefix.trimEnd();
  };
  const remove = lines.every((line) => !line.trim() || has(line));
  let n = 0;
  const next = lines.map((line) => {
    if (!line.trim()) return line;
    const m = LINE_PREFIX.exec(line)!;
    const indent = m[1] ?? '';
    const body = line.slice(m[0].length);
    if (remove) return indent + body;
    n++;
    return indent + (numbered ? `${n}. ` : prefix) + body;
  });
  const replaced = next.join('\n');
  const result = text.slice(0, bounds.start) + replaced + text.slice(bounds.end);
  const delta = replaced.length - (bounds.end - bounds.start);
  // A single line keeps the cursor where it was in the words; several stay selected.
  if (sel.start === sel.end && lines.length === 1) {
    const caret = Math.max(bounds.start, sel.start + delta);
    return { text: result, selection: { start: caret, end: caret } };
  }
  return { text: result, selection: { start: bounds.start, end: bounds.end + delta } };
}

/** Turns the selection into a link and selects the address part for typing. */
export function insertLink(text: string, selection: Selection): EditResult {
  const { start, end } = ordered(selection);
  const label = text.slice(start, end) || 'link text';
  const url = 'https://';
  const inserted = `[${label}](${url})`;
  const urlStart = start + label.length + 3;
  return {
    text: text.slice(0, start) + inserted + text.slice(end),
    selection: { start: urlStart, end: urlStart + url.length },
  };
}

/** Puts the selection (or an empty line) in a fenced code block. */
export function insertCodeBlock(text: string, selection: Selection): EditResult {
  const { start, end } = ordered(selection);
  const body = text.slice(start, end);
  const lead = start > 0 && text[start - 1] !== '\n' ? '\n' : '';
  const trail = end < text.length && text[end] !== '\n' ? '\n' : '';
  const block = `${lead}\`\`\`\n${body}\n\`\`\`${trail}`;
  const caret = start + lead.length + 4;
  return {
    text: text.slice(0, start) + block + text.slice(end),
    selection: { start: caret, end: caret + body.length },
  };
}

/** Starts a fresh document: a title heading and a blank line to write on. */
export function newDocumentText(title: string): string {
  const clean = title.replace(/\s+/g, ' ').trim();
  return clean ? `# ${clean}\n\n` : '';
}
