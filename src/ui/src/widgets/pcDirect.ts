// The PC controls' direct controls on a phone or tablet (lane L9p, "Das Ding selbst ist der Knopf"): what each card needs
// for its normal controls (widgets/direct/controlStyle.ts compares the measured card with it) and the check before a
// direct control acts. The direct parts themselves load only on a device (PcControlDirect.tsx); the PC's panel always
// shows the normal controls and never reaches this check.
//
// Sizes: the whole card box (title line and padding included) in CSS px at --font-scale 1, measured on the phone fit bench
// (Test-Fit.ps1 -Target phone -NormalSizes, German and English, the larger value; widgets/direct/README.md step 1).
import { useContext } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { useLinkState } from "../remote/useLink";
import { hostRole } from "../transport";
import { RefusalTextContext } from "../widgetContext";
import type { CardSize, NormalSize } from "./direct/controlStyle";

/** One switch as its own card ("Nicht stören", "OLED-Schutz"): icon, name and state readable. */
export const pcTileNormalSize: CardSize = { width: 123, height: 63 };
/** The power plans: on a device every size has its own card (PowerPlanDevice.tsx); „Knöpfe wie am PC“ only changes what a
 * tap on the smallest ones does. */
export const powerPlanNormalSize: NormalSize = { width: 78, height: 48, asked: true };
/** The PC actions' group of six tiles, each with its name. */
export const powerGroupNormalSize: CardSize = { width: 157, height: 123 };
/** The PC controls with `count` tiles, each with its name and state (measured with 2, 4, 6 and 8 tiles: about 106 px
 * per column and 57 px per row, plus padding and the title line). */
export function controlsNormalSize(count: number): CardSize {
  const cols = count <= 2 ? Math.max(1, count) : count <= 4 ? 2 : count <= 6 ? 3 : 4;
  const rows = Math.ceil(Math.max(1, count) / cols);
  return { width: cols * 106 + 28, height: rows * 57 + 62 };
}

/** The right a direct control of the PC controls needs on a device. */
export type PcRight = "pcControl" | "pcActions" | "control";

/** The check: call it before sending; `may(right)` asks without a word (true on the panel, false in the preview),
 * `refuse(method)` says where to switch the right on (only on a phone or tablet). */
export interface DirectGuard {
  (method: string, right: PcRight): boolean;
  may: (right: PcRight) => boolean;
  refuse: (method: string) => void;
}

/** Before a direct control acts: true on a phone or tablet with the right (and on the panel); without it the device
 * says where to switch it on (RefusalTextContext, R43) and nothing is sent; the device centre's preview never sends.
 * A device whose rights are not known yet (no link state: not connected or not ready) has none of them. */
export function useDirectGuard(): DirectGuard {
  const link = useLinkState();
  const { toast } = useDeckActions();
  const refusal = useContext(RefusalTextContext);
  const may = (right: PcRight) => {
    const role = hostRole();
    if (role !== "remote") return role === "panel";
    // As remote/grants.ts deviceGrants (not imported: the panel's start never loads it): "Bedienen" or more, and a
    // right of its own on top.
    const control = link?.tier === "control" || link?.tier === "launch";
    return right === "control" ? control : control && link?.[right] === true;
  };
  const refuse = (method: string) => { if (hostRole() === "remote") toast(refusal?.(method) ?? t("Für dieses Gerät nicht freigegeben.")); };
  return Object.assign((method: string, right: PcRight) => {
    const allowed = may(right);
    if (!allowed) refuse(method);
    return allowed;
  }, { may, refuse });
}
