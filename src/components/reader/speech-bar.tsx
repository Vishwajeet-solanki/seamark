import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import { nextRate, rateLabel } from '@/shared/speech';
import { useSpeech } from '@/stores/speech';
import type { Chrome } from '@/theme/chrome';

import { Icon, type IconName } from '../icon';

function Control({ icon, label, onPress, chrome, primary }: { icon: IconName; label: string; onPress: () => void; chrome: Chrome; primary?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        styles.control,
        primary && { backgroundColor: chrome.tint },
        pressed && { opacity: 0.7 },
      ]}>
      <Icon name={icon} size={primary ? 22 : 20} color={primary ? (chrome.isDark ? '#00131A' : '#FFFFFF') : chrome.text} />
    </Pressable>
  );
}

/** The read-aloud player: previous / play-pause / next paragraph, speed, stop. */
export function SpeechBar({ chrome }: { chrome: Chrome }) {
  const status = useSpeech((s) => s.status);
  const index = useSpeech((s) => s.index);
  const total = useSpeech((s) => s.blocks.length);
  const rate = useSpeech((s) => s.rate);
  const speech = useSpeech.getState;

  return (
    <Animated.View
      entering={FadeInDown.duration(180)}
      exiting={FadeOutDown.duration(140)}
      style={[styles.bar, { backgroundColor: chrome.card, borderColor: chrome.separator }]}>
      <View style={styles.info}>
        <Text style={[styles.kicker, { color: chrome.tint }]}>Reading aloud</Text>
        <Text style={[styles.count, { color: chrome.secondary }]}>
          {Math.min(index + 1, total)} of {total}
        </Text>
      </View>
      <Control icon="previous" label="Previous paragraph" onPress={() => speech().previous()} chrome={chrome} />
      <Control
        icon={status === 'playing' ? 'pause' : 'play'}
        label={status === 'playing' ? 'Pause' : 'Play'}
        onPress={() => speech().toggle()}
        chrome={chrome}
        primary
      />
      <Control icon="next" label="Next paragraph" onPress={() => speech().next()} chrome={chrome} />
      <Pressable
        onPress={() => speech().setRate(nextRate(rate))}
        accessibilityRole="button"
        accessibilityLabel={`Speed ${rateLabel(rate)}`}
        style={({ pressed }) => [styles.rate, { borderColor: chrome.separator }, pressed && { opacity: 0.7 }]}>
        <Text style={[styles.rateText, { color: chrome.text }]}>{rateLabel(rate)}</Text>
      </Pressable>
      <Control icon="close" label="Stop reading aloud" onPress={() => speech().stop()} chrome={chrome} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    marginHorizontal: 12,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  info: { flex: 1, minWidth: 0 },
  kicker: { fontSize: 11.5, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  count: { fontSize: 12.5, fontVariant: ['tabular-nums'] },
  control: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  rate: { minWidth: 44, height: 32, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  rateText: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
