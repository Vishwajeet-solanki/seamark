import { Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Appearance, AppState, Platform } from 'react-native';

import { ActionSheetHost } from '@/components/action-sheet';
import { AppLockGate } from '@/components/app-lock';
import { BusyOverlay } from '@/components/busy-overlay';
import { Toaster } from '@/components/toaster';
import { useLibrary } from '@/stores/library';
import { useSettings } from '@/stores/settings';
import { isDarkTheme, navigationTheme, useChrome } from '@/theme/chrome';

SplashScreen.preventAutoHideAsync().catch(() => {});

export const unstable_settings = {
  anchor: '(tabs)',
};

export default function RootLayout() {
  const theme = useSettings((s) => s.theme);
  const chrome = useChrome();

  // A chosen reader theme carries over to the whole app (and to native controls).
  useEffect(() => {
    if (Platform.OS === 'web') return;
    Appearance.setColorScheme(theme === 'system' ? 'unspecified' : isDarkTheme(theme) ? 'dark' : 'light');
  }, [theme]);

  // Index the library once the first screen is up, and again whenever the app
  // comes back (documents may have been added through the Files app).
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
    const first = setTimeout(() => void useLibrary.getState().refresh(), 400);
    let last = Date.now();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Date.now() - last > 3000) {
        last = Date.now();
        void useLibrary.getState().refresh();
      }
    });
    return () => {
      clearTimeout(first);
      sub.remove();
    };
  }, []);

  return (
    <ThemeProvider value={navigationTheme(chrome)}>
      <Stack screenOptions={{ headerTintColor: chrome.tint }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="read" options={{ title: '', headerBackButtonDisplayMode: 'minimal' }} />
        <Stack.Screen
          name="reader-toc"
          options={{
            presentation: 'formSheet',
            title: 'Contents',
            sheetAllowedDetents: [0.6, 1],
            sheetGrabberVisible: true,
            sheetCornerRadius: 24,
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="reader-appearance"
          options={{
            presentation: 'formSheet',
            title: 'Appearance',
            sheetAllowedDetents: 'fitToContents',
            sheetGrabberVisible: true,
            sheetCornerRadius: 24,
            headerShown: false,
          }}
        />
        <Stack.Screen name="diagram" options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'fade' }} />
        <Stack.Screen
          name="import/url"
          options={{ presentation: 'formSheet', title: 'Add from a link', sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: true, headerShown: false }}
        />
        <Stack.Screen
          name="import/github"
          options={{ presentation: 'formSheet', title: 'Import from GitHub', sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: true, headerShown: false }}
        />
        <Stack.Screen
          name="github-token"
          options={{ presentation: 'formSheet', title: 'Private repositories', sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: true, headerShown: false }}
        />
        <Stack.Screen name="import/incoming" options={{ presentation: 'modal', title: 'Opening…' }} />
        <Stack.Screen name="import/shared" options={{ presentation: 'modal', title: 'Adding…' }} />
        <Stack.Screen
          name="rename"
          options={{ presentation: 'formSheet', title: 'Rename', sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: true, headerShown: false }}
        />
        <Stack.Screen
          name="new-folder"
          options={{ presentation: 'formSheet', title: 'New folder', sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: true, headerShown: false }}
        />
        <Stack.Screen
          name="move"
          options={{
            presentation: 'formSheet',
            title: 'Move to',
            sheetAllowedDetents: [0.6, 1],
            sheetGrabberVisible: true,
            sheetCornerRadius: 24,
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="notes"
          options={{
            presentation: 'formSheet',
            title: 'Notes',
            sheetAllowedDetents: [0.6, 1],
            sheetGrabberVisible: true,
            sheetCornerRadius: 24,
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="note"
          options={{ presentation: 'formSheet', title: 'Note', sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: true, headerShown: false }}
        />
        <Stack.Screen name="edit" options={{ presentation: 'modal', title: 'Edit', headerShown: true }} />
        <Stack.Screen
          name="new-note"
          options={{ presentation: 'formSheet', title: 'New note', sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: true, headerShown: false }}
        />
        <Stack.Screen name="all-notes" options={{ title: 'All notes', headerBackButtonDisplayMode: 'minimal' }} />
        <Stack.Screen name="voices" options={{ title: 'Voices', headerBackButtonDisplayMode: 'minimal' }} />
        <Stack.Screen name="study-session" options={{ title: 'Study', headerShown: false, animation: 'slide_from_bottom' }} />
        <Stack.Screen name="tag" options={{ title: 'Tag', headerLargeTitle: true, headerBackButtonDisplayMode: 'minimal' }} />
        <Stack.Screen
          name="sources"
          options={{
            presentation: 'formSheet',
            title: 'Sources',
            sheetAllowedDetents: [0.6, 1],
            sheetGrabberVisible: true,
            sheetCornerRadius: 24,
            headerShown: false,
          }}
        />
        <Stack.Screen name="continue" options={{ headerShown: false, animation: 'none' }} />
        <Stack.Screen name="add" options={{ headerShown: false, animation: 'none' }} />
      </Stack>
      <Toaster />
      <ActionSheetHost />
      <BusyOverlay />
      <AppLockGate />
      <StatusBar style={chrome.isDark ? 'light' : 'dark'} />
    </ThemeProvider>
  );
}
