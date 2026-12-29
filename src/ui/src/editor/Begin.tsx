// What lies over an empty card in its editor: how it is filled, in three small pictures. A card without room for them has one sentence.
import "../locales/en-editors";
import { Pencil, Plus, Pointer, type LucideIcon } from "lucide-react";
import { t } from "../i18n";

export interface BeginProps {
  /** What stands on the shelf and then on the card, as a symbol. */
  icon: LucideIcon;
  /** The question the empty card on the dashboard asks as well. */
  ask: string;
  /** The same in one sentence. */
  say: string;
  /** The shelf is below the card. */
  upright: boolean;
  /** It is there; a tap changes it. */
  there: string;
  change: string;
}
export function Begin({ icon: Icon, ask, say, upright, there, change }: BeginProps) {
  return <div className="we-empty">
    <p>{say}</p>
    <strong>{ask}</strong>
    <ol>
      <li><i data-step="shelf"><b><Icon /><Plus /></b><Pointer /></i>{upright ? t("Unten antippen") : t("Links antippen")}</li>
      <li><i data-step="card"><b><Icon /></b></i>{there}</li>
      <li><i data-step="change"><b><Icon /></b><Pencil /></i>{change}</li>
    </ol>
  </div>;
}
