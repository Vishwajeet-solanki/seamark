import type { HighlighterCore, LanguageInput } from 'shiki/core';

/**
 * Syntax highlighting with Shiki (TextMate grammars, VS Code's colours).
 *
 * Fine-grained and lazy: the core and three themes load on the first code
 * block; each grammar loads the first time its language appears. Every block
 * is coloured for all three palettes at once (CSS variables), so switching
 * the reader theme never re-highlights anything.
 */

type Loader = () => LanguageInput;

const GRAMMARS: Record<string, Loader> = {
  typescript: () => import('@shikijs/langs/typescript'),
  tsx: () => import('@shikijs/langs/tsx'),
  javascript: () => import('@shikijs/langs/javascript'),
  jsx: () => import('@shikijs/langs/jsx'),
  json: () => import('@shikijs/langs/json'),
  jsonc: () => import('@shikijs/langs/jsonc'),
  json5: () => import('@shikijs/langs/json5'),
  python: () => import('@shikijs/langs/python'),
  java: () => import('@shikijs/langs/java'),
  kotlin: () => import('@shikijs/langs/kotlin'),
  swift: () => import('@shikijs/langs/swift'),
  go: () => import('@shikijs/langs/go'),
  rust: () => import('@shikijs/langs/rust'),
  c: () => import('@shikijs/langs/c'),
  cpp: () => import('@shikijs/langs/cpp'),
  csharp: () => import('@shikijs/langs/csharp'),
  'objective-c': () => import('@shikijs/langs/objective-c'),
  dart: () => import('@shikijs/langs/dart'),
  scala: () => import('@shikijs/langs/scala'),
  groovy: () => import('@shikijs/langs/groovy'),
  ruby: () => import('@shikijs/langs/ruby'),
  php: () => import('@shikijs/langs/php'),
  perl: () => import('@shikijs/langs/perl'),
  lua: () => import('@shikijs/langs/lua'),
  r: () => import('@shikijs/langs/r'),
  elixir: () => import('@shikijs/langs/elixir'),
  haskell: () => import('@shikijs/langs/haskell'),
  zig: () => import('@shikijs/langs/zig'),
  sql: () => import('@shikijs/langs/sql'),
  graphql: () => import('@shikijs/langs/graphql'),
  prisma: () => import('@shikijs/langs/prisma'),
  proto: () => import('@shikijs/langs/proto'),
  shellscript: () => import('@shikijs/langs/shellscript'),
  shellsession: () => import('@shikijs/langs/shellsession'),
  powershell: () => import('@shikijs/langs/powershell'),
  bat: () => import('@shikijs/langs/bat'),
  dockerfile: () => import('@shikijs/langs/dockerfile'),
  makefile: () => import('@shikijs/langs/makefile'),
  nginx: () => import('@shikijs/langs/nginx'),
  nix: () => import('@shikijs/langs/nix'),
  hcl: () => import('@shikijs/langs/hcl'),
  terraform: () => import('@shikijs/langs/terraform'),
  yaml: () => import('@shikijs/langs/yaml'),
  toml: () => import('@shikijs/langs/toml'),
  ini: () => import('@shikijs/langs/ini'),
  properties: () => import('@shikijs/langs/properties'),
  dotenv: () => import('@shikijs/langs/dotenv'),
  xml: () => import('@shikijs/langs/xml'),
  html: () => import('@shikijs/langs/html'),
  css: () => import('@shikijs/langs/css'),
  scss: () => import('@shikijs/langs/scss'),
  vue: () => import('@shikijs/langs/vue'),
  svelte: () => import('@shikijs/langs/svelte'),
  astro: () => import('@shikijs/langs/astro'),
  markdown: () => import('@shikijs/langs/markdown'),
  latex: () => import('@shikijs/langs/latex'),
  http: () => import('@shikijs/langs/http'),
  diff: () => import('@shikijs/langs/diff'),
  regex: () => import('@shikijs/langs/regex'),
  csv: () => import('@shikijs/langs/csv'),
  log: () => import('@shikijs/langs/log'),
  mermaid: () => import('@shikijs/langs/mermaid'),
};

