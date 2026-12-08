import { Pressable, StyleSheet, Text } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useToast } from '@/stores/toast';
import { useChrome } from '@/theme/chrome';

/** A short message near the bottom of the screen ("Copied", "Imported 12 documents"). */
export function Toaster() {
  const toast = useToast((s) => s.current);
  const dismiss = useToast((s) => s.dismiss);
  const insets = useSafeAreaInsets();
  const chrome = useChrome();
  if (!toast) return null;
  const tone = toast.tone === 'error' ? chrome.danger : toast.tone === 'success' ? chrome.tint : chrome.text;
  return (
    <Animated.View
      key={toast.id}
      entering={FadeInDown.duration(180)}
      exiting={FadeOutDown.duration(160)}
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: insets.bottom + 96 }]}>
      <Pressable
        accessibilityRole="alert"
        onPress={() => dismiss(toast.id)}
        style={[
          styles.toast,
          { backgroundColor: chrome.isDark ? '#26292F' : '#1C1F24', borderColor: tone === chrome.text ? 'transparent' : tone },
        ]}>
        <Text style={styles.text}>{toast.message}</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  toast: {
    maxWidth: 520,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth * 2,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  text: { color: '#FFFFFF', fontSize: 15, fontWeight: '500', textAlign: 'center' },
});
