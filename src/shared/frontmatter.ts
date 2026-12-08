import { parse as parseYaml } from 'yaml';

/**
 * Frontmatter, the metadata block some Markdown files open with:
 *
 *   ---
 *   title: Caching in depth
 *   tags: system-design, caching
 *   ---
 *
 * YAML (`---`) is parsed; TOML (`+++`) is recognised and stripped but not
 * parsed. Pure and dependency-light so it runs in Hermes (the indexer) and in
 * the WebView (the renderer) alike.
 */

export interface Frontmatter {
  title?: string;
  description?: string;
  tags: string[];
  date?: string;
  slug?: string;
  raw: Record<string, unknown>;
}

export interface SplitResult {
  frontmatter: Frontmatter | null;
  /** The document without its frontmatter block. */
  body: string;
}

const YAML_OPEN = /^---[ \t]*\r?\n/;
const YAML_CLOSE = /^(?:---|\.\.\.)[ \t]*$/;
const TOML_OPEN = /^\+\+\+[ \t]*\r?\n/;
const TOML_CLOSE = /^\+\+\+[ \t]*$/;

export function splitFrontmatter(source: string): SplitResult {
  const src = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const yaml = YAML_OPEN.test(src);
  const toml = !yaml && TOML_OPEN.test(src);
  if (!yaml && !toml) return { frontmatter: null, body: src };

  const lines = src.split('\n');
  const close = yaml ? YAML_CLOSE : TOML_CLOSE;
  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    if (close.test(lines[i]!.replace(/\r$/, ''))) {
      end = i;
      break;
    }
  }
  if (end < 0) return { frontmatter: null, body: src };

  const block = lines.slice(1, end).join('\n');
  const body = lines.slice(end + 1).join('\n');
  if (toml) return { frontmatter: { tags: [], raw: {} }, body };

  let data: unknown;
  try {
    data = parseYaml(block);
  } catch {
    // A block that is not valid YAML is still a block: drop it from the
    // body so it is not rendered as a stray rule and paragraph.
    return { frontmatter: { tags: [], raw: {} }, body };
  }
  return { frontmatter: normalise(data), body };
}

function normalise(data: unknown): Frontmatter {
  const raw = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  return {
    title: text(raw.title),
    description: text(raw.description ?? raw.summary ?? raw.excerpt),
    tags: list(raw.tags ?? raw.keywords ?? raw.categories),
    date: dateText(raw.date ?? raw.published ?? raw.updated),
    slug: text(raw.slug),
    raw,
  };
}

function text(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() || undefined;
  if (typeof value === 'number') return String(value);
  return undefined;
}

function list(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => text(v)).filter((v): v is string => !!v);
  const single = text(value);
  if (!single) return [];
  return single
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}

function dateText(value: unknown): string | undefined {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === 'string') return value.trim() || undefined;
  return undefined;
}

/**
 * Whether the body opens with a level-one heading (ATX `# Title` or setext
 * `Title` / `=====`), ignoring blank lines and HTML comments. When it does not,
 * the frontmatter title stands in as the document's title.
 */
export function hasLeadingH1(body: string): boolean {
  const lines = body.split('\n');
  let inComment = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (inComment) {
      if (line.includes('-->')) inComment = false;
      continue;
    }
    if (!line) continue;
    if (line.startsWith('<!--')) {
      if (!line.includes('-->')) inComment = true;
      continue;
    }
    if (/^#(?:\s|$)/.test(line)) return true;
    const next = lines[i + 1]?.trim() ?? '';
    return /^=+$/.test(next);
  }
  return false;
}
