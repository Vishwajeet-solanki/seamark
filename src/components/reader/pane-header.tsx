import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Chrome } from '@/theme/chrome';

import { Icon, type IconName } from '../icon';
import { ReaderTitle } from './reader-title';

export interface PaneAction {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

/** The reading pane's own header (two-pane layout): title and progress, with the reader's buttons. */
export function PaneHeader({ path, title, chrome, actions }: { path: string; title: string; chrome: Chrome; actions: PaneAction[] }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingTop: insets.top + 6, backgroundColor: chrome.background, borderBottomColor: chrome.separator }]}>
      <View style={styles.title}>
        <ReaderTitle path={path} title={title} chrome={chrome} />
      </View>
      <View style={styles.actions}>
        {actions.map((a) => (
          <Pressable
            key={a.label}
            onPress={a.onPress}
            disabled={a.disabled}
            accessibilityRole="button"
            accessibilityLabel={a.label}
            hitSlop={4}
            style={({ pressed }) => [styles.button, { opacity: a.disabled ? 0.4 : 1 }, pressed && { backgroundColor: chrome.cardPressed }]}>
            <Icon name={a.icon} size={20} color={chrome.tint} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  title: { flex: 1, alignItems: 'flex-start', minWidth: 0 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  button: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
