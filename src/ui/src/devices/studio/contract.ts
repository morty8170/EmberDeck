// What the parts of the "Phone & Tablet" studio share. The studio's store (store.ts) provides it, the shelf, the card's
// settings, the stage, the pages and the bar below read it. Everything here counts for one device at a time.
import { createContext, useContext, type PointerEvent as ReactPointerEvent } from "react";
import type { RemoteDeviceInfo } from "../../commands";
import type { LayoutTarget } from "../../layoutTarget";
import type { DeviceSize } from "../../preview/deviceSizes";
import type { Profile, WidgetConfig, WidgetKind } from "../../types";
import type { NewWidget } from "../layout/model";
import type { PresetId } from "../layout/sizes";
import type { Form, PageSet, Side } from "../layout/types";
import type { DeviceGrants } from "../newDeviceRights";

/** The device on the stage. */
export interface StudioDevice {
  /** The paired device; null for a typical screen without one (nothing paired yet). */
  info: RemoteDeviceInfo | null;
  name: string;
  form: Form;
  /** Its screen held upright, in its own CSS px. */
  width: number;
  height: number;
  /** How it is drawn: also its look, and what it said about its screen for each way it is held (screenOf in Still.tsx).
   * The same object while nothing in it changes. */
  size?: DeviceSize;
  /** For a typical screen: what a device paired now may see and do. A paired one says it itself (`info`). */
  grants?: DeviceGrants;
}

export interface Studio {
  device: StudioDevice;
  /** Its pages as they are saved (what a gesture still in the air would change is not in here). */
  set: PageSet;
  /** They are its own; false: it shows the PC's pages, and the first change gives it a copy of its own. */
  own: boolean;
  page: number;
  side: Side;
  /** The chosen card, and the one whose settings stand in the left column instead of the shelf. */
  selected: string | null;
  configuring: string | null;
  /** The size what comes from the shelf gets. */
  preset: PresetId;
  /** For parts that write through a target (the widget settings); null while the device shows the PC's pages. */
  target: LayoutTarget | null;
  /** The id a card shown here has in the profile: the PC's card while the device shows the PC's pages, else its own. */
  savedId(id: string): string;

  setPreset(preset: PresetId): void;
  showPage(index: number): void;
  turn(side: Side): void;
  select(id: string | null): void;
  /** Opens the settings of a card in the left column (null: back to the shelf). */
  configure(id: string | null): void;

  /** Whether a page can hold one more widget of a kind (without an index the page shown). */
  hasRoom(kind: WidgetKind, page?: number): boolean;
  /** Adds a widget without a place given (a tap on a tile, Enter): the first gap, else another page. */
  add(widget: NewWidget): void;
  /** pointerdown on a tile: the widget is picked up after 5 px (mouse, pen) or a hold of 250 ms (touch); less than that
   * stays a click of the tile. `picture`: the element whose place and size the picture in the hand starts from. */
  lift(event: ReactPointerEvent<HTMLElement>, widget: NewWidget, picture: HTMLElement): void;
  resize(id: string, preset: PresetId): void;
  duplicate(id: string): void;
  moveToPage(id: string, page: number): void;
  remove(id: string): void;
  changeConfig(id: string, change: (config: WidgetConfig) => void): void;
  /** A shortcuts card and the shortcuts of the profile in one step. Nothing for a typical phone nobody has paired. */
  changeShortcuts(id: string, change: (draft: { profile: Profile; config: WidgetConfig }) => void): void;
}

export const StudioContext = createContext<Studio | null>(null);
export function useStudio(): Studio {
  const studio = useContext(StudioContext);
  if (!studio) throw new Error("This part belongs into the phone and tablet studio.");
  return studio;
}
