// A pairing that has to outlive one reload of this page. Safari can leave every new WebSocket hanging after the page was in
// the background (as it is while the camera takes the picture of the QR code) until the page loads anew, and a page from the
// browser's own store may have to make way for the PC's present one. The secret then waits in the session storage of this
// tab: for seconds, for one look, and never in the address. It is the same place the device's own key lies beside (local
// storage of this origin), and it is worth nothing any more once the PC has used it up or closed the pairing.
import { fromB64u } from "./protocol";

export interface HeldPair {
  /** The QR code's secret or the short code's bytes (base64url). */
  secret: string;
  /** What the person calls this device. */
  name: string;
  /** Pair at once when the page is back (false: the page only keeps what the QR code brought). */
  go: boolean;
  /** The page has loaded anew for this pairing already: not a second time. */
  again: boolean;
}

const key = "emberdeck.remote.pairing";
/** How long it waits at most: a reload takes a moment, not half a minute. */
export const HELD_MS = 30_000;
/** Longest name the pairing screen lets through. */
export const NAME_MAX = 40;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const ownStore = (): Store | undefined => { try { return globalThis.sessionStorage; } catch { return undefined; } };

/** False when it could not be kept: a reload would lose it. */
export function holdPair(pair: HeldPair, now: number, store: Store | undefined = ownStore()): boolean {
  try {
    if (!store) return false;
    store.setItem(key, JSON.stringify({ ...pair, at: now }));
    return true;
  } catch { return false; }
}

const usable = (secret: unknown): secret is string => {
  try { return typeof secret === "string" && /^[A-Za-z0-9_-]{14,22}$/.test(secret) && [10, 16].includes(fromB64u(secret).length); } catch { return false; }
};

/** What waits here, removed in the same moment; null for nothing, too late, or anything that is no pairing. */
export function takeHeldPair(now: number, store: Store | undefined = ownStore()): HeldPair | null {
  try {
    const text = store?.getItem(key);
    if (text == null) return null;
    store!.removeItem(key);
    const kept = JSON.parse(text) as Partial<HeldPair & { at: number }> | null;
    if (!kept || typeof kept.at !== "number" || now < kept.at || now - kept.at > HELD_MS || !usable(kept.secret)) return null;
    if (typeof kept.name !== "string" || !kept.name.trim() || kept.name.length > NAME_MAX) return null;
    return { secret: kept.secret, name: kept.name, go: kept.go === true, again: kept.again === true };
  } catch { return null; }
}
