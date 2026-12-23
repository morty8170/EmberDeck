// What a power plan's button says on a phone or tablet (PcControlDirect.tsx, PowerPlanDevice.tsx), which plans the card shows
// where not all of them have room, and what their grid leaves for the active one's check mark and the tiles' corners.
import type { PowerPlan } from "../featureConfig";
import { t } from "../i18n";
import "../locales/en-power-plan";
import { planKind } from "../SystemWidgets";
import type { EvenGrid, TileRoom } from "./direct/evenGrid";

/** Windows' own power plans in one short word, for narrow tiles, the longest first. By name, in the language of Windows: a
 * device never gets their ids (only handles). */
const shortPlans = new Map<string, readonly string[]>([
  ["Ausbalanciert", ["Balance"]], ["Energiesparmodus", ["Sparmodus", "Sparen"]], ["Höchstleistung", ["Leistung"]], ["Ultimative Leistung", ["Ultimativ"]],
  ["Power saver", ["Saver"]], ["High performance", ["High"]], ["Ultimate Performance", ["Ultimate"]],
]);
/** What the tile of a plan may say, the longest first. */
export const planNames = (name: string) => [name, ...shortPlans.get(name) ?? []];

/** The plans in the order of the card's tiles, and how many of them it shows (`fits`): the active one always has a place.
 * With its name among them fewer may fit than before. */
export function planOrder(plans: readonly PowerPlan[], active: string | null, fits: (order: readonly PowerPlan[]) => number): { order: readonly PowerPlan[]; shown: number } {
  const own = plans.find(({ id }) => id === active), others = plans.filter((plan) => plan !== own);
  let order = plans, shown = fits(plans);
  while (own && shown > 1 && order.indexOf(own) >= shown) {
    order = [...others.slice(0, shown - 1), own, ...others.slice(shown - 1)];
    shown = Math.min(shown, fits(order));
  }
  return { order, shown };
}

type Space = Pick<TileRoom, "width" | "height" | "gap">;
/** A tile's shorter side, and what it leaves free (px): beside its symbol, and above and below symbol and words. */
function margins({ look, cols, rows, slim, apart, icon, space, text, font, small, lines, state }: EvenGrid, { width, height, gap }: Space) {
  const wide = (width - (slim ? slim + gap : 0) - (cols - 1) * gap) / cols, high = (height - (rows - 1) * apart) / rows, row = look === "row";
  const words = font * (lines > 1 ? lines * 1.25 : 1.17) + (state ? small * 1.17 + 1 : 0);
  return { edge: Math.min(wide, high), symbol: (wide - icon - (row ? space + text : 0)) / 2, foot: (high - words - (row ? 0 : icon + space)) / 2 };
}

/** The active plan's check mark in the upper corner of its tile (px), beside or above what stands there. Null where there
 * is no room for it: then it takes the symbol's place. */
export function planMark(grid: EvenGrid, room: Space): { size: number; inset: number } | null {
  const { edge, symbol, foot } = margins(grid, room), size = Math.max(12, Math.min(edge * .13, 26)), inset = Math.max(4, Math.min(edge * .07, 14));
  return Math.max(symbol, foot) >= size + inset + 2 ? { size, inset } : null;
}

/** What one of Windows' own plans does, for tiles with room for a line below the name. */
export function planDetail(plan: PowerPlan): string | undefined {
  switch (planKind(plan)) {
    case "balanced": return t("Passt sich dem Bedarf an");
    case "saver": return t("Weniger Strom, weniger Tempo");
    case "high": return t("Mehr Tempo, mehr Strom");
    case "ultimate": return t("Immer volles Tempo");
    default: return undefined;
  }
}
