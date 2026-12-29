// The settings of "Vom Handy" (FeatureSettings.tsx): which of its two parts this card shows, the folder received files go to, and the
// way to "Handy & Tablet" as long as no phone may send what the card is to show.
import { Smartphone } from "lucide-react";
import { useSnapshotOf } from "../DeckContext";
import { openDeviceCenter } from "../devices/openDeviceCenter";
import { ChoiceChips } from "../dialogs/controls";
import { useDemand } from "../featureHooks";
import { t } from "../i18n";
import "../locales/en-phone";
import type { Widget } from "../types";
import { wayOf } from "./phoneFace";
import "./phoneSheet.css";
import { ReceivedFolder, useReceivedFolder } from "./ReceivedFolder";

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
    <ChoiceChips label={t("Zeigen")} value={shows} columns={3} options={[["both", t("Beides")], ["notices", t("Mitteilungen")], ["files", t("Fotos & Dateien")]] as const}
      onChange={(next) => setDraft({ ...draft, phoneShows: next === "both" ? undefined : next })} />
    {says.length > 0 && <div className="phone-way"><div>{says.map((text) => <p key={text} className="muted">{text}</p>)}</div><button type="button" className="secondary-button" onClick={openDeviceCenter}><Smartphone size={18} aria-hidden="true" />{t("Handy & Tablet")}</button></div>}
    {shows !== "notices" && <Folder />}
  </>;
}

const Folder = () => <ReceivedFolder place={useReceivedFolder()} />;
