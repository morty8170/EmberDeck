// What becomes of a card's keys when somebody chooses a screen in its settings, or another one for a key whose screen is gone.
// Pure. The keys a card cannot show yet (area, last seconds, those of a newer version) stay in the profile untouched.
import { captureKeyLimit, defaultCaptureKeys, takesCaptureKey } from "./captureGrammar";
import type { CaptureScreen } from "./captureTypes";

/** Whether a stored key means this screen now. */
const means = (key: string, screen: CaptureScreen) => key === "screen:main" ? screen.main : !!screen.key && key === `screen:${screen.key}`;
const stored = (keys: readonly string[] | undefined) => keys?.length ? keys : defaultCaptureKeys;

export const isChosen = (keys: readonly string[] | undefined, screen: CaptureScreen) => {
  const shown = stored(keys).filter(takesCaptureKey);
  // A card without a key it can show takes the main screen.
  return shown.length ? shown.some((key) => means(key, screen)) : screen.main;
};
/** Keys of screens that are not there: another tap takes them off the card. */
export const lostKeys = (keys: readonly string[] | undefined, screens: readonly CaptureScreen[]) => stored(keys).filter((key) => takesCaptureKey(key) && !screens.some((screen) => means(key, screen)));

/** Adds a key, or says that the card is full. A key it cannot show makes room before one it can. */
export function withKey(keys: readonly string[] | undefined, key: string): string[] | "full" {
  const all = [...stored(keys)];
  if (!all.some(takesCaptureKey) && key !== "screen:main") all.unshift("screen:main");
  if (all.includes(key)) return all;
  if (all.length < captureKeyLimit) return [...all, key];
  const hidden = all.map(takesCaptureKey).lastIndexOf(false);
  if (hidden < 0) return "full";
  all.splice(hidden, 1);
  return [...all, key];
}
/** Takes every key off the card that means this screen (or exactly this key), or says that it is the last one. */
export function withoutKey(keys: readonly string[] | undefined, gone: CaptureScreen | string): string[] | "last" {
  const all = stored(keys).filter((key) => typeof gone === "string" ? key !== gone : !means(key, gone));
  return all.some(takesCaptureKey) ? all : "last";
}
/** Another screen for a key, in the same place. One that has a key already keeps that one. */
export function withOther(keys: readonly string[] | undefined, old: string, key: string): string[] {
  const all = stored(keys);
  return all.includes(key) ? all.filter((one) => one !== old) : all.map((one) => (one === old ? key : one));
}
