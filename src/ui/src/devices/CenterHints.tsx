// Why the paired devices cannot reach the PC right now, as quiet notes in "Handy & Tablet" (studio/Notes.tsx): the server is
// off or stopped (the settings' status line with its reason and the way there), and the lasting hint after the PC's address
// changed (ruling R21, `addressChangedAt`): paired devices look for the old address until they are paired again or scan the
// new code; the host clears it with the next pairing. "Es klappt nicht?" (dialogs/RemoteTroubleshoot.tsx) beside a stopped
// server, and in a note of its own while the server runs but a phone recently failed to start or was refused.
import "../design/firewall.css";
import "../locales/en-remote-pc";
import { useEffect, useState, type ReactNode } from "react";
import type { RemoteStatus } from "../commands";
import { TroubleshootButton } from "../dialogs/TroubleshootButton";
import { troubleSigns } from "../dialogs/troubleshootRules";
import { t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import { openPairing } from "./openDeviceCenter";
import { remoteStatusLine } from "./statusLine";

/** The server starts with EmberDeck and is there a moment later: only a start that takes long is worth a note. */
const slowStart = 4000;

/** One note: its state as a dot, what is the matter, and what can be done about it. */
function Hint({ tone, role, missingRule, text, children }: { tone: "ok" | "off" | "warn"; role: "status" | "note"; missingRule?: boolean; text: string; children: ReactNode }) {
  return <div className="st-note st-sign" data-tone={tone} data-firewall-missing={missingRule || undefined} role={role}>
    <p className="st-sign-text"><i className="st-sign-dot" aria-hidden="true" />{text}</p>
    <span>{children}</span>
  </div>;
}

export function CenterHints({ status }: { status: RemoteStatus }) {
  const changed = !!status.addressChangedAt;
  const signs = status.listening && troubleSigns(status);
  const starting = !status.listening && status.enabled && status.usage !== "panel" && status.reason === null;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!starting) return;
    const timer = window.setTimeout(() => setSlow(true), slowStart);
    return () => { window.clearTimeout(timer); setSlow(false); };
  }, [starting]);
  const line = remoteStatusLine(status);
  // Switched off or EmberDeck on the second screen only: the devices wait, nothing of them is lost.
  const paused = (status.usage === "panel" || !status.enabled) && status.devices.length > 0;
  // Only the Wi-Fi does not reach the PC: a device on the USB cable goes on working (its own listener runs).
  const cable = !paused && status.usb.listening;
  const text = paused ? `${line.text} ${t("Gekoppelte Geräte sind pausiert und bleiben gekoppelt.")}`
    : cable ? `${line.text} ${t("Per USB-Kabel verbundene Geräte funktionieren weiter.")}` : line.text;
  return <>
    {!status.listening && (!starting || slow) && <Hint tone={line.tone} role="status" missingRule={status.reason === "noFirewallRule"} text={text}>
      <button type="button" className="text-button" onClick={() => openSettingsTab("remote")}>{t("Einstellungen öffnen")}</button>
      {!paused && status.usage !== "panel" && status.enabled && <TroubleshootButton className="text-button" />}
    </Hint>}
    {signs && <Hint tone="warn" role="note" text={t("Ein Gerät kam zuletzt nicht durch. EmberDeck kann prüfen, woran es liegt.")}>
      <TroubleshootButton className="text-button" />
    </Hint>}
    {changed && <Hint tone="warn" role="note" text={t("Die Adresse des PCs hat sich geändert. Auf iPhone und iPad das EmberDeck-Symbol löschen und neu koppeln. Ein Android-Handy einmal per USB anstecken, dann kennt die App die neue Adresse.")}>
      <button type="button" className="text-button" onClick={openPairing}>{t("Gerät koppeln")}</button>
    </Hint>}
  </>;
}
