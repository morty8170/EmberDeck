// What a card begins with that people fill themselves: nothing. Its editor opens at once and shows how it goes. Only a card somebody
// adds by hand: the first start, the ready-made pages and every card there is keep what they have. A shortcuts card carries its
// empty choice, because one without any shows every shortcut; EmberDeck 0.35 does not know the choice and shows them all.
import type { WidgetConfig, WidgetKind } from "../types";

/** Null: a card of this kind begins as it always did. */
export const emptyStart = (kind: WidgetKind): WidgetConfig | null => (kind === "shortcuts" ? { shortcutIds: [] } : kind === "custom" ? {} : null);
/** It was added like that, and nothing was done with it since. */
export const isBare = (kind: WidgetKind, config: object): boolean => { const begin = emptyStart(kind); return !!begin && JSON.stringify(begin) === JSON.stringify(config); };
