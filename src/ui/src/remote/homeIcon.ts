// Prepared, and off (device.ts FRAGMENT_REACHES_HOME_SCREEN): the icon on the Home Screen of an iPhone or iPad carries the
// pairing, so its app pairs by itself the first time it opens. Nothing calls this while the switch is off.
//
// The page in Safari puts a manifest of its own in the place of the PC's, before anything else runs: the same words, but with
// the QR code's secret in the fragment of start_url. That fragment never goes over the network, and the secret stands neither
// in Safari's address bar nor in its history. (From the PC's manifest, a query or a cookie it would cross the Wi-Fi in clear.)
// The app opens with that address at every cold start, so a secret that was tried is remembered as used: after the device was
// removed on the PC the app must not offer the dead code once more.
import { defaultDeviceName, type DeviceInfo } from "./device";
import type { HeldPair } from "./heldPair";
import { ICON_SEARCH } from "./pairing";
import { b64u, fromB64u, hmacParts } from "./protocol";

/** The PC's manifest (public/manifest.webmanifest; homeIcon.test.ts compares them) for a page that is no file of the PC's:
 * every address whole. */
export function carryingManifest(origin: string, secret: string): string {
  const icon = (name: string, size: number, purpose: string) => ({ src: `${origin}/icons/${name}.png`, sizes: `${size}x${size}`, type: "image/png", purpose });
  const manifest = {
    name: "EmberDeck", short_name: "EmberDeck", id: `${origin}/`, start_url: `${origin}/${ICON_SEARCH}#pair=${secret}`, scope: `${origin}/`, display: "standalone",
    background_color: "#101114", theme_color: "#101114",
    icons: [icon("icon-192", 192, "any"), icon("icon-512", 512, "any"), icon("icon-maskable-512", 512, "maskable"), icon("apple-touch-icon-180", 180, "any")],
  };
  return `data:application/manifest+json,${encodeURIComponent(JSON.stringify(manifest))}`;
}

const usedKey = "emberdeck.remote.usedPair";
/** A mark of the secret, never the secret itself. */
const markOf = (secret: string) => b64u(hmacParts(fromB64u(secret), "used")).slice(0, 22);
type Store = Pick<Storage, "getItem" | "setItem">;
const ownStore = (): Store | undefined => { try { return globalThis.localStorage; } catch { return undefined; } };

interface Pairing { pairSecret: string | null; held: HeldPair | null }
/** What the start makes of a secret in the address, on such a device: in the browser it goes into the icon, in the app it pairs
 * by itself, once. Without a storage to remember it by, the app offers it like a scanned code instead. */
export function iconSecret(found: Pairing, device: DeviceInfo, page: Pick<Document, "querySelector"> = document, origin = location.origin, store: Store | undefined = ownStore()): Pairing {
  const { pairSecret } = found;
  if (!pairSecret || (device.platform !== "iphone" && device.platform !== "ipad")) return found;
  if (!device.standalone) {
    page.querySelector('link[rel="manifest"]')?.setAttribute("href", carryingManifest(origin, pairSecret));
    return found;
  }
  try {
    if (!store) return found;
    if (store.getItem(usedKey) === markOf(pairSecret)) return { ...found, pairSecret: null };
    store.setItem(usedKey, markOf(pairSecret));
  } catch { return found; }
  return { pairSecret: null, held: { secret: pairSecret, name: defaultDeviceName(device)!, go: true, again: false } };
}
