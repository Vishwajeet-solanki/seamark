import { describe, expect, it } from 'vitest';

import { baseLanguage } from '@/shared/language';
import { chooseVoice, isOnlineVoice, languageName, otherLanguages, regionName, sampleText, voicesFor } from '@/shared/voices';

const android = (identifier: string, language: string) => ({ identifier, name: identifier, language, quality: 'Enhanced' });
const ios = (identifier: string, name: string, language: string, quality = 'Default') => ({ identifier, name, language, quality });

const ANDROID = [
  android('en-us-x-sfg-network', 'en-US'),
  android('en-us-x-sfg-local', 'en-US'),
  android('en-in-x-ene-local', 'en-IN'),
  android('en-in-x-ena-local', 'en-IN'),
  android('hi-in-x-hia-local', 'hi-IN'),
  android('iw-il-x-heb-local', 'iw-IL'),
  android('fr-fr-x-vlf-network', 'fr-FR'),
];

describe('the phone’s voices', () => {
  it('leaves out the ones that need the internet, everywhere', () => {
    expect(ANDROID.filter(isOnlineVoice).map((v) => v.identifier)).toEqual(['en-us-x-sfg-network', 'fr-fr-x-vlf-network']);
    expect(voicesFor('en', 'en-IN', ANDROID).map((v) => v.id)).not.toContain('en-us-x-sfg-network');
    expect(otherLanguages('en-IN', ANDROID).map((l) => l.code)).toEqual(['he', 'hi']);
    expect(chooseVoice('en', 'hi-IN', ANDROID.slice(0, 2))?.identifier).toBe('en-us-x-sfg-local');
    expect(chooseVoice('fr', 'en-IN', ANDROID)).toBeNull();
  });

  it('numbers voices that only have a code, the phone’s region first', () => {
    expect(voicesFor('en', 'en-IN', ANDROID)).toEqual([
      { id: 'en-in-x-ena-local', name: 'Voice 1', detail: 'India · High quality' },
      { id: 'en-in-x-ene-local', name: 'Voice 2', detail: 'India · High quality' },
      { id: 'en-us-x-sfg-local', name: 'Voice 3', detail: 'United States · High quality' },
    ]);
  });

  it('keeps iOS’s names, best voices first and novelty ones last', () => {
    const voices = [
      ios('com.apple.speech.synthesis.voice.Bells', 'Bells', 'en-US'),
      ios('com.apple.voice.compact.en-GB.Daniel', 'Daniel', 'en-GB'),
      ios('com.apple.voice.compact.en-US.Samantha', 'Samantha', 'en-US'),
      ios('com.apple.voice.enhanced.en-US.Samantha', 'Samantha (Enhanced)', 'en-US', 'Enhanced'),
      ios('com.apple.voice.premium.en-US.Zoe', 'Zoe (Premium)', 'en-US'),
    ];
    expect(voicesFor('en', 'en-US', voices).map((v) => `${v.name}: ${v.detail}`)).toEqual([
      'Zoe: United States · Highest quality',
      'Samantha: United States · High quality',
      'Samantha: United States',
      'Daniel: United Kingdom',
      'Bells: United States',
    ]);
    expect(chooseVoice('en', 'de-DE', voices)?.identifier).toContain('premium');
  });

  it('knows a language by its old and new codes', () => {
    expect(baseLanguage('iw-IL')).toBe('he');
    expect(baseLanguage('in_ID')).toBe('id');
    expect(chooseVoice('he', 'en-IN', ANDROID)?.identifier).toBe('iw-il-x-heb-local');
  });

  it('names languages and regions, and falls back to their codes', () => {
    expect([languageName('pt-BR'), languageName('xx')]).toEqual(['Portuguese', 'XX']);
    expect([regionName('en-GB'), regionName('zh-Hant-TW'), regionName('es-419'), regionName('en-QQ'), regionName('en')]).toEqual([
      'United Kingdom',
      'Taiwan',
      'Latin America',
      'QQ',
      '',
    ]);
  });

  it('has something to say in every language', () => {
    expect(sampleText('hi-IN')).toMatch(/[\u0900-\u097f]/);
    expect(sampleText('kn')).toMatch(/^1, 2/);
  });
});
