import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PALETTES } from '@/shared/palettes';
import type { FontChoice, MarginChoice, ThemePreference } from '@/shared/reader-types';
import { FONT_SIZE, LINE_HEIGHT, useSettings } from '@/stores/settings';
import { readerChrome, useReaderTheme, type Chrome } from '@/theme/chrome';

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'Auto' },
  { value: 'light', label: 'Light' },
  { value: 'sepia', label: 'Sepia' },
  { value: 'dark', label: 'Dark' },
  { value: 'black', label: 'Black' },
];

const FONTS: { value: FontChoice; label: string; family?: string }[] = [
  { value: 'sans', label: 'Sans' },
  { value: 'serif', label: 'Serif', family: 'serif' },
  { value: 'mono', label: 'Mono', family: 'monospace' },
];

const MARGINS: { value: MarginChoice; label: string }[] = [
  { value: 'compact', label: 'Narrow' },
  { value: 'normal', label: 'Normal' },
  { value: 'roomy', label: 'Wide' },
];

function Segmented<T extends string>({
  options,
  value,
  onChange,
  chrome,
}: {
  options: { value: T; label: string; family?: string }[];
  value: T;
  onChange: (v: T) => void;
  chrome: Chrome;
}) {
  return (
    <View style={[styles.segmented, { backgroundColor: chrome.card }]} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={[styles.segment, on && { backgroundColor: chrome.background, borderColor: chrome.separator }]}>
            <Text style={[styles.segmentText, { color: on ? chrome.text : chrome.secondary, fontFamily: o.family }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Stepper({
  label,
  value,
  onMinus,
  onPlus,
  minusLabel,
  plusLabel,
  chrome,
}: {
  label: string;
  value: string;
  onMinus: () => void;
  onPlus: () => void;
  minusLabel: string;
  plusLabel: string;
  chrome: Chrome;
}) {
  return (
    <View style={styles.stepRow}>
      <Text style={[styles.rowLabel, { color: chrome.text }]}>{label}</Text>
      <View style={[styles.stepper, { backgroundColor: chrome.card }]}>
        <Pressable onPress={onMinus} accessibilityLabel={`${label}: ${minusLabel}`} style={styles.stepButton} hitSlop={6}>
          <Text style={[styles.stepGlyph, { color: chrome.text, fontSize: 15 }]}>{minusLabel}</Text>
        </Pressable>
        <Text style={[styles.stepValue, { color: chrome.secondary }]}>{value}</Text>
        <Pressable onPress={onPlus} accessibilityLabel={`${label}: ${plusLabel}`} style={styles.stepButton} hitSlop={6}>
          <Text style={[styles.stepGlyph, { color: chrome.text, fontSize: 21 }]}>{plusLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Toggle({ label, value, onChange, chrome }: { label: string; value: boolean; onChange: (v: boolean) => void; chrome: Chrome }) {
  return (
    <View style={styles.toggleRow}>
      <Text style={[styles.rowLabel, { color: chrome.text }]}>{label}</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: chrome.tint }} accessibilityLabel={label} />
    </View>
  );
}

/** "Aa": the reading controls, applied live to the page behind the sheet. */
export default function AppearanceSheet() {
  const insets = useSafeAreaInsets();
  const chrome = readerChrome(useReaderTheme());
  const s = useSettings();

  return (
    <ScrollView
      style={{ backgroundColor: chrome.background }}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 20 }]}
      bounces={false}>
      <Text style={[styles.heading, { color: chrome.text }]}>Appearance</Text>

      <View style={styles.themes} accessibilityRole="radiogroup">
        {THEMES.map((t) => {
          const palette = t.value === 'system' ? null : PALETTES[t.value];
          const on = s.theme === t.value;
          return (
            <Pressable
              key={t.value}
              onPress={() => s.update({ theme: t.value })}
              accessibilityRole="radio"
              accessibilityLabel={`${t.label} theme`}
              accessibilityState={{ selected: on }}
              style={styles.themeItem}>
              <View
                style={[
                  styles.swatch,
                  palette
                    ? { backgroundColor: palette.bg, borderColor: on ? chrome.tint : palette.border }
                    : { backgroundColor: '#FFFFFF', borderColor: on ? chrome.tint : chrome.separator, overflow: 'hidden' },
                  on && styles.swatchOn,
                ]}>
                {palette ? (
                  <Text style={[styles.swatchText, { color: palette.text }]}>Aa</Text>
                ) : (
                  <>
                    <View style={styles.autoDark} />
                    <Text style={[styles.swatchText, { color: '#777' }]}>Aa</Text>
                  </>
                )}
              </View>
              <Text style={[styles.themeLabel, { color: on ? chrome.tint : chrome.secondary }]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Segmented options={FONTS} value={s.font} onChange={(font) => s.update({ font })} chrome={chrome} />

      <Stepper
        label="Text size"
        value={`${s.fontSize}`}
        minusLabel="A"
        plusLabel="A"
        onMinus={() => s.update({ fontSize: s.fontSize - 1 })}
        onPlus={() => s.update({ fontSize: s.fontSize + 1 })}
        chrome={chrome}
      />
      <Stepper
        label="Line spacing"
        value={s.lineHeight.toFixed(2).replace(/0$/, '')}
        minusLabel="−"
        plusLabel="+"
        onMinus={() => s.update({ lineHeight: s.lineHeight - 0.05 })}
        onPlus={() => s.update({ lineHeight: s.lineHeight + 0.05 })}
        chrome={chrome}
      />

      <View style={styles.stepRow}>
        <Text style={[styles.rowLabel, { color: chrome.text }]}>Margins</Text>
        <View style={{ width: 210 }}>
          <Segmented options={MARGINS} value={s.margins} onChange={(margins) => s.update({ margins })} chrome={chrome} />
        </View>
      </View>

      <View style={[styles.divider, { backgroundColor: chrome.separator }]} />
      <Toggle label="Justify text" value={s.justify} onChange={(justify) => s.update({ justify })} chrome={chrome} />
      <Toggle label="Wrap long code lines" value={s.codeWrap} onChange={(codeWrap) => s.update({ codeWrap })} chrome={chrome} />
      <Toggle label="Hide answers until tapped" value={s.foldAnswers} onChange={(foldAnswers) => s.update({ foldAnswers })} chrome={chrome} />
      <Text style={[styles.hint, { color: chrome.tertiary }]}>
        Size {FONT_SIZE.min}–{FONT_SIZE.max} · spacing {LINE_HEIGHT.min}–{LINE_HEIGHT.max}. More options in Settings.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 22, gap: 16 },
  heading: { fontSize: 19, fontWeight: '700' },
  themes: { flexDirection: 'row', justifyContent: 'space-between' },
  themeItem: { alignItems: 'center', gap: 6 },
  swatch: { width: 54, height: 54, borderRadius: 27, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  swatchOn: { borderWidth: 3 },
  swatchText: { fontSize: 18, fontWeight: '600' },
  autoDark: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '50%', backgroundColor: '#15171B' },
  themeLabel: { fontSize: 12.5, fontWeight: '600' },
  segmented: { flexDirection: 'row', borderRadius: 12, padding: 3, gap: 3 },
  segment: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: 'transparent' },
  segmentText: { fontSize: 15, fontWeight: '600' },
  stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  rowLabel: { fontSize: 16 },
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, overflow: 'hidden' },
  stepButton: { width: 52, height: 40, alignItems: 'center', justifyContent: 'center' },
  stepGlyph: { fontWeight: '600' },
  stepValue: { minWidth: 44, textAlign: 'center', fontSize: 15, fontVariant: ['tabular-nums'] },
  divider: { height: StyleSheet.hairlineWidth },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  hint: { fontSize: 12.5 },
});
