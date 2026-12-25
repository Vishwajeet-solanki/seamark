import { Button, FieldGroup, Host, Picker, Row, Slider, Spacer, Switch, Text } from '@expo/ui';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useMemo } from 'react';
import { Alert, Platform } from 'react-native';

import { confirmOwner, lockAvailability } from '@/components/app-lock';
import { PRIVACY_POLICY_URL } from '@/content/links';
import { useImport } from '@/hooks/use-import';
import { useGitHubAccount } from '@/hooks/use-github-account';
import { backupState } from '@/lib/backup-state';
import { allDocs, allSources, clearReadingHistory, clearStudyProgress, countHighlights, deleteDocs } from '@/lib/db';
import { GUIDE_PATH } from '@/lib/documents';
import { exportFolder } from '@/lib/library-actions';
import { BACKUP_EVERY } from '@/shared/backup-reminder';
import { timeAgo } from '@/shared/drafts';
import { baseLanguage, phoneLanguage } from '@/shared/language';
import type { DiagramLayout, FontChoice, MarginChoice, ThemePreference } from '@/shared/reader-types';
import { useLibrary } from '@/stores/library';
import { useReaderSession } from '@/stores/reader-session';
import { FONT_SIZE, LINE_HEIGHT, LOCK_AFTER, NEW_PER_DAY, useSettings } from '@/stores/settings';
import { useStudy } from '@/stores/study';
import { toast } from '@/stores/toast';
import { useChrome } from '@/theme/chrome';

const THEMES: { label: string; value: ThemePreference }[] = [
  { label: 'Automatic', value: 'system' },
  { label: 'Light', value: 'light' },
  { label: 'Sepia', value: 'sepia' },
  { label: 'Dark', value: 'dark' },
  { label: 'Black', value: 'black' },
];
const FONTS: { label: string; value: FontChoice }[] = [
  { label: 'Sans serif', value: 'sans' },
  { label: 'Serif', value: 'serif' },
  { label: 'Monospace', value: 'mono' },
];
const MARGINS: { label: string; value: MarginChoice }[] = [
  { label: 'Narrow', value: 'compact' },
  { label: 'Normal', value: 'normal' },
  { label: 'Wide', value: 'roomy' },
];
const LAYOUTS: { label: string; value: DiagramLayout }[] = [
  { label: 'Classic', value: 'classic' },
  { label: 'ELK', value: 'elk' },
];
const LOCK_LABELS: Record<(typeof LOCK_AFTER)[number], string> = {
  0: 'Immediately',
  60: 'After 1 minute',
  300: 'After 5 minutes',
  900: 'After 15 minutes',
};
const LOCK_CHOICES = LOCK_AFTER.map((value) => ({ label: LOCK_LABELS[value], value: value as number }));
const NEW_CHOICES = NEW_PER_DAY.map((value) => ({ label: String(value), value: value as number }));
const REMIND_LABELS: Record<(typeof BACKUP_EVERY)[number], string> = {
  0: 'Never',
  7: 'Every week',
  30: 'Every month',
  90: 'Every 3 months',
};
const REMIND_CHOICES = BACKUP_EVERY.map((value) => ({ label: REMIND_LABELS[value], value: value as number }));

/**
 * Library totals. `version` (the library's change counter) is an argument so
 * they follow every change: see "Reading the library during render" in
 * src/lib/library.ts.
 */
function readStats(_version: number, _notesVersion: number) {
  if (Platform.OS === 'web') return { docs: 0, diagrams: 0, highlights: 0, sources: 0, backup: 'Never' };
  const docs = allDocs();
  const { last } = backupState();
  return {
    docs: docs.length,
    diagrams: docs.reduce((n, d) => n + d.diagrams, 0),
    highlights: countHighlights(),
    sources: allSources().length,
    backup: last === null ? 'Never' : timeAgo(last, Date.now()).replace(/^./, (c) => c.toUpperCase()),
  };
}

