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
import { ruler, useRoom } from "../widgets/direct/room";
import { Nothing } from "../widgets/Nothing";
import { filesState, noticesState, phoneFace, wayOf, type PhonePart } from "./phoneFace";
import { PhoneFiles, shownFiles } from "./PhoneFiles";
import { PhoneNotices } from "./PhoneNotices";
import { cardPlan, emptyPlan } from "./phonePlan";
import type { PhoneFiles as Files, PhoneNotices as Notices, PhoneWay } from "./phoneState";
import { awayText } from "./phoneWords";
import "./phoneCard.css";

export function PhoneCard({ id, config }: { id: string; config: WidgetConfig }) {
  const { phone, files } = useSnapshotOf("phone", "files"), notices = config.phoneShows !== "files", received = config.phoneShows !== "notices";
  useDemand("files", received);
  const face = phoneFace(notices ? noticesState(phone) : null, received ? filesState(files) : null);
  if (face === "loading") return <Nothing icon={Smartphone} title={t("Wird gelesen …")} />;
  if (face === "empty") {
    // One part may come. That the other one stays away is said here and, once something is there, in the card's settings.
    const hint = (notices && awayText("notices", phone?.way)) || (received && awayText("files", files?.way)) || undefined;
    return <Empty title={t("Noch nichts vom Handy")} hint={hint} set={!!hint}
      detail={received && files?.way === "ready" ? t("Fotos und Dateien schickst du am Handy mit „An den PC senden“.") : t("Neue Mitteilungen erscheinen hier von selbst.")} />;
  }
  if (face === "unset") return <Unset way={wayOf(notices && phone?.way, received && files?.way)} />;
  return <Parts card={id} parts={face} phone={phone} files={files} />;
}

/** Nothing can come yet: one sentence that says why, and the way there. */
function Unset({ way }: { way: PhoneWay }) {
  const [title, detail] = way === "off" ? [t("„Handy & Tablet“ ist ausgeschaltet"), t("Schalte es ein, dann kommen Fotos und Mitteilungen hierher.")]
    : way === "denied" ? [t("Dein Handy darf noch nichts schicken"), t("Erlaube es beim Gerät unter „Rechte“.")]
    : way === "app" ? [t("Noch keine Mitteilungen"), t("Mitteilungen gibt es nur mit der EmberDeck-App für Android.")]
    : [t("Noch kein Handy eingerichtet"), t("Kopple dein Handy, dann kommen Fotos und Mitteilungen hierher.")];
  return <Empty title={title} detail={detail} set first />;
}

/** Nothing to show: what is so, what to do about it, and with `set` the way there (`first`: nothing can come before that). What has no
 * room stands in the tooltip and is read out (phonePlan.ts emptyPlan). */
function Empty({ title, detail, hint, set, first }: { title: string; detail: string; hint?: string; set?: boolean; first?: boolean }) {
  const box = useRef<HTMLDivElement>(null), measured = useRoom(box), button = set ? t("Handy & Tablet") : undefined;
  const plan = emptyPlan(measured.width && measured.height ? measured : { width: 420, height: 160 }, { title, detail, hint, button }, measured.scale, ruler(measured.font, 14));
  return <div ref={box} className="phone-none" title={[`${title}.`, detail, hint].filter(Boolean).join(" ")} data-beside={plan.beside || undefined} data-alone={!plan.title || undefined}
    style={{ "--pe-name": `${plan.name}px`, "--pe-text": `${plan.text}px`, "--pe-letters": `${plan.letters}px`, "--pe-icon": `${plan.icon}px` } as CSSProperties}>
    <div className="phone-none-says">
      {plan.icon > 0 && <Smartphone strokeWidth={1.4} aria-hidden="true" />}
      <strong data-unseen={!plan.title || undefined}>{title}</strong>
      <p data-unseen={!plan.detail || undefined}>{detail}</p>
      {hint && <p data-unseen={!plan.hint || undefined}>{hint}</p>}
    </div>
    {button && <button type="button" className={first ? "primary-button" : "secondary-button"} onClick={openDeviceCenter}>{plan.sign && <Smartphone aria-hidden="true" strokeWidth={2} />}<span>{button}</span></button>}
  </div>;
}

function Parts({ card, parts, phone, files }: { card: string; parts: PhonePart[]; phone?: Notices; files?: Files }) {
  const box = useRef<HTMLDivElement>(null), measured = useRoom(box);
  // Not laid out yet: the usual card, so the first picture is never empty.
  const room = measured.width && measured.height ? measured : { width: 420, height: 130 }, em = ruler(measured.font, 14);
  const shown = files && parts.includes("files") ? shownFiles(files) : null;
  const plan = cardPlan(room, { notices: phone && parts.includes("notices") ? (phone.locked ? phone.apps : phone.items)?.length ?? 0 : 0, files: shown ? 1 : 0, photos: shown?.photos.length ?? 0, others: shown?.others.length ?? 0 }, measured.scale);
  return <div ref={box} className="phone-card" data-way={plan.rows && plan.files ? plan.way : undefined} style={{ "--phone-part": `${plan.part}px` } as CSSProperties}>
    {phone && plan.rows && <PhoneNotices phone={phone} plan={plan.rows} />}
    {files && plan.files && <PhoneFiles card={card} files={files} plan={plan.files} roomy={(plan.rows ? plan.part : room.height) >= 100 && (plan.way === "side" && plan.rows ? plan.part : room.width) >= 220} fits={(text) => em(text) * plan.files!.line <= (plan.way === "side" && plan.rows ? plan.part : room.width) - plan.files!.line * 1.15 - 21} />}
  </div>;
}
