// The state of "Handy & Tablet" in words, one source for the settings area (dialogs/RemoteSettings.tsx) and the notes of
// its window (CenterHints.tsx): why the server does not listen, and the status line built from it.
import "../locales/en-remote-pc";
import type { RemoteStatus } from "../commands";
import { t } from "../i18n";

/** A pairing window can open: the server listens in the home network, over the USB cable (its 127.0.0.1 listener) or
 * over the remote access's private VPN. */
export const canPair = (s: RemoteStatus) => s.listening || s.usb?.listening === true || s.vpn?.listening === true;

/** Off because somebody wants it so: EmberDeck shows on the second screen only, or the access is switched off. */
export const switchedOff = (s: RemoteStatus) => s.usage === "panel" || !s.enabled;

/** Windows scopes each LAN rule to this executable and port. A dev copy cannot reuse the installed app’s rule. `android`:
 * an Android device may be meant, for which the cable works without the rule (an iPhone or iPad has no cable way). */
export function firewallHint(s: RemoteStatus, android = false): string {
  const rule = t("Windows fragt nach Administratorrechten. Die Freigabe gilt nur im privaten Heimnetz.");
  const scope = android ? `${rule} ${t("Android per USB-Kabel funktioniert auch ohne sie.")}` : rule;
  return s.isolated ? `${t("Diese Testkopie braucht eine eigene Freigabe für ihre Programmdatei und Port {port}.", { port: s.port })} ${scope}` : scope;
}

const portReason = (reason: string | null | undefined) => reason === "portInUse" || reason === "portReserved" ? reason : null;

/** The home network, the cable and the way on the road. They use one port, but each at an address of its own, so one of them can lose
 * it alone. */
export type PortWay = "home" | "usb" | "vpn";
/** Why this way, which is switched on, cannot have the port; null: it can. */
export function portTaken(s: RemoteStatus, way: PortWay = "home"): string | null {
  if (switchedOff(s)) return null;
  const its = way === "home" ? s : s[way];
  return its?.enabled ? portReason(its.reason) : null;
}

/** Who has the port, if Windows says so. It refuses a port somebody holds in two ways, so a holder counts before the reason. */
function portHeld(s: RemoteStatus): string | null {
  if (!s.portHolder) return null;
  if (s.portHolder.emberDeck) return t("Port {port} benutzt gerade ein anderes EmberDeck auf diesem PC.", { port: s.port });
  return s.portHolder.name ? t("Port {port} benutzt gerade „{name}“.", { port: s.port, name: s.portHolder.name }) : t("Port {port} benutzt schon ein anderes Programm.", { port: s.port });
}

/** Why the server does not listen although it is switched on (RemoteStatus.reason), as one clause; null when none is known. */
export function notListeningReason(s: RemoteStatus): string | null {
  switch (s.reason) {
    // "publicProfile" also stands for a profile Windows does not name: that one is never called "Öffentlich".
    case "publicProfile": return s.category === "domain" ? t("Das Netzwerk ist ein Firmennetz (Domäne).")
      : s.category === "public" ? t("Das Netzwerk ist in Windows „Öffentlich“.") : t("Windows nennt für das Netzwerk kein Profil.");
    case "addressChanged": return t("Die Adresse des PCs hat sich geändert.");
    case "noFirewallRule": return t("Die Firewall-Freigabe fehlt.");
    case "portInUse": return portHeld(s) ?? t("Port {port} benutzt schon ein anderes Programm.", { port: s.port });
    case "portReserved": return portHeld(s) ?? t("Windows hat Port {port} reserviert.", { port: s.port });
    case "noAddress": return t("Kein WLAN oder LAN gefunden.");
    case "notAvailable": return t("Der lokale Server ist nicht verfügbar.");
    default: return null;
  }
}

/** The status line: ready, or switched on but not reachable and why (RemoteStatus.reason). The switch in the settings
 * shows the wish; this line says what is true. */
export function remoteStatusLine(s: RemoteStatus): { tone: "ok" | "off" | "warn"; text: string } {
  if (s.usage === "panel") return { tone: "off", text: t("Aus. EmberDeck zeigt nur auf dem zweiten Bildschirm.") };
  if (s.listening) return { tone: "ok", text: t("Bereit. Geräte im selben WLAN können sich verbinden.") };
  if (!s.enabled || s.reason === "off") return { tone: "off", text: t("Aus.") };
  if (s.reason === null) return { tone: "off", text: t("Startet …") };
  const reason = notListeningReason(s);
  return { tone: "warn", text: reason ? t("Eingeschaltet, aber noch nicht erreichbar: {reason}", { reason }) : t("Eingeschaltet, aber noch nicht erreichbar.") };
}
