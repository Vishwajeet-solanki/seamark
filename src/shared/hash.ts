import { strToU8 } from 'fflate';

/**
 * A fast, non-cryptographic fingerprint of file contents (cyrb53): enough to
 * tell whether a document changed since Seamark last saw it, without keeping
 * a copy of it. Pure.
 */

export function hashBytes(bytes: Uint8Array): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!;
    h1 = Math.imul(h1 ^ b, 2654435761);
    h2 = Math.imul(h2 ^ b, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const value = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return `${value.toString(36)}:${bytes.length.toString(36)}`;
}

/** The fingerprint of text as it would be saved (UTF-8), so text and file bytes compare alike. */
export function hashText(text: string): string {
  return hashBytes(strToU8(text));
}
