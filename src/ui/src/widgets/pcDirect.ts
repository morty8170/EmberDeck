// The PC controls' direct controls on a phone or tablet (lane L9p, "Das Ding selbst ist der Knopf"): what each card needs
// for its normal controls (widgets/direct/controlStyle.ts compares the measured card with it) and the check before a
// direct control acts. The direct parts themselves load only on a device (PcControlDirect.tsx); the PC's panel always
// shows the normal controls and never reaches this check.
//
// Sizes: the whole card box (title line and padding included) in CSS px at --font-scale 1, estimated from the tiles'
// container rules (tiles.css: a tile shows its name from 104 px on) – not yet measured on the phone fit bench.
import { useContext } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { useLinkState } from "../remote/useLink";
import { hostRole } from "../transport";
import { RefusalTextContext } from "../widgetContext";
import type { CardSize } from "./direct/controlStyle";

/** One switch as its own card ("Nicht stören", "OLED-Schutz"): icon, name and state readable. */
export const pcTileNormalSize: CardSize = { width: 130, height: 100 };
/** The power plan card's list of plans (SystemWidgets.tsx shows a list from 260 px on). */
export const powerPlanNormalSize: CardSize = { width: 260, height: 140 };
/** The PC actions' group of six tiles, each with its name. */
export const powerGroupNormalSize: CardSize = { width: 320, height: 180 };
/** The PC controls with `count` tiles, each with its name (about 110 × 84 px per tile, title line and padding). */
export function controlsNormalSize(count: number): CardSize {
  const cols = count <= 2 ? Math.max(1, count) : count <= 4 ? 2 : count <= 6 ? 3 : 4;
  const rows = Math.ceil(Math.max(1, count) / cols);
  return { width: cols * 110 + 16, height: rows * 84 + 46 };
}

/** The right a direct control of the PC controls needs on a device. */
export type PcRight = "pcControl" | "pcActions" | "control";

/** Before a direct control acts: true on a phone or tablet with the right (and on the panel); without it the device
 * says where to switch it on (RefusalTextContext, R43) and nothing is sent; the device centre's preview never sends. */
export function useDirectGuard(): (method: string, right: PcRight) => boolean {
  const link = useLinkState();
  const { toast } = useDeckActions();
  const refusal = useContext(RefusalTextContext);
  return (method, right) => {
    const role = hostRole();
    if (role === "panel") return true;
    if (role === "preview") return false;
    // As remote/grants.ts deviceGrants (not imported: the panel's start never loads it): a right of its own needs
    // "Bedienen" or more.
    const control = link?.tier === "control" || link?.tier === "launch";
    const allowed = right === "control" ? link?.tier !== "view" : control && link?.[right] === true;
    if (!allowed) toast(refusal?.(method) ?? t("Für dieses Gerät nicht freigegeben."));
    return allowed;
  };
}
