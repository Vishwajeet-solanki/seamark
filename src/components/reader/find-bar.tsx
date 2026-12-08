import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import type { Chrome } from '@/theme/chrome';

import { Icon } from '../icon';

/** Find in document: query, match count, previous / next, done. */
export function FindBar({
  chrome,
  count,
  index,
  initialQuery,
  onQuery,
  onStep,
  onClose,
}: {
  chrome: Chrome;
  count: number;
  index: number;
  initialQuery: string;
  onQuery: (query: string) => void;
  onStep: (direction: number) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const change = (text: string) => {
    setQuery(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onQuery(text), 220);
  };

  const status = !query.trim() ? '' : count === 0 ? 'No matches' : `${index + 1} of ${count}`;

  return (
    <Animated.View
      entering={FadeInDown.duration(160)}
      exiting={FadeOutDown.duration(120)}
      style={[styles.bar, { backgroundColor: chrome.card, borderColor: chrome.separator }]}>
      <View style={[styles.field, { backgroundColor: chrome.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' }]}>
        <Icon name="search" size={16} color={chrome.secondary} />
        <TextInput
          value={query}
          onChangeText={change}
          onSubmitEditing={() => onStep(1)}
          placeholder="Find in document"
          placeholderTextColor={chrome.tertiary}
          autoFocus
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          submitBehavior="submit"
          clearButtonMode="while-editing"
          style={[styles.input, { color: chrome.text }]}
          accessibilityLabel="Find in document"
        />
        {status ? <Text style={[styles.status, { color: chrome.secondary }]}>{status}</Text> : null}
      </View>
      <Pressable
        onPress={() => onStep(-1)}
        disabled={count === 0}
        hitSlop={8}
        accessibilityLabel="Previous match"
        style={({ pressed }) => [styles.button, { opacity: count === 0 ? 0.35 : pressed ? 0.6 : 1 }]}>
        <Icon name="up" size={18} color={chrome.tint} weight="semibold" />
      </Pressable>
      <Pressable
        onPress={() => onStep(1)}
        disabled={count === 0}
        hitSlop={8}
        accessibilityLabel="Next match"
        style={({ pressed }) => [styles.button, { opacity: count === 0 ? 0.35 : pressed ? 0.6 : 1 }]}>
        <Icon name="down" size={18} color={chrome.tint} weight="semibold" />
      </Pressable>
      <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close find" style={styles.done}>
        <Text style={[styles.doneText, { color: chrome.tint }]}>Done</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 10,
    paddingRight: 6,
    paddingVertical: 8,
    marginHorizontal: 10,
    marginBottom: 8,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, borderRadius: 12, minHeight: 38 },
  input: { flex: 1, fontSize: 16, paddingVertical: Platform.OS === 'android' ? 4 : 8 },
  status: { fontSize: 13, fontVariant: ['tabular-nums'] },
  button: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  done: { paddingHorizontal: 8, height: 36, justifyContent: 'center' },
  doneText: { fontSize: 16, fontWeight: '600' },
});
