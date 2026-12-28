// What a phone needs to pair: the secret of the QR code (base64url, 16 bytes, in the address fragment #pair=…) or the
// short code shown on the PC (Crockford base32 of 10 bytes, groups of four), and the address of the PC's socket.
import { fromB64u } from "./protocol";

/** Crockford base32: 0-9 and A-Z without I, L, O and U. */
const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_CHARS = 16;
const CODE_BYTES = 10;

/** The 10 bytes of a typed short code, or null. Lower case, spaces and dashes are forgiven, I and L read as 1, O as 0. */
export function decodeManualCode(text: string): Uint8Array | null {
  const chars = text.toUpperCase().replace(/[\s-]/g, "").replace(/[IL]/g, "1").replace(/O/g, "0");
  if (chars.length !== CODE_CHARS) return null;
  const out = new Uint8Array(CODE_BYTES);
  let bits = 0, value = 0, index = 0;
  for (const char of chars) {
    const digit = alphabet.indexOf(char);
    if (digit < 0) return null;
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) { bits -= 8; out[index++] = (value >> bits) & 0xff; }
  }
  return out;
}

/** What is typed, in upper case and groups of four (at most the 16 characters of a code). */
export function formatManualCode(text: string): string {
  const chars = text.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, CODE_CHARS);
  return chars.replace(/(.{4})(?=.)/g, "$1-");
}

/** Where the cursor stands in the formatted code after `before` of its characters (dashes do not count). */
export const codeCaret = (formatted: string, before: number): number =>
  Math.min(before > 0 ? before + Math.floor((before - 1) / 4) : 0, formatted.length);

/** The QR code's secret in an address fragment (#pair=<base64url of 16 bytes>), or null. */
export function pairSecretOf(hash: string): string | null {
  const secret = /^#pair=([A-Za-z0-9_-]{22})$/.exec(hash)?.[1];
  if (!secret) return null;
  try { return fromB64u(secret).length === 16 ? secret : null; } catch { return null; }
}

/**
 * The QR code's secret from the fragment `#pair=<base64url>`, or null. Any pair fragment is removed from the address at
 * once (also a broken one), so the secret stays neither in the history nor in a home-screen bookmark.
 */
export function takePairSecret(page: {
  location: { hash: string; pathname: string; search: string };
  history: { replaceState: (data: unknown, unused: string, url: string) => void };
}): string | null {
  const hash = page.location.hash;
  if (!hash.startsWith("#pair=")) return null;
  try { page.history.replaceState(null, "", page.location.pathname + page.location.search); } catch { /* history unavailable: the secret expires anyway */ }
  return pairSecretOf(hash);
}

/** The query of the address a Home Screen icon opens (manifest.webmanifest start_url). */
export const ICON_SEARCH = "?home";

/** The page came over the USB cable: the phone's own 127.0.0.1, which adb reverse brings to the PC (EmberDeck's USB
 * assistant opens it there with a one-time #pair= secret). */
export const cablePage = (location: { hostname: string }) => /^(127\.0\.0\.1|\[::1\])$/.test(location.hostname);

/** The PC's socket on the page's own host. */
export const socketUrl = (location: { protocol: string; host: string }) =>
  `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;
