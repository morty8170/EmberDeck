// The phone page's start, as stable codes and one signal on <html data-boot="…">. A phone that stays dark or empty says
// which step failed: the codes appear on the notices (public/assets/boot.js, loadFailure.ts, ConnectionState.tsx) and are
// meant for the diagnosis and the help on the PC. Never rename a code: people read it out, the help looks it up.
//
// The signal is how boot.js (a classic script that runs before the entry, also on browsers too old for modules) knows
// whether the entry got going: unset (the entry never ran: its file is missing, hangs, or the engine is too old),
// "module" (the entry runs and waits for the interface's file), "mounted" (the interface is there), "failed" (the entry
// shows its own notice), "idle" (a frame at the panel's origin that shows nothing), "old" (set by boot.js: the browser
// lacks what the interface needs). Kept small: this module is part of the entry chunk.

/** Codes of the start, as shown on the notices. */
export const BOOT_CODES = {
  /** An error before the interface was there (the entry or one of its files failed). Shown by boot.js. */
  bootError: "E-BOOT-ERROR",
  /** The entry never ran within BOOT_TIMEOUT_MS (its file missing or hanging). Shown by boot.js. */
  bootTimeout: "E-BOOT-TIMEOUT",
  /** The browser lacks what the interface needs (modules, Object.hasOwn, structuredClone, Array#at, lookbehind in regular
   * expressions) or could not read one of its scripts (SyntaxError). Shown by boot.js. */
  browserOld: "E-BROWSER-OLD",
  /** The entry ran, but the interface's file did not arrive within LOAD_TIMEOUT_MS (still waited for). remoteMain.tsx. */
  loadTimeout: "E-LOAD-TIMEOUT",
  /** The interface's file failed to load, also after the reload it was allowed. loadFailure.ts. */
  loadFailed: "E-LOAD-FAILED",
  /** The link to the PC is open, but its first data (init) did not come within INIT_TIMEOUT_MS. ConnectionState.tsx. */
  initTimeout: "E-INIT-TIMEOUT",
} as const;
export type BootCode = (typeof BOOT_CODES)[keyof typeof BOOT_CODES];

/** The entry tells boot.js with this (cancelable) event on the window that the browser could not read the interface's file:
 * boot.js prevents it and shows E-BROWSER-OLD, so its texts are in one place only (the same name is in boot.js). */
export const TOO_OLD_EVENT = "emberdeck-too-old";

/** boot.js: without the entry's signal after this long, the page shows E-BOOT-TIMEOUT (the same value is in boot.js). */
export const BOOT_TIMEOUT_MS = 15_000;
/** remoteMain.tsx: the interface's file still not there after this long, from the entry's start. */
export const LOAD_TIMEOUT_MS = 15_000;
/** ConnectionState.tsx: the PC opened the session, but no init answer after this long (counted from the session's
 * `ready`; generous, since a PC that just started may take a while for its first answer). */
export const INIT_TIMEOUT_MS = 15_000;

/** "diag": set by boot.js for the address with #diag (its diagnosis view): the entry starts nothing. */
export type BootState = "module" | "mounted" | "failed" | "idle" | "old" | "diag";

/** Sets the start signal on <html>. */
export function markBoot(state: BootState, doc: Document = document) {
  doc.documentElement.setAttribute("data-boot", state);
}
/** The start signal (null: unset). */
export const bootState = (doc: Document = document): string | null => doc.documentElement.getAttribute("data-boot");

/** The language of the start notices before any text of the interface is loaded, as DeckContext chooses it: the one last
 * used on this device, else the browser's ("de…" is German). */
export function bootGerman(storage: Pick<Storage, "getItem"> | undefined, browserLanguage: string): boolean {
  let saved: string | null = null;
  try { saved = storage?.getItem("emberdeck-language") ?? null; } catch { saved = null; }
  if (saved === "de" || saved === "en") return saved === "de";
  return browserLanguage.toLowerCase().startsWith("de");
}
