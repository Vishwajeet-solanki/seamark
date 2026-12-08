import { Pressable, StyleSheet, View } from 'react-native';

import type { Chrome } from '@/theme/chrome';

import { Icon, type IconName } from '../icon';

/** Header buttons for the web build, where the native toolbar isn't available. */
export function WebReaderActions({
  chrome,
  actions,
}: {
  chrome: Chrome;
  actions: { icon: IconName; label: string; onPress: () => void }[];
}) {
  return (
    <View style={styles.row}>
      {actions.map((a) => (
        <Pressable
          key={a.label}
          onPress={a.onPress}
          accessibilityRole="button"
          accessibilityLabel={a.label}
          style={({ pressed }) => [styles.button, pressed && { backgroundColor: chrome.cardPressed }]}>
          <Icon name={a.icon} size={20} color={chrome.tint} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingRight: 8 },
  button: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
