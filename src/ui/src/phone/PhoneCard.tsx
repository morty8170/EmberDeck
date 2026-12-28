// 0.36 base: the notices lane and the files lane build this card
// "Vom Handy" on the PC: the phone's notifications (PhoneNotices.tsx) and the files that came from it (PhoneFiles.tsx) on one
// card. A part shows only while it has something; one alone has the whole card. Loaded with the first such card
// (widgets.tsx) and never on a phone or tablet. It asks the host for nothing yet.
import { Smartphone } from "lucide-react";
import { t } from "../i18n";
import "../locales/en-phone";
import { Nothing } from "../widgets/Nothing";
import { PhoneFiles, usePhoneFiles } from "./PhoneFiles";
import { PhoneNotices, usePhoneNotices } from "./PhoneNotices";
import { phoneFace } from "./phoneFace";
import "./phoneCard.css";

export function PhoneCard() {
  const face = phoneFace(usePhoneNotices(), usePhoneFiles());
  if (face === "unset") return <Nothing icon={Smartphone} title={t("Noch kein Handy eingerichtet")} />;
  if (face === "empty") return <Nothing icon={Smartphone} title={t("Noch nichts vom Handy")} />;
  return <div className="phone-card">{face.map((part) => part === "notices" ? <PhoneNotices key={part} /> : <PhoneFiles key={part} />)}</div>;
}
