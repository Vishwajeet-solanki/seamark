import { ActionSheetIOS, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';

import { useChrome } from '@/theme/chrome';

import { Icon, type IconName } from './icon';

/**
 * A list of actions for one thing (a document, a folder, "add"). The native
 * action sheet on iOS; a themed bottom sheet elsewhere.
 */
export interface SheetAction {
  label: string;
  icon?: IconName;
  destructive?: boolean;
  onPress: () => void;
}

interface SheetRequest {
  title?: string;
  message?: string;
  actions: SheetAction[];
}

const useSheet = create<{ request: SheetRequest | null; set(r: SheetRequest | null): void }>((set) => ({
  request: null,
  set: (request) => set({ request }),
}));

/** How long the Android sheet takes to fade away (the Modal's fade animation). */
const SHEET_CLOSE_MS = 280;

export function showActions(request: SheetRequest) {
  if (Platform.OS === 'ios') {
    const labels = [...request.actions.map((a) => a.label), 'Cancel'];
    const destructive = request.actions.map((a, i) => (a.destructive ? i : -1)).filter((i) => i >= 0);
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: request.title,
        message: request.message,
        options: labels,
        cancelButtonIndex: labels.length - 1,
        destructiveButtonIndex: destructive,
      },
      (index) => {
        request.actions[index]?.onPress();
      },
    );
    return;
  }
  useSheet.getState().set(request);
}

/** Renders requested sheets on platforms without a native action sheet. Mount once, at the root. */
export function ActionSheetHost() {
  const request = useSheet((s) => s.request);
  const close = () => useSheet.getState().set(null);
  const chrome = useChrome();
  const insets = useSafeAreaInsets();
  if (Platform.OS === 'ios') return null;

  return (
    <Modal visible={!!request} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close">
        <Pressable
          style={[styles.sheet, { backgroundColor: chrome.card, paddingBottom: insets.bottom + 8 }]}
          onPress={(e) => e.stopPropagation()}>
          <View style={[styles.handle, { backgroundColor: chrome.separator }]} />
          {request?.title ? (
            <Text style={[styles.title, { color: chrome.text }]} numberOfLines={2}>
              {request.title}
            </Text>
          ) : null}
          {request?.message ? (
            <Text style={[styles.message, { color: chrome.secondary }]} numberOfLines={3}>
              {request.message}
            </Text>
          ) : null}
          {request?.actions.map((action) => (
            <Pressable
              key={action.label}
              accessibilityRole="button"
              onPress={() => {
                close();
                // Let the sheet's window close before the action opens a picker, an alert or
                // another sheet: Android can drop or misplace windows opened while it fades.
                setTimeout(action.onPress, SHEET_CLOSE_MS);
              }}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: chrome.cardPressed }]}>
              {action.icon ? (
                <Icon name={action.icon} size={22} color={action.destructive ? chrome.danger : chrome.secondary} />
              ) : null}
              <Text style={[styles.label, { color: action.destructive ? chrome.danger : chrome.text }]}>{action.label}</Text>
            </Pressable>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.38)' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 8, paddingHorizontal: 8 },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: 10 },
  title: { fontSize: 16, fontWeight: '600', paddingHorizontal: 16, paddingBottom: 2 },
  message: { fontSize: 14, paddingHorizontal: 16, paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 14 },
  label: { fontSize: 16 },
});
