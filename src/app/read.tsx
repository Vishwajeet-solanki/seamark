import { useLocalSearchParams } from 'expo-router';

import { ReaderView } from '@/components/reader/reader-view';

/**
 * The reader as a screen of its own (the tab bar hides while reading). On
 * wide screens, documents opened from the library show in a pane beside it
 * instead (see the library layout); everything else lives in ReaderView.
 */
export default function ReadScreen() {
  const params = useLocalSearchParams<{ path: string; anchor?: string; q?: string; highlight?: string }>();
  const path = params.path ?? '';
  return <ReaderView key={path} path={path} anchor={params.anchor} q={params.q} highlight={params.highlight} />;
}
