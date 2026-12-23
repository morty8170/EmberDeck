// A PC action among the PC controls' tiles on a phone or tablet without the grant "PC-Aktionen" (R42, lane L8a of the
// Android app plan): shown calm and unavailable, a touch only says where on the PC the grant is switched on – never a
// question that would end in a refusal. Loaded only there (Controls.tsx).
import { useContext } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import type { PowerAction } from "../power";
import { powerActions, powerText } from "../PowerWidget";
import { RefusalTextContext } from "../widgetContext";
import { DeckTile } from "./Controls";

export function RefusedPowerTile({ action }: { action: PowerAction }) {
  const { toast } = useDeckActions();
  const refusal = useContext(RefusalTextContext);
  const hint = refusal?.("power.action") ?? t("Für dieses Gerät nicht freigegeben.");
  const a = powerActions[action];
  return <DeckTile icon={a.icon} title={a.title} short={powerText(action).names.slice(1)} state={t("Nicht freigegeben")} shortState={[t("Kein Recht"), ""]} className={`power-${action}`} refused onClick={() => toast(hint)} />;
}
