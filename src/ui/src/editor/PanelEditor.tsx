// The editor over the dashboard of the PC (App.tsx): the card it edits is lifted out of the grid, whose place stays empty
// meanwhile (Grid.tsx, `lifted`).
import "../locales/en-editors";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import type { Raster } from "../layoutEdit";
import type { Widget, WidgetConfig } from "../types";
import { usePanelFace } from "./Bench";
import { WidgetEditor } from "./WidgetEditor";

export function PanelEditor({ widget, at, from, raster, gap, write, onClose }: {
  widget: Widget; at?: "templates"; from?: Element | null; raster: Raster; gap: number; write: (change: (config: WidgetConfig) => void) => void; onClose: () => void;
}) {
  const { undo, redo } = useDeckActions(), slot = () => document.querySelector<HTMLElement>(`.workspace [gs-id="${CSS.escape(widget.id)}"] > .widget-lifted`);
  const { width, height, drawn, of } = usePanelFace(widget, raster, gap, slot);
  return <WidgetEditor at={at} from={from} onClose={onClose} port={{ widget, write, undo, redo, slot, face: (shown) => ({ width, height, drawn, draw: of(shown) }), hiddenTitle: t("Gerade ausgeblendet:") }} />;
}
