// The editor of a shortcuts card over the window "Handy & Tablet": the card is the device's own picture of it, at the size it has there
// (StudioEditor.tsx). Which buttons it shows belongs to the device; a button itself is the same one everywhere.
import "../locales/en-editors";
import "../locales/en-shortcut-editor";
import { boxesOf } from "../devices/layout/follow";
import { pageOf, widgetOf } from "../devices/layout/model";
import { stillGap, StillWidget, useCell } from "../devices/studio/Still";
import { useStudioRoomContext } from "../devices/studio/store";
import { t } from "../i18n";
import type { Page, Widget } from "../types";
import { ShortcutEditor } from "./ShortcutEditor";
import { drawn } from "./StudioEditor";

export function StudioShortcuts({ id, from, onClose }: { id: string; from?: Element | null; onClose: () => void }) {
  const { studio, undo, redo, steps } = useStudioRoomContext(), { set, side, device } = studio, page = set.pages[pageOf(set, id)] as Page, widget = widgetOf(set, id) as Widget | undefined;
  const fine = page?.fine === true, cell = useCell(device, side, fine), place = page && boxesOf(page, side).find((box) => box.id === id);
  if (!widget || !place) return null;
  return <ShortcutEditor from={from} onClose={onClose} port={{ widget, undo, redo, steps, slot: () => null, late: true, hiddenTitle: t("Auf dieser Karte gerade nicht zu sehen:"), write: (change) => studio.changeShortcuts(id, change),
    face: (shown) => ({ width: place.w * cell.w - stillGap, height: place.h * cell.h - stillGap, drawn, draw: (scale) => <StillWidget device={device} kind={widget.kind} config={shown.config} size={{ w: place.w, h: place.h }} side={side} fine={fine} scale={scale} /> }) }} />;
}
