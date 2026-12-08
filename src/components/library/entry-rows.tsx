import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { DocEntry, FolderEntry } from '@/lib/library';
import { UNCLASSIFIED } from '@/shared/library-rules';
import type { Chrome } from '@/theme/chrome';

import { Icon, type IconName } from '../icon';

/** A thin progress track; full means finished. */
export function ProgressTrack({ value, chrome, width }: { value: number; chrome: Chrome; width?: number }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={[styles.track, { backgroundColor: chrome.separator }, width ? { width } : { alignSelf: 'stretch' }]}>
      <View style={[styles.fill, { width: `${pct}%`, backgroundColor: pct >= 98 ? chrome.tint : chrome.beacon }]} />
    </View>
  );
}

function Badge({
  text,
  chrome,
  kind,
  icon,
}: {
  text: string | null;
  chrome: Chrome;
  kind: 'doc' | 'folder';
  icon?: IconName;
}) {
  return (
    <View style={[styles.badge, { backgroundColor: kind === 'folder' ? chrome.tintSoft : chrome.grouped }]}>
      {text && !icon ? (
        <Text style={[styles.badgeText, { color: chrome.tint }]}>{text}</Text>
      ) : (
        <Icon name={icon ?? (kind === 'folder' ? 'folder' : 'doc')} size={20} color={chrome.tint} />
      )}
    </View>
  );
}

interface RowProps<T> {
  entry: T;
  chrome: Chrome;
  onPress: () => void;
  onLongPress: () => void;
}

export function DocRow({ entry, chrome, onPress, onLongPress }: RowProps<DocEntry>) {
  const finished = entry.progress >= 0.98;
  const meta = [`${entry.minutes} min`, entry.diagrams ? `${entry.diagrams} diagram${entry.diagrams === 1 ? '' : 's'}` : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`${entry.title}. ${meta}${finished ? '. Read' : ''}`}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? chrome.cardPressed : chrome.card }]}>
      <Badge text={entry.badge} chrome={chrome} kind="doc" />
      <View style={styles.body}>
        <Text style={[styles.title, { color: chrome.text }]} numberOfLines={2}>
          {entry.title}
        </Text>
        {entry.description ? (
          <Text style={[styles.description, { color: chrome.secondary }]} numberOfLines={2}>
            {entry.description}
          </Text>
        ) : null}
        <View style={styles.metaRow}>
          <Text style={[styles.meta, { color: chrome.tertiary }]}>{meta}</Text>
          {finished ? (
            <Icon name="done" size={14} color={chrome.tint} />
          ) : entry.progress > 0.01 ? (
            <ProgressTrack value={entry.progress} chrome={chrome} width={56} />
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

export function FolderRow({ entry, chrome, onPress, onLongPress }: RowProps<FolderEntry>) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`${entry.title}, folder, ${entry.docCount} documents`}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? chrome.cardPressed : chrome.card }]}>
      <Badge
        text={entry.badge}
        chrome={chrome}
        kind="folder"
        icon={
          entry.path === UNCLASSIFIED
            ? 'unclassified'
            : entry.origin === 'linked'
              ? 'linked'
              : entry.origin === 'github'
                ? 'github'
                : undefined
        }
      />
      <View style={styles.body}>
        <Text style={[styles.title, { color: chrome.text }]} numberOfLines={2}>
          {entry.title}
        </Text>
        {entry.description ? (
          <Text style={[styles.description, { color: chrome.secondary }]} numberOfLines={2}>
            {entry.description}
          </Text>
        ) : null}
        <View style={styles.metaRow}>
          <Text style={[styles.meta, { color: chrome.tertiary }]}>
            {entry.docCount ? `${entry.docCount} document${entry.docCount === 1 ? '' : 's'}` : 'Empty'}
            {entry.origin === 'linked' ? ' · linked' : entry.origin === 'github' ? ' · GitHub' : ''}
          </Text>
          {entry.progress > 0 ? <ProgressTrack value={entry.progress} chrome={chrome} width={56} /> : null}
        </View>
      </View>
      <Icon name="chevron" size={14} color={chrome.tertiary} weight="semibold" />
    </Pressable>
  );
}

export function SectionTitle({ children, chrome }: { children: string; chrome: Chrome }) {
  return (
    <Text accessibilityRole="header" style={[styles.section, { color: chrome.secondary }]}>
      {children}
    </Text>
  );
}

export function Separator({ chrome }: { chrome: Chrome }) {
  return <View style={[styles.separator, { backgroundColor: chrome.separator }]} />;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 13 },
  badge: { width: 40, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  badgeText: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  body: { flex: 1, gap: 3 },
  title: { fontSize: 16, fontWeight: '600', lineHeight: 21 },
  description: { fontSize: 14, lineHeight: 19 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  meta: { fontSize: 12.5, fontWeight: '500' },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 2 },
  section: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, paddingHorizontal: 20, paddingTop: 22, paddingBottom: 8 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 70 },
});
