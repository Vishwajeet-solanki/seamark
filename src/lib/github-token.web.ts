import type { GitHubAccount } from './github-token';

export type { GitHubAccount } from './github-token';

/** The web preview has no library to import into, and nowhere safe to keep a token. */
export async function githubAccount(): Promise<GitHubAccount | null> {
  return null;
}
export async function saveGitHubAccount(_account: GitHubAccount): Promise<void> {
  throw new Error('Tokens are kept by the iOS and Android apps only.');
}
export async function forgetGitHubAccount(): Promise<void> {}
