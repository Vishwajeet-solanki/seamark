import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { continueReading } from '@/lib/library';
import { toast } from '@/stores/toast';

/**
 * seamark://continue — the "Continue reading" shortcut on the app icon:
 * opens the document read most recently, where it was left.
 */
export default function ContinueRoute() {
  const router = useRouter();
  useEffect(() => {
    const last = Platform.OS === 'web' ? null : (continueReading(1)[0] ?? null);
    if (last) router.replace({ pathname: '/read', params: { path: last.path } });
    else {
      router.replace('/');
      toast('Nothing to continue yet: open a document first.');
    }
  }, [router]);
  return null;
}
