import { baseLanguage } from './language';

/**
 * The phone's text-to-speech voices, sorted and named for people to choose
 * from, and the choice Seamark makes when nobody has. Pure.
 *
 * iOS names its voices ("Samantha"). Android gives codes ("en-gb-x-gba-local"),
 * so those are numbered within their language.
 *
 * Voices marked as sending the text over the internet are never offered or
 * chosen. Only Google's engine marks them, and the phone's usual voice is
 * whatever its settings say.
 */

export interface PhoneVoice {
  identifier: string;
  language: string;
  name?: string;
  quality?: string;
}

/** The voice someone picked for a language. The name is kept to show without asking the phone. */
export interface ChosenVoice {
  id: string;
  name: string;
}

export interface VoiceEntry extends ChosenVoice {
  /** "United Kingdom · High quality", or empty. */
  detail: string;
}

export interface VoiceLanguage {
  /** Two or three letters: "de". */
  code: string;
  name: string;
}

/** Google's Android engine lists each voice twice, "…-local" and "…-network". */
export function isOnlineVoice(voice: PhoneVoice): boolean {
  return /(^|[-_.])network($|[-_.])/i.test(voice.identifier);
}

/** How good a voice sounds. `character` is iOS's novelty and robotic voices ("Bells", "Rocko"). */
const GRADE = { character: 0, standard: 1, enhanced: 2, premium: 3 } as const;
const GRADE_LABELS = ['', '', 'High quality', 'Highest quality'];

function gradeOf(voice: PhoneVoice): number {
  const id = voice.identifier;
  if (/^com\.apple\.(speech\.synthesis\.voice|eloquence)\./i.test(id)) return GRADE.character;
  // expo-speech reports iOS's best voices as "Default"; their identifiers say what they are.
  if (/\.premium\./i.test(id)) return GRADE.premium;
  return voice.quality === 'Enhanced' ? GRADE.enhanced : GRADE.standard;
}

const normalTag = (tag: string) => tag.replace(/_/g, '-').toLowerCase();

/** Voices for `language` that work without the internet. */
function usable<T extends PhoneVoice>(language: string, voices: T[]): T[] {
  const base = baseLanguage(language);
  return voices.filter((v) => baseLanguage(v.language) === base && !isOnlineVoice(v));
}

/**
 * The phone's voice for `language`, preferring the exact region, then a
 * better-sounding one. Null when the phone's own language already is that
 * language (its usual voice is the reader's choice, so it stays) or when the
 * phone has no voice for it.
 */
export function chooseVoice<T extends PhoneVoice>(language: string, phoneLanguage: string, voices: T[]): T | null {
  if (baseLanguage(phoneLanguage) === baseLanguage(language)) return null;
  const wanted = normalTag(language);
  const rank = (v: T) => (normalTag(v.language) === wanted ? 10 : 0) + gradeOf(v);
  return usable(language, voices).reduce<T | null>((best, v) => (!best || rank(v) > rank(best) ? v : best), null);
}

/** Every voice to offer for `language`: the phone's own region first, then the better ones. */
export function voicesFor(language: string, phoneLanguage: string, voices: PhoneVoice[]): VoiceEntry[] {
  const home = normalTag(phoneLanguage);
  const list = usable(language, voices).map((v) => ({
    id: v.identifier,
    // A name that is only the code again is no name.
    name: v.name && v.name !== v.identifier ? v.name.replace(/\s*\((enhanced|premium)\)$/i, '') : '',
    away: normalTag(v.language) === home ? 0 : 1,
    region: regionName(v.language),
    grade: gradeOf(v),
  }));
  list.sort(
    (a, b) =>
      Number(a.grade === GRADE.character) - Number(b.grade === GRADE.character) ||
      a.away - b.away ||
      b.grade - a.grade ||
      compare(a.region, b.region) ||
      compare(a.name, b.name) ||
      compare(a.id, b.id),
  );
  let number = 0;
  return list.map((v) => ({
    id: v.id,
    name: v.name || `Voice ${++number}`,
    detail: [v.region, GRADE_LABELS[v.grade]].filter(Boolean).join(' · '),
  }));
}

