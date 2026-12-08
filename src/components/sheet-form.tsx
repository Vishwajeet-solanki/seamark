import type { ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useChrome } from '@/theme/chrome';

/** A small form presented as a sheet: a heading, one field, one action. */
export function SheetForm({
  title,
  description,
  value,
  onChangeText,
  onSubmit,
  submitLabel,
  busy,
  status,
  inputProps,
  children,
}: {
  title: string;
  description?: string;
  value: string;
  onChangeText: (text: string) => void;
  onSubmit: () => void;
  submitLabel: string;
  busy?: boolean;
  status?: string | null;
  inputProps?: TextInputProps;
  children?: ReactNode;
}) {
  const chrome = useChrome();
  const insets = useSafeAreaInsets();
  const disabled = busy || !value.trim();
  return (
    <View style={[styles.sheet, { backgroundColor: chrome.background, paddingBottom: insets.bottom + 16 }]}>
      <Text style={[styles.title, { color: chrome.text }]}>{title}</Text>
      {description ? <Text style={[styles.description, { color: chrome.secondary }]}>{description}</Text> : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={() => !disabled && onSubmit()}
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="go"
        placeholderTextColor={chrome.tertiary}
        editable={!busy}
        style={[styles.input, { color: chrome.text, backgroundColor: chrome.grouped, borderColor: chrome.separator }]}
        {...inputProps}
      />
      {children}
      {status ? <Text style={[styles.status, { color: chrome.secondary }]}>{status}</Text> : null}
      <Pressable
        onPress={onSubmit}
        disabled={disabled}
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, { backgroundColor: chrome.tint, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 }]}>
        {busy ? (
          <ActivityIndicator color={chrome.isDark ? '#00131A' : '#FFFFFF'} />
        ) : (
          <Text style={[styles.buttonText, { color: chrome.isDark ? '#00131A' : '#FFFFFF' }]}>{submitLabel}</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: 20, paddingTop: 24, gap: 12 },
  title: { fontSize: 20, fontWeight: '700' },
  description: { fontSize: 15, lineHeight: 21 },
  input: {
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'android' ? 10 : 13,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  status: { fontSize: 14 },
  button: { height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  buttonText: { fontSize: 17, fontWeight: '600' },
});
