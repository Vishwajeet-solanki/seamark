import { hashText } from './hash';

/**
 * Ticking checklist items ("- [ ] Pack charger") in a document's Markdown.
 * Only the one character between the brackets changes. Pure.
 *
 * Documents imported from GitHub or a link also remember which items were
 * ticked here: an update can then take the new version and put the ticks back
 * on it, instead of treating a ticked box as an edit that clashes.
 */

/** Everything before the brackets (quote marks, indents, list markers), then the box. */
const TASK = /^((?:\s|>|[-*+]\s|\d{1,9}[.)]\s)*)\[([ xX])\](?=\s|$)/;
const LIST_MARKER_LAST = /(?:[-*+]|\d{1,9}[.)])\s+$/;
const FENCE = /^[\s>]*(`{3,}|~{3,})/;

interface TaskLine {
  /** Offset of the character between the brackets. */
  at: number;
  checked: boolean;
  /** The item's words, for finding it again. */
  text: string;
}

function taskAt(line: string): TaskLine | null {
  const match = TASK.exec(line);
  if (!match || !LIST_MARKER_LAST.test(match[1]!)) return null;
  const at = match[1]!.length + 1;
  return { at, checked: match[2] !== ' ', text: line.slice(match[0].length).replace(/\s+/g, ' ').trim().toLowerCase() };
}

/** Calls `visit` for every checklist item outside code, replacing the line with what it returns. */
function mapTasks(markdown: string, visit: (line: string, task: TaskLine, key: string, number: number) => string): string {
  const lines = markdown.split('\n');
  const seen = new Map<string, number>();
  let fence: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const mark = FENCE.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = null;
      continue;
    }
    if (mark) {
      fence = mark;
      continue;
    }
    const task = taskAt(line);
    if (!task) continue;
    // Items with the same words are told apart by their order.
    const n = seen.get(task.text) ?? 0;
    seen.set(task.text, n + 1);
    lines[i] = visit(line, task, `${task.text}#${n}`, i + 1);
  }
  return lines.join('\n');
}

const withBox = (line: string, task: TaskLine, checked: boolean) =>
  task.checked === checked ? line : `${line.slice(0, task.at)}${checked ? 'x' : ' '}${line.slice(task.at + 1)}`;

/** Ticks or clears the item on `line` (from 1). Null when there is no checklist item there. */
export function setTask(markdown: string, line: number, checked: boolean): string | null {
  const lines = markdown.split('\n');
  const text = lines[line - 1];
  const task = text === undefined ? null : taskAt(text);
  if (!task) return null;
  lines[line - 1] = withBox(text!, task, checked);
  return lines.join('\n');
}

/** What was ticked in Seamark since a document was imported. */
export interface TickRecord {
  /** Fingerprint of the imported document with every box cleared. */
  base: string;
  /** Items changed here, and what to. */
  ticks: Record<string, boolean>;
}

const cleared = (markdown: string) => hashText(mapTasks(markdown, (line, task) => withBox(line, task, false)));

/** Whether nothing but ticks changed since the import `record` describes. */
export function onlyTicked(markdown: string, record: TickRecord | undefined): record is TickRecord {
  return !!record && cleared(markdown) === record.base;
}

/**
 * Notes that the item on `line` of `before` is being set to `checked`.
 * `imported` is the fingerprint the document was imported with. Undefined
 * when the document also has other edits: those are for the reader to settle.
 */
export function recordTick(
  record: TickRecord | undefined,
  before: string,
  line: number,
  checked: boolean,
  imported: string | undefined,
): TickRecord | undefined {
  const base = onlyTicked(before, record) ? record : hashText(before) === imported ? { base: cleared(before), ticks: {} } : undefined;
  if (!base) return undefined;
  const ticks = { ...base.ticks };
  mapTasks(before, (text, task, key, number) => {
    if (number === line && task.checked !== checked) {
      // Back to how it was imported: nothing to carry over.
      if (key in ticks) delete ticks[key];
      else ticks[key] = checked;
    }
    return text;
  });
  return { base: base.base, ticks };
}

/** Puts recorded ticks on a newer version of the document. Items that are gone are forgotten. */
export function applyTicks(incoming: string, record: TickRecord): { text: string; record: TickRecord } {
  const ticks: Record<string, boolean> = {};
  const text = mapTasks(incoming, (line, task, key) => {
    const checked = record.ticks[key];
    if (checked === undefined || checked === task.checked) return line;
    ticks[key] = checked;
    return withBox(line, task, checked);
  });
  return { text, record: { base: cleared(incoming), ticks } };
}
