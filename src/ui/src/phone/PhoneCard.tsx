// "Vom Handy" on the PC: the phone's notifications (PhoneNotices.tsx) and the files that came from it (PhoneFiles.tsx) on one card.
// A part shows only while it has something; one alone has the whole card, two stand as phonePlan.ts divides the room. Loaded with
// the first such card (widgets.tsx) and never on a phone or tablet. The host reads the files only while a card shows them.
import { useRef, type CSSProperties } from "react";
import { Smartphone } from "lucide-react";
import { useSnapshotOf } from "../DeckContext";
import { openDeviceCenter } from "../devices/openDeviceCenter";
import { useDemand } from "../featureHooks";
import { t } from "../i18n";
import "../locales/en-phone";
import type { WidgetConfig } from "../types";
import { useRoom } from "../widgets/direct/room";
import { Nothing } from "../widgets/Nothing";
import { filesState, noticesState, phoneFace, wayOf, type PhonePart } from "./phoneFace";
import { PhoneFiles, shownFiles } from "./PhoneFiles";
import { PhoneNotices } from "./PhoneNotices";
import { cardPlan } from "./phonePlan";
import type { PhoneFiles as Files, PhoneNotices as Notices, PhoneWay } from "./phoneState";
import "./phoneCard.css";

export function PhoneCard({ id, config }: { id: string; config: WidgetConfig }) {
  const { phone, files } = useSnapshotOf("phone", "files"), notices = config.phoneShows !== "files", received = config.phoneShows !== "notices";
  useDemand("files", received);
  const face = phoneFace(notices ? noticesState(phone) : null, received ? filesState(files) : null);
  if (face === "loading") return <Nothing icon={Smartphone} title={t("Wird gelesen …")} />;
  if (face === "empty") return <Nothing icon={Smartphone} title={t("Noch nichts vom Handy")}
    detail={received && files?.way === "ready" ? t("Fotos und Dateien schickst du am Handy mit „An den PC senden“.") : t("Neue Mitteilungen erscheinen hier von selbst.")} />;
  if (face === "unset") return <Unset way={wayOf(notices && phone?.way, received && files?.way)} />;
  return <Parts card={id} parts={face} phone={phone} files={files} />;
}

/** Nothing can come yet: one sentence that says why, and the way there. */
function Unset({ way }: { way: PhoneWay }) {
  const [title, detail] = way === "off" ? [t("„Handy & Tablet“ ist ausgeschaltet"), t("Schalte es ein, dann kommen Fotos und Mitteilungen hierher.")]
    : way === "denied" ? [t("Dein Handy darf noch nichts schicken"), t("Erlaube es beim Gerät unter „Rechte“.")]
    : [t("Noch kein Handy eingerichtet"), t("Kopple dein Handy, dann kommen Fotos und Mitteilungen hierher.")];
  return <Nothing icon={Smartphone} title={title} detail={detail} action={openDeviceCenter} actionLabel={t("Handy & Tablet")} actionIcon={Smartphone} />;
}

function Parts({ card, parts, phone, files }: { card: string; parts: PhonePart[]; phone?: Notices; files?: Files }) {
  const box = useRef<HTMLDivElement>(null), measured = useRoom(box);
  // Not laid out yet: the usual card, so the first picture is never empty.
  const room = measured.width && measured.height ? measured : { width: 420, height: 130 };
  const shown = files && parts.includes("files") ? shownFiles(files) : null;
  const plan = cardPlan(room, { notices: phone && parts.includes("notices") ? (phone.locked ? phone.apps : phone.items)?.length ?? 0 : 0, files: shown ? 1 : 0, photos: shown?.photos.length ?? 0, others: shown?.others.length ?? 0 }, measured.scale);
  return <div ref={box} className="phone-card" data-way={plan.rows && plan.files ? plan.way : undefined} style={{ "--phone-part": `${plan.part}px` } as CSSProperties}>
    {phone && plan.rows && <PhoneNotices phone={phone} plan={plan.rows} />}
    {files && plan.files && <PhoneFiles card={card} files={files} plan={plan.files} />}
  </div>;
}
