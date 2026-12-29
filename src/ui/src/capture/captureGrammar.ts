// The keys of the capture card as the profile keeps them (WidgetConfig.captureKeys), one text for each key:
//
//   screen:main            the main screen
//   screen:<16 hex>        a screen chosen on this PC; which one it is stands only on this PC, never in the profile
//   area                   an area or a window, chosen at the PC
//   clip:<seconds>         the last seconds, any whole number from 5 to 300
//
// A key only a newer version knows costs nothing but itself: it is kept in the file and not shown. Pure, so the profile's
// check and the card can both use it (captureGrammar.test.ts).
const known = /^(?:screen:(?:main|[0-9a-f]{16})|area|clip:(?:[5-9]|[1-9]\d|[12]\d\d|300))$/;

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
/** The shortest and the longest clip (CaptureNeeds.cs), and the lengths that are offered beside one's own. */
export const clipShortest = 5, clipLongest = 300, clipLengths: readonly number[] = [15, 30, 60, 120, 300];
export const isClipLength = (seconds: unknown) => Number.isInteger(seconds) && isCaptureKey(`clip:${seconds as number}`);

/** Whether seconds lie in the PC's memory right now, as CaptureService.Tray says it for the icon in the notification area: also while a game
 * shares no picture. */
export const keepsSeconds = ({ state, reason }: { state: string; reason?: string }) => state === "running" || state === "held" || reason === "noPicture";

/** The key for an area or a window. */
export const AREA = "area";
