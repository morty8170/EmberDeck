// Which way the phone page reached the PC, read from the page's own address (no field of the protocol): the host's Host
// check lets the VPN listener of the remote access answer only for the PC's tailnet address or its MagicDNS name, and the
// LAN listener only for its private address (RemoteSecurity.IsAllowedHost), so the page's host names its listener. Used
// only for what the page says about the connection (ConnectionState's chip), never for rights or keys.

/** A host of the remote access over a private VPN: Tailscale's IPv4 range 100.64/10, its IPv6 range fd7a:115c:a1e0::/48
 *  (in brackets, as URL.hostname writes it) or a MagicDNS name ending in ".ts.net". */
export function isVpnHost(host: string): boolean {
  const name = host.toLowerCase();
  if (name.endsWith(".ts.net") || name.startsWith("[fd7a:115c:a1e0:")) return true;
  const v4 = /^100\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(name);
  return !!v4 && Number(v4[1]) >= 64 && Number(v4[1]) <= 127;
}

/** This page was opened over the VPN listener (its own address is a VPN host). */
export function onVpnRoute(): boolean {
  try { return isVpnHost(globalThis.location?.hostname ?? ""); } catch { return false; }
}
