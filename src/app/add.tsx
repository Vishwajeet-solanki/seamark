import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import { useImport } from '@/hooks/use-import';

/**
 * seamark://add — the "Add files" shortcut on the app icon: the library, with
 * the file picker open over it.
 */
export default function AddRoute() {
  const router = useRouter();
  const { addFiles } = useImport();
  useEffect(() => {
    router.replace('/');
    // Once the library is on screen (a picker opened during the transition can be lost). Not
    // cancelled on unmount: replacing this route unmounts it straight away.
    setTimeout(() => addFiles(''), 700);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
