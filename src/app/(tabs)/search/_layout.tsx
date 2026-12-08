import { Stack } from 'expo-router';

import { useChrome } from '@/theme/chrome';

export default function SearchStack() {
  const chrome = useChrome();
  return (
    <Stack
      screenOptions={{
        headerTintColor: chrome.tint,
        headerLargeTitle: true,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: chrome.grouped },
      }}>
      <Stack.Screen name="index" options={{ title: 'Search' }} />
    </Stack>
  );
}
