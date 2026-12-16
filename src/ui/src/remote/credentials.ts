// What a paired phone or tablet keeps for one PC: its device id and key. In a browser per page origin in localStorage (the
// storage can be missing or throw – private window, blocked site data – and the device then simply counts as unpaired).
// In the Android app one key in the app's own storage (appBridge.ts), the same over the cable (127.0.0.1) and over
// Wi-Fi, so the phone is one device for the PC and not two (decision E6) – and only there: code that got into the page
// while another app held the cable's port could read a copy in the page's storage without the bridge (L1 round 4,
// integration B7). A key the app does not take right now is kept in memory by the caller and saved again
// (remoteLink.ts); the page reads the app's key once per load (each read proves the cable, appBridge.ts).
import { appBridge } from "./appBridge";

export interface Credentials { device: string; key: string }

const prefix = "emberdeck.remote.";

function originKey(origin?: string): string {
  let o = origin;
  if (o === undefined) { try { o = globalThis.location?.origin; } catch { o = undefined; } }
  return prefix + (o ?? "");
}

/** A key is 32 bytes as base64url without padding (43 characters); anything else cannot sign and counts as unpaired. */
function checked(text: string): Credentials | null {
  try {
    const v = JSON.parse(text) as Partial<Credentials> | null;
    return v && typeof v.device === "string" && v.device && typeof v.key === "string" && /^[A-Za-z0-9_-]{43}$/.test(v.key) ? { device: v.device, key: v.key } : null;
  } catch { return null; }
}

const encode = (c: Credentials) => JSON.stringify({ device: c.device, key: c.key });

function loadStored(origin?: string): Credentials | null {
  try {
    const raw = globalThis.localStorage?.getItem(originKey(origin));
    return raw ? checked(raw) : null;
  } catch { return null; }
}
function removeStored(origin?: string): void {
  try { globalThis.localStorage?.removeItem(originKey(origin)); } catch { /* storage unavailable: nothing to remove */ }
}

/** What the app's `loadKey()` answers while it holds a key for this page but cannot hand it over right now (its cable
 * proof is under way or failed; the app loads the page afresh once the cable proves again, or takes the Wi-Fi way). The
 * page then waits instead of offering a new pairing, which would leave a second device on the PC (review RA M-4). An
 * older page reads it as "no key", an older app never sends it. */
export const keyPendingAnswer = "pending";

/** The key and whether the app holds one it cannot hand over yet (`pending`, only in the app). */
export interface LoadedCredentials { credentials: Credentials | null; pending: boolean }

export function loadCredentialsState(origin?: string): LoadedCredentials {
  const bridge = appBridge();
  if (!bridge) return { credentials: loadStored(origin), pending: false };
  // In the app a copy in the page's storage is never used (nothing of the app wrote one): it is removed.
  removeStored(origin);
  const answer = bridge.loadKey();
  return { credentials: checked(answer), pending: answer === keyPendingAnswer };
}

export function loadCredentials(origin?: string): Credentials | null {
  return loadCredentialsState(origin).credentials;
}

/** False when nothing took the key (the device then stays unpaired after a reload; in the app the caller tries again). */
export function saveCredentials(credentials: Credentials, origin?: string): boolean {
  const bridge = appBridge();
  if (bridge) { removeStored(origin); return bridge.saveKey(encode(credentials)); }
  try {
    globalThis.localStorage.setItem(originKey(origin), encode(credentials));
    return true;
  } catch { return false; }
}

export function clearCredentials(origin?: string): void {
  appBridge()?.clearKey();
  removeStored(origin);
}
