// The editor of a shortcuts card over the dashboard of the PC (App.tsx), lifted out of the grid like an own widget (PanelEditor.tsx).
import "../locales/en-editors";
import "../locales/en-shortcut-editor";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import type { Raster } from "../layoutEdit";
import { cardShortcuts } from "../shortcutCards";
import { useProfile } from "../DeckContext";
import type { Widget } from "../types";
import { usePanelFace } from "./Bench";
import { ShortcutEditor, type ShortcutPort } from "./ShortcutEditor";

export function PanelShortcuts({ widget, from, raster, gap, write, onClose }: { widget: Widget; from?: Element | null; raster: Raster; gap: number; write: ShortcutPort["write"]; onClose: () => void }) {
  const { undo, redo } = useDeckActions(), count = cardShortcuts(useProfile().shortcuts, widget.config).length, slot = () => document.querySelector<HTMLElement>(`.workspace [gs-id="${CSS.escape(widget.id)}"] > .widget-lifted`);
  const { width, height, drawn, of } = usePanelFace(widget, raster, gap, slot);
  return <ShortcutEditor from={from} onClose={onClose} port={{ widget, write, undo, redo, slot, face: (shown) => ({ width, height, drawn, draw: of(shown) }), hiddenTitle: t("Hinter „Alle {n}“:", { n: count }) }} />;
}
