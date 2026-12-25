/**
 * Which language a document is written in, for choosing a voice to read it
 * aloud. By script where a script settles it, otherwise by counting each
 * language's commonest small words. Pure, and cheap: it looks at the start of
 * the document only.
 */

const SAMPLE = 6000;

const SCRIPTS: [language: string, pattern: RegExp][] = [
  // Kana before ideographs: Japanese uses both, Chinese only the latter.
  ['ja', /[\u3041-\u3096\u30a1-\u30fa]/g],
  ['ko', /[\uac00-\ud7a3]/g],
  ['zh', /[\u4e00-\u9fff]/g],
  ['ru', /[\u0400-\u04ff]/g],
  ['ar', /[\u0600-\u06ff]/g],
  ['he', /[\u0590-\u05ff]/g],
  ['hi', /[\u0900-\u097f]/g],
  ['bn', /[\u0980-\u09ff]/g],
  ['pa', /[\u0a00-\u0a7f]/g],
  ['gu', /[\u0a80-\u0aff]/g],
  ['ta', /[\u0b80-\u0bff]/g],
  ['te', /[\u0c00-\u0c7f]/g],
  ['kn', /[\u0c80-\u0cff]/g],
  ['ml', /[\u0d00-\u0d7f]/g],
  ['th', /[\u0e00-\u0e7f]/g],
  ['el', /[\u0370-\u03ff]/g],
];

/** Small words that are common in one language and rare or absent in the others. */
const SMALL_WORDS: Record<string, string> = {
  en: 'the and of to is that it for with as are this was be by on not or from at which you have an',
  es: 'el los las una que por para con del se es como más pero su al lo este esta son está también cuando',
  fr: 'le les des est une dans pour que qui sur avec pas ce sont il au du cette par plus vous nous mais être',
  de: 'der die das und ist nicht ein eine den von zu mit auf für im dem des sich auch wird sind oder wenn wie',
  it: 'il che di è per una sono con del della non si come più nel gli dei alla questo anche ma ha le',
  pt: 'o que não uma os com para em do da dos das é por mais como mas ao são você seu sua também foi',
  nl: 'het een van en is dat op te niet zijn voor met die deze wordt als ook aan er maar bij naar kan',
  sv: 'och att det som en är av för med på den inte till ett om har de kan från när eller vi så',
  da: 'og at det er en til af som på med for den ikke der et kan har fra eller når være skal også',
  pl: 'i w na z nie się do to jest że jak o od co przez dla są tym ale lub które być może po',
  tr: 've bir bu için ile da de olarak daha çok olan gibi ne var kadar sonra ise her veya değil',
  id: 'yang dan di dengan untuk ini itu dari dalam adalah pada tidak akan ke atau juga dapat oleh bisa',
  vi: 'và của là không có được cho một các trong với những khi này để người đã như từ',
};

const WORDS = Object.entries(SMALL_WORDS).map(([language, list]) => [language, new Set(list.split(' '))] as const);

/** Prose only: code, addresses and markup would drown it in English. */
function prose(markdown: string): string {
  return markdown
    .slice(0, SAMPLE * 3)
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '')
    .replace(/^\s*(`{3,}|~{3,})[\s\S]*?^\s*\1/gm, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/\]\([^)]*\)/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/<[^>\n]+>/g, ' ')
    .slice(0, SAMPLE);
}

/** The document's language as a two-letter code, or null when it isn't clear. */
export function detectLanguage(markdown: string): string | null {
  const text = prose(markdown);
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  // Ideographs say more per character than letters do.
  const kana = text.match(SCRIPTS[0]![1])?.length ?? 0;
  if (letters < 20 && !(kana + (text.match(/[\u4e00-\u9fff]/g)?.length ?? 0) >= 6)) return null;

  for (const [language, pattern] of SCRIPTS) {
    if (language === 'ja') continue;
    const n = text.match(pattern)?.length ?? 0;
    if (language === 'zh') {
      // A little kana among the ideographs makes it Japanese.
      if ((n + kana) / letters > 0.25) return kana / (n + kana) > 0.08 ? 'ja' : 'zh';
      continue;
    }
    if (n / letters > 0.3) {
      if (language === 'ru' && /[іїєґ]/i.test(text)) return 'uk';
      if (language === 'ar' && /[پچژگ]/.test(text)) return 'fa';
      return language;
    }
  }

  const tokens = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (tokens.length < 12) return null;
  let best = { language: '', score: 0 };
  let second = 0;
  for (const [language, words] of WORDS) {
    const score = tokens.reduce((n, token) => (words.has(token) ? n + 1 : n), 0);
    if (score > best.score) {
      second = best.score;
      best = { language, score };
    } else if (score > second) second = score;
  }
  return best.score / tokens.length >= 0.08 && best.score > second * 1.2 ? best.language : null;
}

/** A language as written in frontmatter ("de", "pt_BR") as a tag a browser accepts, or null. */
export function languageTag(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const tag = value.trim().replace(/_/g, '-');
  return /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(tag) ? tag : null;
}

/** "pt-BR" → "pt". */
export function baseLanguage(tag: string): string {
  return tag.split(/[-_]/)[0]!.toLowerCase();
}

export interface VoiceChoice {
  identifier: string;
  language: string;
  quality?: string;
}

/**
 * The phone's voice for `language`, preferring the exact region, then a
 * better-sounding one. Null when the phone's own language already is that
 * language (its usual voice is the reader's choice, so it stays) or when the
 * phone has no voice for it.
 */
export function chooseVoice<T extends VoiceChoice>(language: string, phoneLanguage: string, voices: T[]): T | null {
  const wanted = language.toLowerCase();
  const base = baseLanguage(language);
  if (baseLanguage(phoneLanguage) === base) return null;
  const rank = (v: T) => (v.language.replace(/_/g, '-').toLowerCase() === wanted ? 2 : 0) + (v.quality === 'Enhanced' ? 1 : 0);
  return voices
    .filter((v) => baseLanguage(v.language) === base)
    .reduce<T | null>((best, v) => (!best || rank(v) > rank(best) ? v : best), null);
}
