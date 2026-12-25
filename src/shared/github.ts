/**
 * GitHub (and friends) URL handling for imports. Pure: no network.
 */

export interface GitHubRepoRef {
  owner: string;
  repo: string;
  /** Null means "the repository's default branch". */
  branch: string | null;
  /** A folder inside the repository to import instead of the whole thing. */
  subdir: string | null;
}

const NAME = /^[A-Za-z0-9_.-]+$/;

function clean(segment: string | undefined): string | null {
  if (!segment) return null;
  const s = segment.replace(/\.git$/, '');
  return NAME.test(s) && s !== '.' && s !== '..' ? s : null;
}

/**
 * Accepts `owner/repo`, `owner/repo@branch`, `github.com/owner/repo`,
 * `https://github.com/owner/repo(.git)`, `…/tree/<branch>/<folder>`,
 * `…/blob/<branch>/<folder>/<file>` (imports the file's folder) and
 * `git@github.com:owner/repo.git`.
 */
export function parseGitHubRepo(input: string): GitHubRepoRef | null {
  let s = input.trim();
  if (!s) return null;

  const ssh = /^git@github\.com:([^/]+)\/(.+?)(?:\.git)?\/?$/i.exec(s);
  if (ssh) {
    const owner = clean(ssh[1]);
    const repo = clean(ssh[2]);
    return owner && repo ? { owner, repo, branch: null, subdir: null } : null;
  }

  s = s.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  if (/^github\.com\//i.test(s)) s = s.slice('github.com/'.length);
  else if (s.includes('.') && s.split('/')[0]!.includes('.')) return null; // another host

  s = s.replace(/[?#].*$/, '').replace(/\/+$/, '');
  const [ownerPart, repoPart, kind, branchPart, ...rest] = s.split('/');
  let repoName = repoPart;
  let branch: string | null = null;
  if (repoName?.includes('@')) {
    const at = repoName.indexOf('@');
    branch = repoName.slice(at + 1) || null;
    repoName = repoName.slice(0, at);
  }
  const owner = clean(ownerPart);
  const repo = clean(repoName);
  if (!owner || !repo) return null;

  let subdir: string | null = null;
  if ((kind === 'tree' || kind === 'blob') && branchPart) {
    branch = branchPart;
    const parts = [...rest];
    if (kind === 'blob') parts.pop(); // a file link imports its folder
    subdir = parts.length ? parts.map(decodeSegment).join('/') : null;
  }
  return { owner, repo, branch, subdir };
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function codeloadZipUrl(ref: RepoName, branch: string): string {
  return `https://codeload.github.com/${ref.owner}/${ref.repo}/zip/refs/heads/${encodeURIComponent(branch).replace(/%2F/g, '/')}`;
}

export interface RepoName {
  owner: string;
  repo: string;
  branch?: string | null;
  subdir?: string | null;
}

export function repoApiUrl(ref: RepoName): string {
  return `https://api.github.com/repos/${ref.owner}/${ref.repo}`;
}

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

/** The branch as a ZIP through the API, which (unlike codeload) serves private repositories to a token. */
export function zipballApiUrl(ref: RepoName, branch: string): string {
  return `${repoApiUrl(ref)}/zipball/${encodePath(branch)}`;
}

export function commitApiUrl(ref: RepoName, branch: string): string {
  return `${repoApiUrl(ref)}/commits/${encodeURIComponent(branch)}`;
}

export interface GitHubFileRef {
  owner: string;
  repo: string;
  branch: string;
  path: string;
}

/** The file a GitHub "blob" page or raw address shows. Branches with a slash in their name aren't told apart from folders. */
export function parseGitHubFile(url: string): GitHubFileRef | null {
  const match =
    /^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/([^/]+)\/([^?#]+)/i.exec(url.trim()) ??
    /^https?:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/(?:refs\/heads\/)?([^/]+)\/([^?#]+)/i.exec(url.trim());
  const owner = clean(match?.[1]);
  const repo = clean(match?.[2]);
  if (!match || !owner || !repo) return null;
  return { owner, repo, branch: decodeSegment(match[3]!), path: match[4]!.split('/').map(decodeSegment).join('/') };
}

export function contentsApiUrl(file: GitHubFileRef): string {
  return `${repoApiUrl(file)}/contents/${encodePath(file.path)}?ref=${encodeURIComponent(file.branch)}`;
}

/** Whether text looks like a GitHub token (classic, or fine-grained), so a stray paste is caught early. */
export function looksLikeGitHubToken(text: string): boolean {
  return /^(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|[0-9a-f]{40})$/.test(text.trim());
}

/** When a token expires, from GitHub's header: "2027-03-01 10:00:00 UTC", or with an offset ("-0500") for some tokens. */
export function parseTokenExpiry(header: string | null): number | null {
  const match = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) (?:UTC|([+-]\d{2}):?(\d{2}))$/.exec(header?.trim() ?? '');
  if (!match) return null;
  // Spelled out as ISO: the phone's JavaScript engine reads nothing looser reliably.
  const time = Date.parse(`${match[1]}T${match[2]}${match[3] ? `${match[3]}:${match[4]}` : 'Z'}`);
  return Number.isNaN(time) ? null : time;
}

/**
 * The raw-content URL for a page that shows a file: GitHub and GitLab "blob"
 * pages and GitHub gists. Anything else is returned unchanged.
 */
export function rawUrlFor(url: string): string {
  const trimmed = url.trim();
  const gh = /^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i.exec(trimmed);
  if (gh) return `https://raw.githubusercontent.com/${gh[1]}/${gh[2]}/${gh[3]!.replace(/[?#].*$/, '')}`;
  const gist = /^https?:\/\/gist\.github\.com\/([^/]+)\/([0-9a-f]+)\/?(?:[?#].*)?$/i.exec(trimmed);
  if (gist) return `https://gist.githubusercontent.com/${gist[1]}/${gist[2]}/raw`;
  const gl = /^(https?:\/\/[^/]*gitlab[^/]*\/.+?)\/-\/blob\/(.+)$/i.exec(trimmed);
  if (gl) return `${gl[1]}/-/raw/${gl[2]}`;
  return trimmed;
}

/** A sensible file name for a downloaded document. */
export function fileNameFromUrl(url: string): string {
  try {
    const { pathname } = new URL(url);
    const last = decodeSegment(pathname.split('/').filter(Boolean).pop() ?? '');
    if (!last || last === 'raw') return 'Downloaded.md';
    return /\.[a-z0-9]{1,8}$/i.test(last) ? last : `${last}.md`;
  } catch {
    return 'Downloaded.md';
  }
}
