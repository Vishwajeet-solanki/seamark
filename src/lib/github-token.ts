/**
 * An optional GitHub access token, for private repositories and more frequent
 * update checks. It is kept in the phone's secure storage (Keychain on iOS,
 * Keystore-encrypted on Android), never in the database or a backup, and is
 * only ever sent to api.github.com (see lib/github).
 *
 * iOS keeps Keychain items when an app is uninstalled, so the database, which
 * goes with the app, notes that a token was saved by this install. One left
 * behind by an earlier install is deleted instead of used.
 */

import { getKv, setKv } from './db';

export interface GitHubAccount {
  token: string;
  /** Whose token it is. */
  login: string;
  /** When GitHub said it expires, if it does. */
  expiresAt: number | null;
}

const KEY = 'seamark.github';
const SAVED_HERE = 'githubToken';

/** Loaded when first needed: a build made before secure storage was added still runs without it. */
const store = () => import('expo-secure-store');

let cached: GitHubAccount | null | undefined;

export async function githubAccount(): Promise<GitHubAccount | null> {
  if (cached !== undefined) return cached;
  try {
    const { getItemAsync, deleteItemAsync } = await store();
    let raw = await getItemAsync(KEY);
    if (raw && !getKv<boolean>(SAVED_HERE)) {
      raw = null;
      await deleteItemAsync(KEY);
    }
    const saved = raw ? (JSON.parse(raw) as Partial<GitHubAccount>) : null;
    cached = saved?.token ? { token: saved.token, login: saved.login ?? '', expiresAt: saved.expiresAt ?? null } : null;
  } catch {
    // Unreadable (restored to another phone, storage reset): as if there were none.
    cached = null;
  }
  return cached;
}

export async function saveGitHubAccount(account: GitHubAccount): Promise<void> {
  const { setItemAsync, WHEN_UNLOCKED_THIS_DEVICE_ONLY } = await store();
  await setItemAsync(KEY, JSON.stringify(account), { keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  setKv(SAVED_HERE, true);
  cached = account;
}

export async function forgetGitHubAccount(): Promise<void> {
  await (await store()).deleteItemAsync(KEY);
  setKv(SAVED_HERE, false);
  cached = null;
}
