// The settings of "Vom Handy" (FeatureSettings.tsx): which of its two parts this card shows, the folder received files go to, and the
// way to "Handy & Tablet" as long as no phone may send what the card is to show. The folder is one for the whole EmberDeck and
// belongs to the host, never to the profile, so a change counts at once.
import { useEffect, useState } from "react";
import { FolderOpen, FolderPen, RotateCcw, Smartphone } from "lucide-react";
import { useDeckActions, useSnapshotOf } from "../DeckContext";
import { openDeviceCenter } from "../devices/openDeviceCenter";
import { ChoiceChips } from "../dialogs/controls";
import { useDemand } from "../featureHooks";
import { t } from "../i18n";
import "../locales/en-phone";
import type { Widget } from "../types";
import { wayOf } from "./phoneFace";
import type { PhoneFolder } from "./phoneState";
import { folderSentence } from "./phoneWords";
import "./phoneSheet.css";

type Config = Widget["config"];

export function PhoneSettings({ draft, setDraft }: { draft: Config; setDraft: (config: Config) => void }) {
  const shows = draft.phoneShows ?? "both", { phone, files } = useSnapshotOf("phone", "files");
  // The host says whether a phone may send files only while somebody looks.
  useDemand("files", shows !== "notices");
  const notices = shows !== "files" && phone?.way, received = shows !== "notices" && files?.way, way = wayOf(notices, received);
  // Each part that stays away has its own sentence.
  const says = way === "none" ? [t("Noch kein Handy eingerichtet")] : way === "off" ? [t("„Handy & Tablet“ ist ausgeschaltet")] : [
    notices === "denied" && t("Mitteilungen erlaubst du beim Gerät unter „Rechte“ mit „Mitteilungen dieses Handys zeigen“."),
    notices === "app" && t("Mitteilungen gibt es nur mit der EmberDeck-App für Android."),
    received === "denied" && t("Dateien erlaubst du beim Gerät unter „Rechte“ mit „Dateien an den PC senden“."),
  ].filter((text) => text !== false);
  return <>
    <ChoiceChips label={t("Zeigen")} value={shows} columns={3} options={[["both", t("Beides")], ["notices", t("Mitteilungen")], ["files", t("Fotos und Dateien")]] as const}
      onChange={(next) => setDraft({ ...draft, phoneShows: next === "both" ? undefined : next })} />
    {says.length > 0 && <div className="phone-way"><div>{says.map((text) => <p key={text} className="muted">{text}</p>)}</div><button type="button" className="secondary-button" onClick={openDeviceCenter}><Smartphone size={18} aria-hidden="true" />{t("Handy & Tablet")}</button></div>}
    {shows !== "notices" && <Folder />}
  </>;
}

function Folder() {
  const { run } = useDeckActions(), [folder, setFolder] = useState<PhoneFolder | null>(null), [busy, setBusy] = useState(false);
  const ask = async (action?: "choose" | "standard" | "open") => {
    setBusy(true);
    const next = await run("phone.folder", action ? { action } : {});
    if (next) setFolder(next);
    setBusy(false);
  };
  useEffect(() => { void run("phone.folder", {}).then((next) => next && setFolder(next)); }, [run]);
  // Why the one just picked does not work comes before what is wrong with the one in use.
  const says = folder ? folderSentence(folder.refused ?? folder.state) : "";
  return <div className="field phone-folder">
    <span className="field-label">{t("Ordner für Empfangenes")}</span>
    <p className="phone-folder-path" dir="ltr">{folder ? <bdi>{folder.path}</bdi> : "…"}</p>
    <div className="phone-folder-buttons" role="group" aria-label={t("Ordner für Empfangenes")}>
      <button type="button" className="secondary-button" disabled={busy} onClick={() => void ask("choose")}><FolderPen size={18} aria-hidden="true" />{t("Ändern")}</button>
      <button type="button" className="secondary-button" disabled={busy || !folder} onClick={() => void ask("open")}><FolderOpen size={18} aria-hidden="true" />{t("Öffnen")}</button>
      <button type="button" className="secondary-button" disabled={busy || !folder || folder.standard} onClick={() => void ask("standard")}><RotateCcw size={18} aria-hidden="true" />{t("Standard")}</button>
    </div>
    <p className={says ? "phone-folder-says" : "muted"} role={says ? "alert" : undefined}>{says || t("Alles vom Handy kommt in diesen Ordner. EmberDeck öffnet nichts davon.")}</p>
  </div>;
}