export default function SettingsScreen() {
  const s = useSettings();
  const chrome = useChrome();
  const router = useRouter();
  const version = useLibrary((st) => st.version);
  const ink = { color: chrome.text };
  const quiet = { color: chrome.secondary, fontSize: 13 };

  const notesVersion = useReaderSession((st) => st.notesVersion);
  const stats = useMemo(() => readStats(version, notesVersion), [version, notesVersion]);
  const { account } = useGitHubAccount();
  const { addZip } = useImport();

  const openPrivacyPolicy = () =>
    void WebBrowser.openBrowserAsync(PRIVACY_POLICY_URL, { controlsColor: chrome.tint, toolbarColor: chrome.background }).catch(() =>
      toast(`Couldn’t open the privacy policy. It’s at ${PRIVACY_POLICY_URL}`, 'error'),
    );

  const setLock = async (on: boolean) => {
    if (on) {
      const available = await lockAvailability();
      if (!available.ok) {
        toast(available.reason ?? 'This phone can’t lock apps.', 'error');
        return;
      }
    }
    // Turning the lock on or off is confirmed by the phone's owner.
    if (!(await confirmOwner(on ? 'Lock Seamark' : 'Turn off the lock'))) return;
    s.update({ appLock: on });
    toast(on ? 'Seamark will ask to unlock' : 'App lock is off');
  };

  function choice<T extends string | number>(label: string, value: T, options: { label: string; value: T }[], onChange: (v: T) => void) {
    return (
      <Row alignment="center" spacing={12}>
        <Text textStyle={ink}>{label}</Text>
        <Spacer flexible />
        <Picker selectedValue={value} onValueChange={onChange}>
          {options.map((o) => (
            <Picker.Item key={String(o.value)} label={o.label} value={o.value} />
          ))}
        </Picker>
      </Row>
    );
  }

  const rebuild = async () => {
    const docs = allDocs().map((d) => d.path);
    deleteDocs(docs);
    const report = await useLibrary.getState().refresh();
    toast(`Indexed ${report.added + report.updated} documents`, 'success');
  };

  const clearHistory = () =>
    Alert.alert('Clear reading history?', 'Seamark will forget where you stopped in every document.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          clearReadingHistory();
          useLibrary.getState().touch();
          toast('Reading history cleared');
        },
      },
    ]);

  const clearStudy = () =>
    Alert.alert('Start studying over?', 'Seamark will forget which cards you know, and your days in a row. Your documents and highlights stay.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Start over',
        style: 'destructive',
        onPress: () => {
          clearStudyProgress();
          useStudy.getState().changed();
          toast('Study progress cleared');
        },
      },
    ]);

  return (
    <Host style={{ flex: 1 }} colorScheme={chrome.isDark ? 'dark' : 'light'}>
      <FieldGroup>
        <FieldGroup.Section title="Reading">
          {choice('Theme', s.theme, THEMES, (theme) => s.update({ theme }))}
          {choice('Typeface', s.font, FONTS, (font) => s.update({ font }))}
          <Row alignment="center" spacing={12}>
            <Text textStyle={ink}>Text size</Text>
            <Spacer flexible />
            <Text textStyle={quiet}>{String(s.fontSize)}</Text>
          </Row>
          <Slider value={s.fontSize} min={FONT_SIZE.min} max={FONT_SIZE.max} step={1} onValueChange={(fontSize) => s.update({ fontSize })} />
          <Row alignment="center" spacing={12}>
            <Text textStyle={ink}>Line spacing</Text>
            <Spacer flexible />
            <Text textStyle={quiet}>{s.lineHeight.toFixed(2)}</Text>
          </Row>
          <Slider
            value={s.lineHeight}
            min={LINE_HEIGHT.min}
            max={LINE_HEIGHT.max}
            step={0.05}
            onValueChange={(lineHeight) => s.update({ lineHeight })}
          />
          {choice('Margins', s.margins, MARGINS, (margins) => s.update({ margins }))}
          <Switch label="Justify text" value={s.justify} onValueChange={(justify) => s.update({ justify })} />
          <Switch label="Show document details" value={s.showInfo} onValueChange={(showInfo) => s.update({ showInfo })} />
          <Switch label="Keep screen on while reading" value={s.keepAwake} onValueChange={(keepAwake) => s.update({ keepAwake })} />
        </FieldGroup.Section>

        {Platform.OS !== 'web' ? (
          <FieldGroup.Section title="Read aloud">
            <Button
              label={`Voice: ${s.voices[baseLanguage(phoneLanguage())]?.name ?? 'Automatic'}`}
              variant="text"
              onPress={() => router.push('/voices')}
            />
            <FieldGroup.SectionFooter>
              <Text textStyle={quiet}>Listen to your phone’s voices and pick the one that reads to you, for each language you read in.</Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        ) : null}

        <FieldGroup.Section title="Code and diagrams">
          <Switch label="Wrap long code lines" value={s.codeWrap} onValueChange={(codeWrap) => s.update({ codeWrap })} />
          {choice('Diagram layout', s.diagramLayout, LAYOUTS, (diagramLayout) => s.update({ diagramLayout }))}
          <Switch label="Hide answers until tapped" value={s.foldAnswers} onValueChange={(foldAnswers) => s.update({ foldAnswers })} />
          <FieldGroup.SectionFooter>
            <Text textStyle={quiet}>
              Classic lays diagrams out the way most were drawn (dagre). ELK can untangle large flowcharts. Quotes that start with a bold
              “Answer:” fold away until you tap them.
            </Text>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>

        {Platform.OS !== 'web' ? (
          <FieldGroup.Section title="Study">
            {choice('New cards a day', s.newPerDay, NEW_CHOICES, (newPerDay) => s.update({ newPerDay }))}
            <Switch label="Make cards from highlights" value={s.studyHighlights} onValueChange={(studyHighlights) => s.update({ studyHighlights })} />
            <Button label="Clear study progress" variant="text" onPress={clearStudy} />
            <FieldGroup.SectionFooter>
              <Text textStyle={quiet}>
                Questions with their answers in your documents become flashcards. New ones come on top of the cards that are due again.
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        ) : null}

        <FieldGroup.Section title="Library">
          <Row alignment="center" spacing={12}>
            <Text textStyle={ink}>Documents</Text>
            <Spacer flexible />
            <Text textStyle={quiet}>{`${stats.docs} · ${stats.diagrams} diagrams · ${stats.highlights} highlights`}</Text>
          </Row>
          <Button label="All notes and highlights" variant="text" onPress={() => router.push('/all-notes')} />
          <Button
            label={stats.sources ? `Imports and linked folders (${stats.sources})` : 'Imports and linked folders'}
            variant="text"
            onPress={() => router.push('/sources')}
          />
          <Button label="Rebuild the index" variant="text" onPress={() => void rebuild()} />
          <Button label="Clear reading history" variant="text" onPress={clearHistory} />
          {Platform.OS === 'ios' ? (
            <FieldGroup.SectionFooter>
              <Text textStyle={quiet}>
                Seamark’s library is also a folder in the Files app (On My iPhone › Seamark); files added there appear when you return.
              </Text>
            </FieldGroup.SectionFooter>
          ) : null}
        </FieldGroup.Section>

        {Platform.OS !== 'web' ? (
          <FieldGroup.Section title="Backup">
            <Row alignment="center" spacing={12}>
              <Text textStyle={ink}>Last backup</Text>
              <Spacer flexible />
              <Text textStyle={quiet}>{stats.backup}</Text>
            </Row>
            {choice('Remind me', s.backupEvery, REMIND_CHOICES, (backupEvery) => s.update({ backupEvery }))}
            <Button label="Back up the library…" variant="text" onPress={() => void exportFolder('')} />
            <Button label="Restore a backup…" variant="text" onPress={() => addZip('')} />
            <FieldGroup.SectionFooter>
              <Text textStyle={quiet}>
                A backup is a ZIP of every folder, with your highlights, notes, flashcards’ progress, favourites and reading positions. Keep it
                somewhere other than this phone, and restore it here or on a new one.
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        ) : null}

        {Platform.OS !== 'web' ? (
          <FieldGroup.Section title="GitHub">
            <Button
              label={account ? `Connected as ${account.login || 'GitHub user'}` : 'Private repositories…'}
              variant="text"
              onPress={() => router.push('/github-token')}
            />
            <FieldGroup.SectionFooter>
              <Text textStyle={quiet}>
                Public repositories work without this. For private ones, connect Seamark with a read-only key you make on GitHub. The steps are inside.
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        ) : null}

        {Platform.OS !== 'web' ? (
          <FieldGroup.Section title="Privacy">
            <Switch label="Lock Seamark" value={s.appLock} onValueChange={(on) => void setLock(on)} />
            {s.appLock ? choice('Lock again', s.lockAfter, LOCK_CHOICES, (lockAfter) => s.update({ lockAfter })) : null}
            <FieldGroup.SectionFooter>
              <Text textStyle={quiet}>
                Asks for your fingerprint, face or phone PIN when Seamark opens. The phone checks it; Seamark never sees it.
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        ) : null}

        <FieldGroup.Section title="Help">
          <Button label="Read the Seamark guide" variant="text" onPress={() => router.push({ pathname: '/read', params: { path: GUIDE_PATH } })} />
          <Button label="Reset reading settings" variant="text" onPress={() => s.reset()} />
        </FieldGroup.Section>

        <FieldGroup.Section title="About">
          <Row alignment="center" spacing={12}>
            <Text textStyle={ink}>Seamark</Text>
            <Spacer flexible />
            <Text textStyle={quiet}>{Constants.expoConfig?.version ?? '1.0.0'}</Text>
          </Row>
          <Button label="Privacy policy" variant="text" onPress={openPrivacyPolicy} />
          <FieldGroup.SectionFooter>
            <Text textStyle={quiet}>A reader for Markdown and Mermaid. Rendering by unified, Shiki, KaTeX and Mermaid.</Text>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
      </FieldGroup>
    </Host>
  );
}
