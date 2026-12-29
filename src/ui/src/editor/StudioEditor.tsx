// The editor over the window "Handy & Tablet": the card is the device's own picture of it (Still.tsx), at the size it has
// there, and every change goes into that device's pages (store.ts). The device's first change gives it a copy of its own, as
// with every other one. Loaded when it is first asked for.
import "../locales/en-editors";
import { stillGap, StillWidget, useCell } from "../devices/studio/Still";
import { useStudioRoomContext } from "../devices/studio/store";
import { boxesOf } from "../devices/layout/follow";
import { pageOf, widgetOf } from "../devices/layout/model";
import { t } from "../i18n";
import type { Page, Widget } from "../types";
import type { Block, Context, CustomWidget } from "../custom";
import { arrange } from "../widgets/customArrange";
import { devicePieces } from "../widgets/CustomDevice";
import { contentBox } from "../widgets/direct/PlusChip";
import { rulerOf } from "../widgets/direct/ruler";
import { cardTextScale } from "../featureHooks";
import { WidgetEditor } from "./WidgetEditor";

/** The phone's page draws the card a moment after a change (Still.tsx): `data-now` names the picture of this moment, `data-drawn`
 * the one that lies there. */
export const drawn = (root: HTMLElement) => { const still = root.querySelector<HTMLElement>(".still"), now = still?.dataset.now; return now !== undefined && still!.querySelector<HTMLElement>(".still-paper")?.dataset.drawn === now; };

type Size = NonNullable<Block["size"]>;
/** The sizes that change something for a part on the device's card, asked of the arrangement the device uses, in the room its
 * card has in the picture. None before the picture is there. */
export function sizesOnDevice(custom: CustomWidget, ctx: Context, id: string, card: HTMLElement | null): Size[] {
  const drawn = card?.querySelector(".still-paper")?.shadowRoot?.querySelector<HTMLElement>(".cw-device"), pieces = devicePieces(custom, ctx, id), at = pieces.findIndex((one) => one.id === id);
  if (!drawn || pieces.length < 2 || at < 0) return [];
  const room = { ...contentBox(drawn), scale: cardTextScale(drawn), em: rulerOf(drawn) };
  const place = (size: Size) => { const { rows } = arrange(pieces.map(({ piece }, i) => (i === at ? { ...piece, size } : piece)), custom, room), row = rows.find(({ cells }) => cells.some((cell) => cell.at === at)), cell = row?.cells.find((one) => one.at === at); return cell ? [cell.width, row!.height, cell.font, cell.mark].map(Math.round).join(" ") : ""; };
  const usual = place("m"), other = (["s", "l"] as const).filter((size) => { const own = place(size); return own && own !== usual; });
  return other.length ? (["s", "m", "l"] as const).filter((size) => size === "m" || other.includes(size)) : [];
}

export function StudioEditor({ id, from, onClose }: { id: string; from?: Element | null; onClose: () => void }) {
  const { studio, undo, redo, steps } = useStudioRoomContext(), { set, side, device } = studio, page = set.pages[pageOf(set, id)] as Page, widget = widgetOf(set, id) as Widget | undefined;
  const fine = page?.fine === true, cell = useCell(device, side, fine), place = page && boxesOf(page, side).find((box) => box.id === id);
  if (!widget || !place) return null;
  return <WidgetEditor from={from} onClose={onClose} port={{ widget, undo, redo, steps, slot: () => null, late: true, sizes: sizesOnDevice, hiddenTitle: t("Auf dieser Karte gerade nicht zu sehen:"), follows: !studio.own, write: (change, along) => (along && !steps ? studio.changeShortcuts(id, ({ config, profile }) => change(config, profile)) : studio.changeConfig(id, change)),
    face: (shown) => ({ width: place.w * cell.w - stillGap, height: place.h * cell.h - stillGap, drawn, draw: (scale) => <StillWidget device={device} kind={widget.kind} config={shown.config} size={{ w: place.w, h: place.h }} side={side} fine={fine} scale={scale} /> }) }} />;
}
