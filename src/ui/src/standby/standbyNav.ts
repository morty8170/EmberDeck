// Where the Standby page "Klassisch" leads (App.tsx makes it, for the panel and for a device): back to what was shown before
// it, and to the thing one of its lines names.
import type { Mode, Widget } from "../types";

export interface StandbyNav {
  /** The view shown before Standby; `back` shows it again, the Start view on its page. */
  before: Mode;
  back: () => void;
  go: (mode: Mode) => void;
  /** The way to the first Start page with such a card, or undefined without one. */
  card: (is: (widget: Widget) => boolean) => (() => void) | undefined;
}
/** The settings' little picture of the page leads nowhere. */
export const nowhere: StandbyNav = { before: "standard", back: () => undefined, go: () => undefined, card: () => undefined };