/** The languages the phone has voices for, by name, without the phone's own. */
export function otherLanguages(phoneLanguage: string, voices: PhoneVoice[]): VoiceLanguage[] {
  const codes = new Set(voices.filter((v) => !isOnlineVoice(v)).map((v) => baseLanguage(v.language)));
  codes.delete(baseLanguage(phoneLanguage));
  codes.delete('');
  return [...codes].map((code) => ({ code, name: languageName(code) })).sort((a, b) => compare(a.name, b.name));
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// The names are listed here so they don't depend on the JavaScript engine having Intl.DisplayNames.

function table(text: string): Map<string, string> {
  return new Map(text.split(',').map((pair) => pair.trim().split('=') as [string, string]));
}

const LANGUAGES = table(
  `af=Afrikaans, am=Amharic, ar=Arabic, as=Assamese, bg=Bulgarian, bn=Bengali, brx=Bodo, bs=Bosnian, ca=Catalan, cs=Czech, cy=Welsh,
   da=Danish, de=German, doi=Dogri, el=Greek, en=English, es=Spanish, et=Estonian, eu=Basque, fa=Persian, fi=Finnish, fil=Filipino,
   fr=French, ga=Irish, gl=Galician, gu=Gujarati, ha=Hausa, he=Hebrew, hi=Hindi, hr=Croatian, hu=Hungarian, id=Indonesian, is=Icelandic,
   it=Italian, ja=Japanese, jv=Javanese, kk=Kazakh, km=Khmer, kn=Kannada, ko=Korean, kok=Konkani, ks=Kashmiri, lt=Lithuanian, lv=Latvian,
   mai=Maithili, ml=Malayalam, mni=Manipuri, mr=Marathi, ms=Malay, my=Burmese, nb=Norwegian, ne=Nepali, nl=Dutch, no=Norwegian, or=Odia,
   pa=Punjabi, pl=Polish, pt=Portuguese, ro=Romanian, ru=Russian, sa=Sanskrit, sat=Santali, sd=Sindhi, si=Sinhala, sk=Slovak, sl=Slovenian,
   sq=Albanian, sr=Serbian, su=Sundanese, sv=Swedish, sw=Swahili, ta=Tamil, te=Telugu, th=Thai, tr=Turkish, uk=Ukrainian, ur=Urdu,
   vi=Vietnamese, yue=Cantonese, zh=Chinese`,
);

const REGIONS = table(
  `001=World, 419=Latin America, AE=United Arab Emirates, AR=Argentina, AT=Austria, AU=Australia, BD=Bangladesh, BE=Belgium, BR=Brazil,
   CA=Canada, CH=Switzerland, CL=Chile, CN=China, CO=Colombia, DE=Germany, EG=Egypt, ES=Spain, FR=France, GB=United Kingdom, HK=Hong Kong,
   ID=Indonesia, IE=Ireland, IN=India, IT=Italy, KE=Kenya, MX=Mexico, NG=Nigeria, NL=Netherlands, NZ=New Zealand, PH=Philippines,
   PK=Pakistan, PT=Portugal, SA=Saudi Arabia, SG=Singapore, TW=Taiwan, TZ=Tanzania, US=United States, ZA=South Africa`,
);

export function languageName(tag: string): string {
  const code = baseLanguage(tag);
  return LANGUAGES.get(code) ?? code.toUpperCase();
}

/** "en-GB" → "United Kingdom"; empty when the tag has no region. */
export function regionName(tag: string): string {
  const region = tag
    .split(/[-_]/)
    .slice(1)
    .find((part) => /^([a-z]{2}|\d{3})$/i.test(part))
    ?.toUpperCase();
  return region ? (REGIONS.get(region) ?? region) : '';
}

/** "This is the voice that will read your documents", or close to it. */
const SAMPLES: Record<string, string> = {
  en: 'Hello. This is how your documents will sound when they are read aloud.',
  es: 'Hola. Así sonarán tus documentos cuando se lean en voz alta.',
  fr: 'Bonjour. Voici la voix qui lira vos documents.',
  de: 'Hallo. So klingen deine Dokumente, wenn sie vorgelesen werden.',
  it: 'Ciao. Questa è la voce che leggerà i tuoi documenti.',
  pt: 'Olá. Esta é a voz que vai ler os seus documentos.',
  nl: 'Hallo. Dit is de stem die je documenten voorleest.',
  sv: 'Hej. Det här är rösten som läser dina dokument.',
  da: 'Hej. Det er denne stemme, der læser dine dokumenter.',
  pl: 'Cześć. Ten głos będzie czytać twoje dokumenty.',
  tr: 'Merhaba. Belgelerinizi bu ses okuyacak.',
  id: 'Halo. Inilah suara yang akan membacakan dokumen Anda.',
  vi: 'Xin chào. Đây là giọng sẽ đọc tài liệu của bạn.',
  ru: 'Здравствуйте. Этот голос будет читать ваши документы.',
  uk: 'Вітаю. Цей голос читатиме ваші документи.',
  el: 'Γεια σας. Αυτή η φωνή θα διαβάζει τα έγγραφά σας.',
  ar: 'مرحبا. هذا هو الصوت الذي سيقرأ مستنداتك.',
  he: 'שלום. זה הקול שיקריא את המסמכים שלך.',
  hi: 'नमस्ते। आपके दस्तावेज़ इसी आवाज़ में पढ़े जाएँगे।',
  ja: 'こんにちは。この声で文書を読み上げます。',
  ko: '안녕하세요. 이 목소리로 문서를 읽어 드립니다.',
  zh: '你好。你的文档将用这个声音朗读。',
};

/** What a voice says when it is tried out. Every voice can count in its own language. */
export function sampleText(language: string): string {
  return SAMPLES[baseLanguage(language)] ?? '1, 2, 3, 4, 5, 6, 7, 8, 9, 10.';
}
