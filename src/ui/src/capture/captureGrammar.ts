// The keys of the capture card as the profile keeps them (WidgetConfig.captureKeys), one text for each key:
//
//   screen:main            the main screen
//   screen:<16 hex>        a screen chosen on this PC; which one it is stands only on this PC, never in the profile
//   area                   an area or a window, chosen at the PC
//   clip:15|30|60|120|300  the last seconds
//
// A key only a newer version knows costs nothing but itself: it is kept in the file and not shown. Pure, so the profile's
// check and the card can both use it (captureGrammar.test.ts).
const known = /^(?:screen:(?:main|[0-9a-f]{16})|area|clip:(?:15|30|60|120|300))$/;

/** A card has one to six keys. */
export const captureKeyLimit = 6;
const longest = 40;

/** The keys of a card nobody has set up yet. */
export const defaultCaptureKeys: readonly string[] = ["screen:main", "clip:30"];

/** Whether this version knows the key. */
export const isCaptureKey = (key: string) => known.test(key);

/** Whether the profile may keep them: missing, or one to six different texts of at most 40 letters, known or not. */
export const validCaptureKeys = (keys: unknown) => keys === undefined || (Array.isArray(keys) && keys.length >= 1 && keys.length <= captureKeyLimit
  && keys.every((key) => typeof key === "string" && key.length <= longest) && new Set(keys).size === keys.length);

/** The keys of a card this version knows, as they were chosen; the usual ones where none was chosen or it knows none of them.
 * CaptureNeeds.Keys in the host reads them the same way (captureContract.test.ts). */
export function shownCaptureKeys(keys: readonly string[] | undefined): readonly string[] {
  const shown = keys?.filter(isCaptureKey) ?? [];
  return shown.length ? shown : defaultCaptureKeys;
}

/** The seconds a clip key saves; null: another key. */
export const clipSeconds = (key: string): number | null => isCaptureKey(key) && key.startsWith("clip:") ? Number(key.slice("clip:".length)) : null;
/** The lengths a clip can have. */
export const clipLengths = [15, 30, 60, 120, 300] as const;

/** What this version can take: whole screens and the last seconds. The area may stand in a profile already; a card leaves it out until
 * EmberDeck can take it, like a key it does not know, and it stays in the profile. */
export const takesCaptureKey = (key: string) => isCaptureKey(key) && key !== "area";
/** The keys that stand on a card. */
export function cardCaptureKeys(keys: readonly string[] | undefined): readonly string[] {
  const shown = shownCaptureKeys(keys).filter(takesCaptureKey);
  return shown.length ? shown : defaultCaptureKeys;
}
