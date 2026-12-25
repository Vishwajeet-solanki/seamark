import * as LocalAuthentication from 'expo-local-authentication';
import { useEffect, useRef, useState } from 'react';
import { AppState, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useSettings } from '@/stores/settings';
import { useChrome } from '@/theme/chrome';

import { Icon } from './icon';

/**
 * App lock: with it on, Seamark asks for the phone's own fingerprint, face or
 * screen-lock PIN when it opens, and again after it has been away longer
 * than the chosen time. Seamark never sees the fingerprint or the PIN — the
 * phone checks them and only answers yes or no.
 */

/** Whether this phone can lock Seamark (it needs a screen lock of its own), and why not. */
export async function lockAvailability(): Promise<{ ok: boolean; reason?: string }> {
  if (Platform.OS === 'web') return { ok: false, reason: 'App lock works in the iOS and Android apps.' };
  try {
    const level = await LocalAuthentication.getEnrolledLevelAsync();
    if (level === LocalAuthentication.SecurityLevel.NONE) {
      return { ok: false, reason: 'Set up a screen lock on your phone first (a PIN, pattern, fingerprint or face).' };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'This phone can’t lock apps.' };
  }
}

/**
 * Whether the phone is asking for the owner right now. On Android 10 and
 * older the PIN or pattern screen is a separate screen, so Seamark goes to the
 * background and comes back while it is up: that is not time away.
 */
let confirming = false;

/** Asks the phone to confirm it's its owner. */
export async function confirmOwner(prompt = 'Unlock Seamark'): Promise<boolean> {
  confirming = true;
  try {
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: prompt, cancelLabel: 'Cancel', disableDeviceFallback: false });
    return result.success;
  } catch {
    return false;
  } finally {
    confirming = false;
  }
}

/** Covers the app while it is locked. Mount once, at the root. */
export function AppLockGate() {
  const enabled = useSettings((s) => s.appLock);
  const lockAfter = useSettings((s) => s.lockAfter);
  const chrome = useChrome();
  // Locked from the start when the lock is on (read once: the setting can't change before the first frame).
  const [locked, setLocked] = useState(() => useSettings.getState().appLock);
  const [asking, setAsking] = useState(false);
  const away = useRef<number | null>(null);
  const shown = enabled && locked && Platform.OS !== 'web';

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        if (!confirming) away.current ??= Date.now();
      } else if (state === 'active') {
        const since = away.current;
        away.current = null;
        if (since !== null && useSettings.getState().appLock && Date.now() - since >= lockAfter * 1000) setLocked(true);
      }
    });
    return () => sub.remove();
  }, [lockAfter]);

  const unlock = async () => {
    if (asking) return;
    setAsking(true);
    const ok = await confirmOwner();
    setAsking(false);
    if (ok) setLocked(false);
  };

  // Ask straight away when the lock appears (a beat later, once it is on screen).
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => void unlock(), 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  if (!shown) return null;
  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={[styles.cover, { backgroundColor: chrome.grouped }]}>
        <View style={[styles.mark, { backgroundColor: chrome.tintSoft }]}>
          <Icon name="lock" size={38} color={chrome.tint} />
        </View>
        <Text style={[styles.title, { color: chrome.text }]}>Seamark is locked</Text>
        <Text style={[styles.body, { color: chrome.secondary }]}>Unlock with your fingerprint, face or your phone’s PIN.</Text>
        <Pressable
          onPress={() => void unlock()}
          disabled={asking}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, { backgroundColor: chrome.tint, opacity: asking ? 0.5 : pressed ? 0.85 : 1 }]}>
          <Text style={[styles.buttonText, { color: chrome.isDark ? '#00131A' : '#FFFFFF' }]}>Unlock</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  cover: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  mark: { width: 84, height: 84, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  title: { fontSize: 22, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 320 },
  button: { marginTop: 14, paddingHorizontal: 36, height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 17, fontWeight: '600' },
});
