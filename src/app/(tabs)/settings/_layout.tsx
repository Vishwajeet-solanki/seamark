import { Stack } from 'expo-router';

import { useChrome } from '@/theme/chrome';

export default function SettingsStack() {
  const chrome = useChrome();
  return (
    <Stack
      screenOptions={{
        headerTintColor: chrome.tint,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: chrome.grouped },
      }}>
      <Stack.Screen name="index" options={{ title: 'Settings' }} />
    </Stack>
  );
}
