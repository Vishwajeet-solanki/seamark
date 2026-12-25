import { Directory, File, Paths } from 'expo-file-system';

import { codeloadZipUrl, contentsApiUrl, parseGitHubFile, zipballApiUrl, type RepoName } from '@/shared/github';

import { githubAccount, type GitHubAccount } from './github-token';

/**
 * Talking to GitHub, with the reader's token when there is one. The token is
 * sent to api.github.com and nowhere else. When GitHub refuses it (expired,
 * revoked), public repositories still work: the request is made again
 * without it.
 */

export interface GitHubAnswer {
  response: Response;
  /** Whether a token went with it. */
  signedIn: boolean;
  /** There is a token, but GitHub no longer accepts it. */
  refused: boolean;
}

export const TOKEN_REFUSED = 'GitHub no longer accepts your token. It may have expired: add a new one in Settings.';

function headers(accept: string, account: GitHubAccount | null): Record<string, string> {
  return account ? { Accept: accept, Authorization: `Bearer ${account.token}` } : { Accept: accept };
}

/** GETs an api.github.com address. Rejects only when GitHub can't be reached. */
export async function githubFetch(url: string, accept = 'application/vnd.github+json'): Promise<GitHubAnswer> {
  if (!url.startsWith('https://api.github.com/')) throw new Error('Not a GitHub API address.');
  const account = await githubAccount();
  const response = await fetch(url, { headers: headers(accept, account) });
  if (account && response.status === 401) {
    return { response: await fetch(url, { headers: headers(accept, null) }), signedIn: false, refused: true };
  }
  return { response, signedIn: !!account, refused: false };
}

/** Why a repository wasn't found, with what to do about it. */
export function notFoundMessage(name: string, { signedIn, refused }: Pick<GitHubAnswer, 'signedIn' | 'refused'>): string {
  if (refused) return TOKEN_REFUSED;
  return signedIn
    ? `Couldn’t find ${name}. Check the name, and that your token may read it.`
    : `Couldn’t find ${name}. If it’s private, add a GitHub token first.`;
}

/** Downloads one branch of a repository as a ZIP into the cache. The caller deletes it. */
export async function downloadRepoZip(ref: RepoName, branch: string): Promise<File> {
  const cache = new Directory(Paths.cache, 'imports');
  if (!cache.exists) cache.create({ intermediates: true, idempotent: true });
  const target = new File(cache, `${ref.owner}-${ref.repo}-${Date.now()}.zip`);
  const attempt = async (url: string, options?: { headers: Record<string, string> }) => {
    try {
      return await File.downloadFileAsync(url, target, options);
    } catch (err) {
      if (target.exists) target.delete();
      throw err;
    }
  };
  const account = await githubAccount();
  if (account) {
    try {
      return await attempt(zipballApiUrl(ref, branch), { headers: headers('application/vnd.github+json', account) });
    } catch {
      // Refused, or the token doesn't cover it: a public repository downloads without one.
    }
  }
  return attempt(codeloadZipUrl(ref, branch));
}

/** The text of a file on GitHub that its public address doesn't give (it is private), or null. */
export async function fetchPrivateFile(pageUrl: string): Promise<string | null> {
  const file = parseGitHubFile(pageUrl);
  if (!file || !(await githubAccount())) return null;
  const { response, refused } = await githubFetch(contentsApiUrl(file), 'application/vnd.github.raw+json');
  if (refused) throw new Error(TOKEN_REFUSED);
  return response.ok ? response.text() : null;
}

/** Asks GitHub whose token this is. Throws, in words for the reader, when it isn't usable. */
export async function verifyToken(token: string): Promise<GitHubAccount> {
  let response: Response;
  try {
    response = await fetch('https://api.github.com/user', {
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error('Couldn’t reach GitHub. Check your connection.');
  }
  if (response.status === 401) throw new Error('GitHub doesn’t accept this token. Check that all of it was pasted.');
  if (!response.ok) throw new Error(`GitHub answered ${response.status}. Try again in a while.`);
  const { login = '' } = (await response.json()) as { login?: string };
  // "2027-03-01 10:00:00 UTC"
  const expiry = response.headers.get('github-authentication-token-expiration');
  const expiresAt = expiry ? Date.parse(expiry.replace(' UTC', 'Z').replace(' ', 'T')) : NaN;
  return { token, login, expiresAt: Number.isNaN(expiresAt) ? null : expiresAt };
}
