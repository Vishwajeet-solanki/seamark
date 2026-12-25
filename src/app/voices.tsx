import * as Speech from 'expo-speech';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { baseLanguage, phoneLanguage } from '@/shared/language';
import { languageName, otherLanguages, voicesFor, type PhoneVoice, type VoiceEntry, type VoiceLanguage } from '@/shared/voices';
import { useSettings } from '@/stores/settings';
import { AUTOMATIC, useSpeech } from '@/stores/speech';
import { useChrome, type Chrome } from '@/theme/chrome';

type Item = { kind: 'voice'; voice: VoiceEntry | null } | { kind: 'language'; language: VoiceLanguage };

/** The phone's voices, asked for again whenever the app comes back (one may have been downloaded meanwhile). */
function usePhoneVoices(): PhoneVoice[] | null {
  const [voices, setVoices] = useState<PhoneVoice[] | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      Speech.getAvailableVoicesAsync()
        .catch(() => [])
        .then((list) => {
          if (live) setVoices(list);
        });
    void load();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load();
    });
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return voices;
}

function VoiceRow({
  title,
  detail,
  selected,
  playing,
  chrome,
  onChoose,
  onPlay,
}: {
  title: string;
  detail: string;
  selected: boolean;
  playing: boolean;
  chrome: Chrome;
  onChoose: () => void;
  onPlay: () => void;
}) {
  return (
    <View style={styles.row}>
      <Pressable
        onPress={onChoose}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={detail ? `${title}, ${detail}` : title}
        style={({ pressed }) => [styles.choose, pressed && { opacity: 0.6 }]}>
        <View style={styles.mark}>{selected ? <Icon name="check" size={18} color={chrome.tint} weight="semibold" /> : null}</View>
        <View style={styles.body}>
          <Text style={[styles.title, { color: selected ? chrome.tint : chrome.text }]} numberOfLines={1}>
            {title}
          </Text>
          {detail ? (
            <Text style={[styles.detail, { color: chrome.secondary }]} numberOfLines={1}>
              {detail}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <Pressable
        onPress={onPlay}
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Stop' : `Listen to ${title}`}
        hitSlop={6}
        style={({ pressed }) => [styles.play, { backgroundColor: playing ? chrome.tint : chrome.tintSoft, opacity: pressed ? 0.7 : 1 }]}>
        <Icon name={playing ? 'stop' : 'play'} size={18} color={playing ? chrome.card : chrome.tint} />
      </Pressable>
    </View>
  );
}

/**
 * The voices that read documents aloud: the ones for the phone's language,
 * and the other languages, each opening this screen again for its own
 * (`lang`). Tap a voice to use it, or its play button to hear it first.
 */
export default function VoicesScreen() {
  const params = useLocalSearchParams<{ lang?: string }>();
  const router = useRouter();
  const chrome = useChrome();
  const voices = usePhoneVoices();
  const phone = phoneLanguage();
  const language = baseLanguage(params.lang || phone);
  const isPhones = language === baseLanguage(phone);
  const chosen = useSettings((s) => s.voices);
  const previewing = useSpeech((s) => s.previewing);

  useFocusEffect(useCallback(() => () => useSpeech.getState().stopPreview(), []));

  const entries = useMemo(() => voicesFor(language, phone, voices ?? []), [language, phone, voices]);
  const languages = useMemo(() => (params.lang ? [] : otherLanguages(phone, voices ?? [])), [params.lang, phone, voices]);
  // A picked voice the phone no longer has isn't used, so it isn't shown as chosen either.
  const current = entries.find((v) => v.id === chosen[language]?.id)?.id ?? AUTOMATIC;

  const sections: { key: string; title: string; data: Item[] }[] = [
    {
      key: 'voices',
      // A single language's screen has its name at the top already.
      title: params.lang ? '' : languageName(language),
      data: [{ kind: 'voice', voice: null }, ...entries.map((voice): Item => ({ kind: 'voice', voice }))],
    },
  ];
  if (languages.length) {
    sections.push({
      key: 'languages',
      title: 'Documents in other languages',
      data: languages.map((l): Item => ({ kind: 'language', language: l })),
    });
  }

  const renderItem = (item: Item) => {
    if (item.kind === 'language') {
      const { code, name } = item.language;
      return (
        <Pressable
          onPress={() => router.push({ pathname: '/voices', params: { lang: code } })}
          accessibilityRole="button"
          style={({ pressed }) => [styles.language, pressed && { backgroundColor: chrome.cardPressed }]}>
          <Text style={[styles.title, styles.languageName, { color: chrome.text }]} numberOfLines={1}>
            {name}
          </Text>
          <Text style={[styles.detail, { color: chrome.secondary }]} numberOfLines={1}>
            {chosen[code]?.name ?? 'Automatic'}
          </Text>
          <Icon name="chevron" size={14} color={chrome.tertiary} weight="semibold" />
        </Pressable>
      );
    }
    const { voice } = item;
    const id = voice?.id ?? AUTOMATIC;
    return (
      <VoiceRow
        title={voice?.name ?? 'Automatic'}
        detail={voice ? voice.detail : isPhones ? 'Your phone’s usual voice' : 'The best one on this phone'}
        selected={current === id}
        playing={previewing === id}
        chrome={chrome}
        onChoose={() => void useSpeech.getState().setVoice(language, voice)}
        onPlay={() => void useSpeech.getState().preview(language, voice)}
      />
    );
  };

  return (
    <>
      <Stack.Screen options={{ title: params.lang ? languageName(language) : 'Voices' }} />
      <SectionList
        sections={sections}
        keyExtractor={(item) => (item.kind === 'language' ? `language:${item.language.code}` : `voice:${item.voice?.id ?? AUTOMATIC}`)}
        extraData={[chosen, previewing, chrome]}
        contentInsetAdjustmentBehavior="automatic"
        stickySectionHeadersEnabled={false}
        style={{ backgroundColor: chrome.grouped }}
        contentContainerStyle={styles.content}
        renderSectionHeader={({ section }) =>
          section.title ? <Text style={[styles.section, { color: chrome.secondary }]}>{section.title}</Text> : <View style={styles.gap} />
        }
        renderItem={({ item, index, section }) => (
          <View
            style={[
              styles.card,
              { backgroundColor: chrome.card },
              index === 0 && styles.first,
              index === section.data.length - 1 && styles.last,
            ]}>
            {index ? <View style={[styles.line, item.kind === 'voice' && styles.inset, { backgroundColor: chrome.separator }]} /> : null}
            {renderItem(item)}
          </View>
        )}
        renderSectionFooter={({ section }) =>
          section.key !== 'voices' ? null : voices === null ? (
            <ActivityIndicator style={styles.loading} color={chrome.tint} />
          ) : (
            <Text style={[styles.footer, { color: chrome.secondary }]}>
              {entries.length ? '' : 'This phone lists no other voices for this language. '}
              These are your phone’s own voices.{' '}
              {Platform.OS === 'ios'
                ? 'You can download better ones in the Settings app, under Accessibility.'
                : 'You can download more in your phone’s text-to-speech settings.'}{' '}
              Voices marked as needing the internet are left out.
            </Text>
          )
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 60 },
  section: { fontSize: 14, fontWeight: '600', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
  card: { marginHorizontal: 16, overflow: 'hidden' },
  first: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  last: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  gap: { height: 16 },
  line: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  inset: { marginLeft: 46 },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 12 },
  choose: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingVertical: 9 },
  mark: { width: 46, alignItems: 'center' },
  body: { flex: 1, gap: 2, paddingRight: 10 },
  title: { fontSize: 16.5, fontWeight: '500' },
  detail: { fontSize: 13.5 },
  play: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  language: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50, paddingHorizontal: 16, paddingVertical: 10 },
  languageName: { flex: 1 },
  loading: { marginTop: 24 },
  footer: { fontSize: 13, lineHeight: 18, paddingHorizontal: 20, paddingTop: 10 },
});
