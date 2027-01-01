// The sheet "Mediensteuerung" behind "⋯" and the title of a phone's or tablet's media card: the player of the view "Medien" over its soft
// cover, also while nothing plays. The card's parent holds it (widgets/Media.tsx), so it stays when the music starts or ends.
import type { RefObject } from "react";
import { Music2 } from "lucide-react";
import { t } from "../i18n";
import "../locales/en-media";
import { WidgetSheet } from "../widgets/sheet/WidgetSheet";
import { CoverRoom } from "./MediaRoom";
import { Stage } from "./Stage";

export function MediaSheet({ hidden, back, onClose }: { /** The music apps taken off the card. */ hidden?: readonly string[]; back: RefObject<HTMLElement | null>; onClose: () => void }) {
  return <WidgetSheet title={t("Mediensteuerung")} icon={<Music2 size={18} />} returnFocus={back} onClose={onClose}><div className="mp-sheet"><CoverRoom /><Stage hidden={hidden} /></div></WidgetSheet>;
}
