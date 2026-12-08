import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Chrome } from '@/theme/chrome';

import { Icon, type IconName } from '../icon';

function Action({ icon, label, onPress, chrome, primary }: { icon: IconName; label: string; onPress: () => void; chrome: Chrome; primary?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.action,
        { backgroundColor: primary ? chrome.tint : chrome.card, opacity: pressed ? 0.8 : 1, borderColor: chrome.separator },
      ]}>
      <Icon name={icon} size={18} color={primary ? (chrome.isDark ? '#00131A' : '#FFFFFF') : chrome.tint} weight="semibold" />
      <Text style={[styles.actionText, { color: primary ? (chrome.isDark ? '#00131A' : '#FFFFFF') : chrome.text }]}>{label}</Text>
    </Pressable>
  );
}

export interface StartAction {
  icon: IconName;
  label: string;
  onPress: () => void;
  primary?: boolean;
}

/** First run: what Seamark is for, and each way in as its own button (no menu in between). */
export function EmptyLibrary({ chrome, actions }: { chrome: Chrome; actions: StartAction[] }) {
  return (
    <View style={styles.wrap}>
      <View style={[styles.mark, { backgroundColor: chrome.tintSoft }]}>
        <Icon name="book" size={40} color={chrome.tint} />
      </View>
      <Text style={[styles.title, { color: chrome.text }]}>Your library is empty</Text>
      <Text style={[styles.body, { color: chrome.secondary }]}>
        Add Markdown documents and read them with diagrams drawn and code coloured.
        {Platform.OS === 'web'
          ? ''
          : ' You can also open a .md file from any app with “Open with Seamark”, or share one to Seamark.'}
        {Platform.OS === 'ios' ? ' Files dropped into Seamark’s folder in the Files app appear here too.' : ''}
      </Text>
      <View style={styles.actions}>
        {actions.map((action) => (
          <Action key={action.label} {...action} chrome={chrome} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 48, paddingBottom: 32, gap: 12 },
  mark: { width: 84, height: 84, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  title: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 420 },
  actions: { alignSelf: 'stretch', gap: 10, marginTop: 14, maxWidth: 420, width: '100%', marginHorizontal: 'auto' },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  actionText: { fontSize: 16, fontWeight: '600' },
});
