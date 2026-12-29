// What becomes of a card's keys when somebody chooses a screen or a length in its settings, or another screen for a key whose own is
// gone. Pure. The keys a card cannot show yet (area, those of a newer version) stay in the profile untouched.
import { captureKeyLimit, cardCaptureKeys, defaultCaptureKeys, takesCaptureKey } from "./captureGrammar";
import type { CaptureScreen } from "./captureTypes";

/** Whether a stored key means this screen now. */
const means = (key: string, screen: CaptureScreen) => key === "screen:main" ? screen.main : !!screen.key && key === `screen:${screen.key}`;
const stored = (keys: readonly string[] | undefined) => keys?.length ? keys : defaultCaptureKeys;

/** What is kept in the profile; a card without a key it can show has the usual ones, and the others stay beside them. */
const all = (keys: readonly string[] | undefined) => { const own = stored(keys); return own.some(takesCaptureKey) ? [...own] : [...defaultCaptureKeys, ...own]; };

export const isChosen = (keys: readonly string[] | undefined, screen: CaptureScreen) => cardCaptureKeys(keys).some((key) => means(key, screen));
/** Whether this very key stands on the card (a length of clips). */
export const hasKey = (keys: readonly string[] | undefined, key: string) => cardCaptureKeys(keys).includes(key);
/** Keys of screens that are not there: another tap takes them off the card. */
export const lostKeys = (keys: readonly string[] | undefined, screens: readonly CaptureScreen[]) => stored(keys).filter((key) => takesCaptureKey(key) && key.startsWith("screen:") && !screens.some((screen) => means(key, screen)));

/** Adds a key, or says that the card is full. A key it cannot show makes room before one it can. */
export function withKey(keys: readonly string[] | undefined, key: string): string[] | "full" {
  const next = [...new Set([...all(keys), key])];
  while (next.length > captureKeyLimit) {
    const hidden = next.map(takesCaptureKey).lastIndexOf(false);
    if (hidden < 0) return "full";
    next.splice(hidden, 1);
  }
  return next;
}
/** Takes every key off the card that means this screen (or exactly this key), or says that it is the last one. */
export function withoutKey(keys: readonly string[] | undefined, gone: CaptureScreen | string): string[] | "last" {
  const left = all(keys).filter((key) => typeof gone === "string" ? key !== gone : !means(key, gone));
  return left.some(takesCaptureKey) ? left.slice(0, captureKeyLimit) : "last";
}
/** Another screen for a key, in the same place. One that has a key already keeps that one. */
export function withOther(keys: readonly string[] | undefined, old: string, key: string): string[] {
  const own = stored(keys);
  return own.includes(key) ? own.filter((one) => one !== old) : own.map((one) => (one === old ? key : one));
}