const ALIASES: Record<string, string> = {
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  node: 'javascript',
  py: 'python',
  python3: 'python',
  kt: 'kotlin',
  kts: 'kotlin',
  rs: 'rust',
  golang: 'go',
  'c++': 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  h: 'c',
  cs: 'csharp',
  'c#': 'csharp',
  objc: 'objective-c',
  rb: 'ruby',
  ex: 'elixir',
  exs: 'elixir',
  hs: 'haskell',
  sh: 'shellscript',
  bash: 'shellscript',
  zsh: 'shellscript',
  shell: 'shellscript',
  fish: 'shellscript',
  console: 'shellsession',
  terminal: 'shellsession',
  ps: 'powershell',
  ps1: 'powershell',
  pwsh: 'powershell',
  cmd: 'bat',
  batch: 'bat',
  docker: 'dockerfile',
  containerfile: 'dockerfile',
  make: 'makefile',
  mk: 'makefile',
  tf: 'terraform',
  yml: 'yaml',
  env: 'dotenv',
  conf: 'ini',
  cfg: 'ini',
  svg: 'xml',
  plist: 'xml',
  xhtml: 'html',
  htm: 'html',
  md: 'markdown',
  mdx: 'markdown',
  tex: 'latex',
  protobuf: 'proto',
  gql: 'graphql',
  patch: 'diff',
  postgres: 'sql',
  postgresql: 'sql',
  psql: 'sql',
  mysql: 'sql',
  sqlite: 'sql',
  plsql: 'sql',
  tsql: 'sql',
};

/** Fences that are deliberately plain: no colouring, no language badge noise. */
const PLAIN = new Set(['', 'text', 'txt', 'plain', 'plaintext', 'output', 'none', 'nohighlight', 'ascii', 'raw']);

export const THEMES = {
  light: 'github-light-default',
  dark: 'github-dark-default',
  sepia: 'solarized-light',
} as const;

export function resolveLanguage(lang: string | null | undefined): string | null {
  const key = (lang ?? '').trim().toLowerCase();
  if (PLAIN.has(key)) return null;
  const id = ALIASES[key] ?? key;
  return GRAMMARS[id] ? id : null;
}

/** A short, human label for a fence's language ("TypeScript" would be nicer, but the fence word is what authors wrote). */
export function languageLabel(lang: string | null | undefined): string | null {
  const key = (lang ?? '').trim();
  if (PLAIN.has(key.toLowerCase())) return null;
  return key;
}

let core: Promise<HighlighterCore> | null = null;

function highlighter(): Promise<HighlighterCore> {
  core ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
      import('shiki/core'),
      import('shiki/engine/javascript'),
    ]);
    return createHighlighterCore({
      themes: [
        import('@shikijs/themes/github-light-default'),
        import('@shikijs/themes/github-dark-default'),
        import('@shikijs/themes/solarized-light'),
      ],
      langs: [],
      engine: createJavaScriptRegexEngine({ forgiving: true }),
    });
  })();
  return core;
}

const loading = new Map<string, Promise<void>>();

async function ensureLanguage(h: HighlighterCore, id: string): Promise<void> {
  if (h.getLoadedLanguages().includes(id)) return;
  let pending = loading.get(id);
  if (!pending) {
    pending = h.loadLanguage(GRAMMARS[id]!());
    loading.set(id, pending);
  }
  await pending;
}

const cache = new Map<string, string>();
const CACHE_LIMIT = 400;

export function cachedHighlight(code: string, lang: string | null | undefined): string | null {
  const id = resolveLanguage(lang);
  return id ? (cache.get(`${id}\n${code}`) ?? null) : null;
}

/** HTML for a code block, coloured for every reader theme, or null for plain text / unknown languages. */
export async function highlightCode(code: string, lang: string | null | undefined): Promise<string | null> {
  const id = resolveLanguage(lang);
  if (!id) return null;
  const key = `${id}\n${code}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const h = await highlighter();
  await ensureLanguage(h, id);
  const html = h.codeToHtml(code, { lang: id, themes: THEMES, defaultColor: false });
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, html);
  return html;
}
