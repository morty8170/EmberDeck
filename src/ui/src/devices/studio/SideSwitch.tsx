// Upright or turned: two buttons of one size at a fixed place, each with a small picture of the page as it lies on that
// side, its name and who arranges it. The arrow beside them says what that means and changes it. Turning the device changes
// words and colours here, never a size or a place (showcase/bars.showcase.ts measures that in the real window).
import "../../locales/en-studio";
import "../../locales/en-studio-bars";
import { useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronUp } from "lucide-react";
import { t } from "../../i18n";
import { useRadioGroup } from "../../radioGroup";
import { sides, type Form, type Side } from "../layout/types";
import { PageBlocks } from "./parts";
import { useStudioRoomContext } from "./store";
import { Popover } from "./ui";

export const sideName = (side: Side) => side === "portrait" ? t("Hochformat") : t("Querformat");

const itselfText = (side: Side) => side === "landscape"
  ? t("Richtet sich nach dem Hochformat. Verschiebst du hier eine Karte, ordnest du das Querformat ab dann selbst an.")
  : t("Richtet sich nach dem Querformat. Verschiebst du hier eine Karte, ordnest du das Hochformat ab dann selbst an.");
const byHandText = (side: Side) => side === "landscape"
  ? t("Du ordnest das Querformat selbst an. Eingeschaltet ordnen sich die Karten nach dem Hochformat neu.")
  : t("Du ordnest das Hochformat selbst an. Eingeschaltet ordnen sich die Karten nach dem Querformat neu.");

/** Short side of the small device to its long one: calmer than the real screens, but a phone stays a phone. */
const ratio: Record<Form, number> = { phone: .52, tablet: .74 };

/** What a side's button shows. Both states keep their room in every language, so its width never depends on the true one. */
const Face = ({ side, by, children }: { side: Side; by?: "you" | "itself"; children?: ReactNode }) => <>
  <span className="st-side-picture" data-side={side}>{children}</span>
  <span className="st-side-words"><strong>{sideName(side)}</strong><small><span hidden={by !== "you"}>{t("Von dir")}</span><span hidden={by !== "itself"}>{t("Von selbst")}</span></small></span></>;

export function SideSwitch() {
  const { studio, sideBy, setFollows } = useStudioRoomContext();
  const { set, page: index, side, turn, device } = studio, page = set.pages[index];
  const group = useRadioGroup(sides, side), root = useRef<HTMLDivElement>(null), about = useId();
  const [open, setOpen] = useState(false);
  const itself = sideBy(side) === "itself", long = 40, short = Math.round(long * ratio[device.form]);
  return <div ref={root} className="st-sides" data-tour="device-side" style={{ "--ratio": ratio[device.form] } as CSSProperties}>
    <div className="st-side-switch st-glide" role="radiogroup" aria-label={t("Lage des Geräts")} style={{ "--n": sides.length, "--at": sides.indexOf(side) } as CSSProperties} onKeyDown={group.onKeyDown}>
      {sides.map((s, i) => <button key={s} type="button" role="radio" className="st-field" aria-checked={s === side} tabIndex={group.tabIndex(i)} onClick={() => { if (s !== side) turn(s); }}>
        <Face side={s} by={sideBy(s)}><PageBlocks page={page} side={s} width={s === "portrait" ? short : long} height={s === "portrait" ? long : short} /></Face>
      </button>)}
    </div>
    <button type="button" className="st-side-more" aria-label={t("Wer ordnet die Karten an?")} title={t("Wer ordnet die Karten an?")} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
      <ChevronUp size={18} aria-hidden="true" /></button>
    <Popover open={open} anchor={root} label={t("Wer ordnet die Karten an?")} placement="top" className="st-menu st-menu-side" onClose={() => setOpen(false)}>
      <h3>{sideName(side)}</h3>
      <button type="button" role="switch" className="st-itself" aria-checked={itself} aria-describedby={about} data-autofocus onClick={() => setFollows(side, !itself)}>
        <span>{t("Ordnet sich von selbst")}</span><i aria-hidden="true" /></button>
      <p id={about}>{itself ? itselfText(side) : byHandText(side)}</p>
    </Popover>
  </div>;
}

/** Its words once more, to see how much room they need (BottomBar.tsx). */
export const SideSwitchCopy = () => <div className="st-sides">
  <div className="st-side-switch st-glide">{sides.map((side) => <span key={side} className="st-field"><Face side={side} /></span>)}</div>
  <span className="st-side-more" />
</div>;
