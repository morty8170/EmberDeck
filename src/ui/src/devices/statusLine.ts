// The state of "Handy & Tablet" in one line: ready, or why not (RemoteStatus.reason). One wording for the settings area
// (dialogs/RemoteSettings.tsx) and the device center (CenterHints.tsx).
import type { RemoteStatus } from "../commands";
import { t } from "../i18n";

export function remoteStatusLine(s: RemoteStatus): { tone: "ok" | "off" | "warn"; text: string } {
  if (s.usage === "panel") return { tone: "off", text: t("Aus. EmberDeck zeigt nur auf dem zweiten Bildschirm.") };
  if (s.listening) return { tone: "ok", text: t("Bereit. Geräte im selben WLAN können sich verbinden.") };
  if (!s.enabled || s.reason === "off") return { tone: "off", text: t("Aus.") };
  switch (s.reason) {
    case "publicProfile": return { tone: "warn", text: s.category === "domain" ? t("Aus. Das Netzwerk ist ein Firmennetz (Domäne).") : t("Aus. Das Netzwerk ist in Windows „Öffentlich“.") };
    case "addressChanged": return { tone: "warn", text: t("Aus. Die Adresse des PCs hat sich geändert.") };
    case "noFirewallRule": return { tone: "warn", text: t("Aus. Die Firewall-Freigabe fehlt.") };
    case "portInUse": return { tone: "warn", text: t("Aus. Port {port} benutzt schon ein anderes Programm.", { port: s.port }) };
    case "portReserved": return { tone: "warn", text: t("Aus. Windows hat Port {port} reserviert.", { port: s.port }) };
    case "noAddress": return { tone: "warn", text: t("Aus. Kein WLAN oder LAN gefunden.") };
    case "notAvailable": return { tone: "warn", text: t("Aus. Der lokale Server ist nicht verfügbar.") };
    case null: return { tone: "off", text: t("Startet …") };
    default: return { tone: "off", text: t("Aus.") };
  }
}
