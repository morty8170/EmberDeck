// "FPS freischalten" (installation just for one user): first says what Windows will be asked, what the group allows
// and that it stays, then asks the host ("fps.permit", FpsPermission.cs) and says how it went. The host reads the
// membership back itself; an error it reports arrives as a toast through run().
import { useState, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { useDeckActions } from "./DeckContext";
import { ConfirmActions, Dialog } from "./dialogs";
import { t } from "./i18n";
import "./locales/en-pc-windows";

/** The host's answer: in the group, the Windows confirmation declined, or no answer within a minute. */
export type FpsPermitResult = "member" | "declined" | "pending";

/** What the interface says after the host's answer; null when the host reported an error (already shown) or nothing. */
export function fpsPermitMessage(result: unknown): string | null {
  if (result === "member") return t("Freigegeben. Nach dem nächsten Ab- und Anmelden misst EmberDeck die FPS.");
  if (result === "declined") return t("Nicht freigegeben: Die Windows-Bestätigung wurde abgelehnt.");
  if (result === "pending") return t("Windows hat noch nicht geantwortet. Ob die Freigabe geklappt hat, zeigt EmberDeck nach dem nächsten Anmelden.");
  return null;
}

/** `ask` opens the explanation (for the "FPS freischalten" buttons); `dialog` is rendered by the caller.
 *  `backdropClassName` puts it on another layer: "setup-backdrop" when opened from the setup (setup.css). */
export function useFpsPermit(backdropClassName?: string): { ask: () => void; dialog: ReactNode } {
  const { run, toast } = useDeckActions();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const request = async () => {
    setBusy(true);
    try {
      const message = fpsPermitMessage(await run("fps.permit"));
      if (message) toast(message);
    } finally { setBusy(false); setOpen(false); }
  };
  const dialog = open && <Dialog title={t("FPS freischalten")} subtitle={t("Windows-Gruppe „Leistungsprotokollbenutzer“")} icon={<ShieldCheck size={22} />}
    backdropClassName={backdropClassName} onClose={() => { if (!busy) setOpen(false); }}>
    <p>{t("EmberDeck fügt dein Windows-Konto der Gruppe „Leistungsprotokollbenutzer“ hinzu. Windows fragt dafür nach Administratorrechten.")}</p>
    <p>{t("Mitglieder dieser Gruppe dürfen Leistungsdaten und Ereignisprotokolle von Windows aufzeichnen. EmberDeck liest daraus nur, wie oft Spiele ein Bild ausgeben.")}</p>
    <p>{t("Die Mitgliedschaft gilt ab der nächsten Windows-Anmeldung und bleibt bestehen, auch wenn du EmberDeck deinstallierst. Entfernen: in PowerShell als Administrator „Remove-LocalGroupMember -SID S-1-5-32-559 -Member <dein Konto>“ oder in der Computerverwaltung.")}</p>
    <p className="muted">{t("Ohne diese Gruppe: EmberDeck „Für alle Benutzer“ installieren, dann misst der EmberDeck-Dienst die FPS.")}</p>
    {busy ? <p className="muted" role="status">{t("Windows fragt nach der Freigabe …")}</p>
      : <ConfirmActions label={t("Windows fragen")} onCancel={() => setOpen(false)} onConfirm={() => void request()} />}
  </Dialog>;
  return { ask: () => setOpen(true), dialog };
}
