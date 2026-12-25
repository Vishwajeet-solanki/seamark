import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { githubAccount, type GitHubAccount } from '@/lib/github-token';

/** The GitHub account in use: null when there is none, undefined until secure storage has answered. */
export function useGitHubAccount(): { account: GitHubAccount | null | undefined; reload: () => void } {
  const [account, setAccount] = useState<GitHubAccount | null>();
  const reload = useCallback(() => {
    void githubAccount().then(setAccount);
  }, []);
  // Added or removed in a sheet over this screen: read again when it comes back.
  useFocusEffect(reload);
  return { account, reload };
}
