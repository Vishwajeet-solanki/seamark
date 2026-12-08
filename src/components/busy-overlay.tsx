import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';

import { useBusy } from '@/stores/busy';
import { useChrome } from '@/theme/chrome';

export function BusyOverlay() {
  const label = useBusy((s) => s.label);
  const chrome = useChrome();
  return (
    <Modal visible={label !== null} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: chrome.card }]}>
          <ActivityIndicator size="large" color={chrome.tint} />
          <Text style={[styles.label, { color: chrome.text }]}>{label}</Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.32)' },
  card: { minWidth: 200, maxWidth: 300, alignItems: 'center', gap: 14, paddingVertical: 24, paddingHorizontal: 24, borderRadius: 22 },
  label: { fontSize: 15, fontWeight: '500', textAlign: 'center' },
});
