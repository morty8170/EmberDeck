// The shortcuts that stand on no card, in the editor of a card: one that only starts on a long press can be changed like every other
// (Settings, "Shortcuts").
import "../locales/en-editors";
import "../locales/en-shortcut-editor";
import { useDeckActions, useProfile } from "../DeckContext";
import { t } from "../i18n";
import { newWidget } from "../profile";
import type { Widget } from "../types";
import { usePanelFace } from "./Bench";
import { ShortcutEditor } from "./ShortcutEditor";
import { looseShortcuts } from "./shortcuts/shortcutDoc";

const raster = { portrait: false, columns: 12 } as const;
export function LooseShortcuts({ start, from, onClose }: { start: string; from?: Element | null; onClose: () => void }) {
  const { update, undo, redo } = useDeckActions(), profile = useProfile(), ids = looseShortcuts(profile).map(({ id }) => id), slot = () => null;
  const widget: Widget = { ...newWidget("shortcuts"), id: "loose-shortcuts", config: { shortcutIds: ids } }, { width, height, drawn, of } = usePanelFace(widget, raster, profile.settings.gap, slot);
  return <ShortcutEditor start={start} from={from} onClose={onClose} port={{ loose: true, widget, undo, redo, slot, write: (change) => update((p) => change({ profile: p, config: { shortcutIds: looseShortcuts(p).map(({ id }) => id) } })),
    face: (shown) => ({ width, height, drawn, draw: of(shown) }), hiddenTitle: t("Hinter „Alle {n}“:", { n: ids.length }) }} />;
}
