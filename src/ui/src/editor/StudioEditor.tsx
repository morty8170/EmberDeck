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
import { WidgetEditor } from "./WidgetEditor";

export function StudioEditor({ id, from, onClose }: { id: string; from?: Element | null; onClose: () => void }) {
  const { studio, undo, redo, steps } = useStudioRoomContext(), { set, side, device } = studio, page = set.pages[pageOf(set, id)] as Page, widget = widgetOf(set, id) as Widget | undefined;
  const fine = page?.fine === true, cell = useCell(device, side, fine), place = page && boxesOf(page, side).find((box) => box.id === id);
  if (!widget || !place) return null;
  return <WidgetEditor from={from} onClose={onClose} port={{ widget, undo, redo, steps, slot: () => null, hiddenTitle: t("Auf dieser Karte gerade nicht zu sehen:"), write: (change) => studio.changeConfig(id, change),
    face: (shown) => ({ width: place.w * cell.w - stillGap, height: place.h * cell.h - stillGap, draw: (scale) => <StillWidget device={device} kind={widget.kind} config={shown.config} size={{ w: place.w, h: place.h }} side={side} fine={fine} scale={scale} /> }) }} />;
}
