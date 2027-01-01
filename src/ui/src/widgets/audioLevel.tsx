// What the audio cards of a phone or tablet have in common besides the fader itself (fader/): whether the card has its buttons, and
// how a name stands on a tile of the audio devices.
import { Fragment, type RefObject } from "react";
import { useProfile } from "../DeckContext";
import { viewportForm } from "../remote/device";
import type { DeviceLayout, WidgetKind } from "../types";
import { parts } from "./audioShape";
import { controlModeOf, useControlStyleInfo, type CardSize } from "./direct/controlStyle";

const wantsButtons = (layout: DeviceLayout | undefined) => controlModeOf(layout) === "buttons";
/** The person wants buttons instead of taps („Knöpfe wie am PC“). */
export function useAsksForButtons() { return wantsButtons(useProfile().deviceLayouts?.[0]); }
/** How the card is used. On a phone the thing itself is always the control; a tablet card with room for `need` has its buttons, and
 * so has a phone's when the person asks for them (`asked`). */
export function useLevelStyle(kind: WidgetKind, ref: RefObject<HTMLElement | null>, need: CardSize) {
  const layout = useProfile().deviceLayouts?.[0], form = layout?.form ?? viewportForm(window.innerWidth, window.innerHeight);
  return { buttons: useControlStyleInfo(kind, ref, { ...need, asked: form === "phone" }).style === "normal", asked: wantsButtons(layout) };
}

/** A name on a tile. `cut`: some names of the card do not fit whole – then a word too long for its line ends with "…"
 * instead of breaking inside or being cut off (the whole name is the control's name and tooltip). */
export function LevelName({ name, cut }: { name: string; cut?: boolean }) {
  return cut ? name.split(/\s+/).map((word, i) => <Fragment key={i}>{i > 0 && " "}{parts(word).map((part, j) => <span key={j} className="level-part">{part}</span>)}</Fragment>) : name;
}
