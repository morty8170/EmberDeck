// The host's size limits, known to the interface so it can say what is wrong before anything is sent: a message over
// the host's limit is not read at all, and a profile over 2 MB is not saved.
import type { Profile } from "./types";

/** Longest message the host reads (WebMessageLimit.MaxLength in the host). */
export const maxMessageLength = 2_500_000;
/** Largest profile the host saves (ProfileStore.Validate: UTF-8 bytes of its JSON). */
export const maxProfileBytes = 2_000_000;

export function messageTooLarge(message: unknown): boolean {
  try { return JSON.stringify(message).length > maxMessageLength; } catch { return true; }
}

/**
 * Size of a profile as the host counts it. The host writes JSON with System.Text.Json's default encoder, which writes
 * every character outside plain ASCII and the characters + < > & ' ` " (inside strings) as \uXXXX, six bytes each.
 */
export function hostJsonBytes(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 0x5c) { // an escape written by JSON.stringify: \" becomes ", \\ \n \t … stay two bytes, \uXXXX six
      const next = text[i + 1];
      bytes += next === '"' ? 6 : next === "u" ? 6 : 2;
      i += next === "u" ? 5 : 1;
    } else bytes += c > 0x7e || c < 0x20 || c === 0x2b || c === 0x3c || c === 0x3e || c === 0x26 || c === 0x27 || c === 0x60 ? 6 : 1;
  }
  return bytes;
}

/** True when the host would refuse to save this profile. */
export function profileTooLarge(profile: Profile): boolean {
  return hostJsonBytes(JSON.stringify(profile)) > maxProfileBytes;
}
