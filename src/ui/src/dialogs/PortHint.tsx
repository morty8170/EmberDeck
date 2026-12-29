// The port is taken and EmberDeck may not change it by itself: a device knows it, somebody typed it, or only one of the three ways
// cannot have it. Said where it matters – for the home network at the top of the settings (RemoteSettings.tsx), for the cable and the
// way on the road in their own parts (RemoteUsb.tsx, RemoteAccessSettings.tsx) – with one button for a free port and what that costs:
// all ways use one port, so a free one for the cable stops a Wi-Fi that works.
import "../locales/en-remote-pc";
import { useState } from "react";
import { Network } from "lucide-react";
import type { RemoteStatus } from "../commands";
import { useDeckActions } from "../DeckContext";
import { notListeningReason, portTaken, type PortWay } from "../devices/statusLine";
import { t } from "../i18n";

/** `said`: the line above names who has the port already. */
export function PortHint({ status, take, way = "home", said = false }: { status: RemoteStatus; take: (status: RemoteStatus | undefined) => unknown; way?: PortWay; said?: boolean }) {
  const { run, toast } = useDeckActions(), [busy, setBusy] = useState(false), reason = portTaken(status, way);
  // The home network cannot have it either: the hint at the top is for all of them.
  if (!reason || (way !== "home" && portTaken(status))) return null;
  const { port, devices } = status, wifi = way !== "home" && status.listening;
  const free = async () => {
    setBusy(true);
    const next = await run("remote.port.free");
    setBusy(false);
    if (!take(next) || !next) return;
    if (next.port !== port) toast([t("EmberDeck benutzt jetzt Port {port}.", { port: next.port }), next.devices.length > 0 && t("Kopple deine Geräte neu.")].filter(Boolean).join(" "));
    else if (!portTaken(next, way)) toast(t("Port {port} ist wieder frei.", { port }));
  };
  const says = wifi ? [t("Wird der Port frei, geht es von selbst weiter."), t("Ein anderer Port gilt auch fürs WLAN: Dort geht es erst weiter, wenn du die Firewall neu freigibst."), devices.length > 0 && t("Alle Geräte musst du dann neu koppeln.")]
    : [!said && notListeningReason({ ...status, reason }), t("Wird er frei, geht es von selbst weiter."), devices.length ? t("Nimmst du einen anderen, musst du deine Geräte neu koppeln.") : t("Du kannst auch einen anderen nehmen.")];
  return <div className="info-box remote-hint" role="note">
    <strong>{!wifi ? t("Port {port} ist nicht frei", { port }) : way === "usb" ? t("Nur das Kabel ist betroffen") : t("Nur der Weg unterwegs ist betroffen")}</strong>
    <p>{says.filter(Boolean).join(" ")}</p>
    <button className="secondary-button" disabled={busy} onClick={() => void free()}><Network size={16} aria-hidden="true" />{t("Freien Port nehmen")}</button>
  </div>;
}
