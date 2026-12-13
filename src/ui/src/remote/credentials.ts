// What a paired phone or tablet keeps for one PC: its device id and key, per page origin, in localStorage. The storage
// can be missing or throw (private window, blocked site data); then the device simply counts as unpaired.
export interface Credentials { device: string; key: string }

const prefix = "emberdeck.remote.";

function originKey(origin?: string): string {
  let o = origin;
  if (o === undefined) { try { o = globalThis.location?.origin; } catch { o = undefined; } }
  return prefix + (o ?? "");
}

export function loadCredentials(origin?: string): Credentials | null {
  try {
    const raw = globalThis.localStorage?.getItem(originKey(origin));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<Credentials> | null;
    // The key is 32 bytes as base64url without padding (43 characters); anything else cannot sign and counts as unpaired.
    return v && typeof v.device === "string" && v.device && typeof v.key === "string" && /^[A-Za-z0-9_-]{43}$/.test(v.key) ? { device: v.device, key: v.key } : null;
  } catch { return null; }
}

/** False when the storage refused (the device then stays unpaired after a reload). */
export function saveCredentials(credentials: Credentials, origin?: string): boolean {
  try {
    globalThis.localStorage.setItem(originKey(origin), JSON.stringify({ device: credentials.device, key: credentials.key }));
    return true;
  } catch { return false; }
}

export function clearCredentials(origin?: string): void {
  try { globalThis.localStorage?.removeItem(originKey(origin)); } catch { /* storage unavailable: nothing to clear */ }
}
