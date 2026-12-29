// Where photos and files from phones go, and why nothing can go there. There is one folder for the whole EmberDeck; it belongs to the
// host, never to the profile, so a change counts at once. Shown in the settings of the card "Vom Handy" (PhoneSettings.tsx) and in
// Einstellungen → Handy & Tablet (dialogs/RemoteSettings.tsx), which is there without the card too: the phone names that place when the
// folder takes nothing (remote/send/words.ts).
import { useEffect, useState } from "react";
import { FolderOpen, FolderPen, RotateCcw } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import "../locales/en-phone";
import type { PhoneFolder } from "./phoneState";
import { folderSentence } from "./phoneWords";
import "./phoneSheet.css";

export function useReceivedFolder() {
  const { run } = useDeckActions(), [folder, setFolder] = useState<PhoneFolder | null>(null), [busy, setBusy] = useState(false);
  const ask = async (action: "choose" | "standard" | "open") => {
    setBusy(true);
    const next = await run("phone.folder", { action });
    if (next) setFolder(next);
    setBusy(false);
  };
  useEffect(() => { void run("phone.folder", {}).then((next) => next && setFolder(next)); }, [run]);
  return { folder, busy, ask };
}

/** `titled`: the part around it carries the name already. */
export function ReceivedFolder({ place: { folder, busy, ask }, titled = false }: { place: ReturnType<typeof useReceivedFolder>; titled?: boolean }) {
  // Why the one just picked does not work comes before what is wrong with the one in use.
  const says = folder ? folderSentence(folder.refused ?? folder.state) : "";
  return <div className="field phone-folder">
    {!titled && <span className="field-label">{t("Ordner für Empfangenes")}</span>}
    <p className="phone-folder-path" dir="ltr">{folder ? <bdi>{folder.path}</bdi> : "…"}</p>
    <div className="phone-folder-buttons" role="group" aria-label={t("Ordner für Empfangenes")}>
      <button type="button" className="secondary-button" disabled={busy} onClick={() => void ask("choose")}><FolderPen size={18} aria-hidden="true" />{t("Ändern")}</button>
      <button type="button" className="secondary-button" disabled={busy || !folder} onClick={() => void ask("open")}><FolderOpen size={18} aria-hidden="true" />{t("Öffnen")}</button>
      <button type="button" className="secondary-button" disabled={busy || !folder || folder.standard} onClick={() => void ask("standard")}><RotateCcw size={18} aria-hidden="true" />{t("Standard")}</button>
    </div>
    <p className={says ? "phone-folder-says" : "muted"} role={says ? "alert" : undefined}>{says || t("Alles vom Handy kommt in diesen Ordner. EmberDeck öffnet nichts davon.")}</p>
  </div>;
}
