/**
 * Reading aloud: the page's paragraphs are spoken one after another, and a
 * paragraph longer than the speech engine accepts in one go (4,000
 * characters on Android) is split at sentence ends. Pure.
 */

export const SPEECH_CHUNK = 3000;

export const SPEECH_RATES = [0.8, 1, 1.25, 1.5, 1.75] as const;

/** Splits text into pieces of at most `max` characters, at sentence ends where it can. */
export function speechChunks(text: string, max = SPEECH_CHUNK): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= max) return [clean];

  const sentences = clean.match(/[^.!?…。！？]+(?:[.!?…。！？]+["'’”」』)\]]*|$)\s*/g) ?? [clean];
  const chunks: string[] = [];
  let current = '';
  const flush = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };
  for (const sentence of sentences) {
    if (sentence.length > max) {
      flush();
      // One enormous "sentence" (a list written as one line): split at spaces.
      let rest = sentence;
      while (rest.length > max) {
        const cut = rest.lastIndexOf(' ', max);
        const at = cut > max * 0.5 ? cut : max;
        chunks.push(rest.slice(0, at).trim());
        rest = rest.slice(at);
      }
      current = rest;
      continue;
    }
    if (current.length + sentence.length > max) flush();
    current += sentence;
  }
  flush();
  return chunks;
}

export function nextRate(rate: number): number {
  const i = SPEECH_RATES.findIndex((r) => Math.abs(r - rate) < 0.01);
  return SPEECH_RATES[(i + 1) % SPEECH_RATES.length]!;
}

export function rateLabel(rate: number): string {
  return `${Number.isInteger(rate) ? rate.toFixed(0) : String(rate)}×`;
}
