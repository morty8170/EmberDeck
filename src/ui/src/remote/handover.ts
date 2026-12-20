// The one-tap handover of the remote access ("Auch unterwegs nutzen", host: RemoteHandover.cs, THREAT_MODEL T38). A
// paired browser page keeps its key per page origin, and the PC's VPN address is another origin: instead of a new
// pairing, the page at home asks the PC for a nonce over its signed-in session, works out the token with its own key and
// opens the VPN address with #handover=<device>.<nonce>.<token>. The page there takes the fragment out of the address at
// once and redeems it on the VPN listener; the PC answers with the device's own credential for that address (never the
// key of home). The Android app needs none of this: it keeps one key and learns the VPN address from the session.
import { b64u, fromB64u, handoverToken } from "./protocol";
import { isVpnHost } from "./route";
import type { HandoverCredentials, VpnRoute } from "./socketTransport";

/** The device command that asks the PC for a nonce (the host answers it itself; never typed in commands.ts, which lists
 * the panel's commands). */
export const HANDOVER_START = "handover.start";

/** An origin the PC named for the remote access: http, a VPN host (route.ts) and a port, nothing else; null otherwise. */
export function vpnOrigin(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 300) return null;
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== "http:" || !url.port || url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) return null;
  return isVpnHost(url.hostname) ? url.origin : null;
}

/** The route as the page keeps it: both origins checked (vpnOrigin), null when neither is usable. */
export function vpnRoute(frame: { origin?: unknown; named?: unknown }): VpnRoute | null {
  const origin = vpnOrigin(frame.origin);
  const named = vpnOrigin(frame.named);
  return origin || named ? { origin, named } : null;
}

/** Where a browser goes: the MagicDNS name when the person set one (it stays the same), else the tailnet address. */
export const handoverTarget = (route: VpnRoute | null): string | null => route?.named ?? route?.origin ?? null;

/** What the Android app keeps as its address for on the road (its Connection.validVpn: an IPv4 tailnet address or a
 * ts.net name, http://host:port/); "" when the route has none of these (the app then drops its own). */
export function appVpnUrl(route: VpnRoute | null): string {
  for (const origin of [route?.origin, route?.named]) {
    if (!origin) continue;
    const host = new URL(origin).hostname;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.endsWith(".ts.net")) return origin + "/";
  }
  return "";
}

/** The address to open on the VPN: the target with the device, the PC's nonce and the token of this page's key (null when
 * any part is not usable). */
export function handoverUrl(target: string, device: string, nonce: string, key: string): string | null {
  if (!vpnOrigin(target) || !/^[A-Za-z0-9_-]{8,64}$/.test(device) || !/^[A-Za-z0-9_-]{22}$/.test(nonce) || !/^[A-Za-z0-9_-]{43}$/.test(key)) return null;
  let token: string;
  try { token = b64u(handoverToken(fromB64u(key), nonce)); } catch { return null; }
  return `${target}/#handover=${device}.${nonce}.${token}`;
}

/** The handover from the fragment #handover=…, or null. Any handover fragment is removed from the address at once (also a
 * broken one), so the token stays neither in the history nor in a home-screen bookmark; it is single use and expires in
 * a minute anyway. Only on a VPN address: anywhere else the PC refuses it. */
export function takeHandover(page: {
  location: { hash: string; pathname: string; search: string; hostname: string };
  history: { replaceState: (data: unknown, unused: string, url: string) => void };
}): HandoverCredentials | null {
  const hash = page.location.hash;
  if (!hash.startsWith("#handover=")) return null;
  try { page.history.replaceState(null, "", page.location.pathname + page.location.search); } catch { /* history unavailable: the token expires anyway */ }
  const m = /^#handover=([A-Za-z0-9_-]{8,64})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(hash);
  if (!m || !isVpnHost(page.location.hostname)) return null;
  return { handover: { device: m[1], nonce: m[2], token: m[3] } };
}

/** Whether this page may offer "Auch unterwegs nutzen": a browser page (not the app, which switches by itself) that is
 * not on the VPN address yet, while the PC names a route. */
export const offersHandover = (route: VpnRoute | null | undefined, inApp: boolean, onVpn: boolean) => !!route && !inApp && !onVpn;
