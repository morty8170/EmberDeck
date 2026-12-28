// The sizes of every widget on phones and tablets: "Klein", "Mittel" and "Groß", one table for the shelf, the size
// buttons, the automatic arrangement and the smallest size a card can be pulled to. "Klein" is the smallest size a widget
// works at, and it is the same number of cells upright and turned: a card that can be made small on one side can be made
// just as small on the other. Every size is checked with the phone fit test (scripts/showcase/Test-Fit.ps1 -Target phone).
//
// How large that is (a card is n · width − 12 by m · height − 12 CSS px): a phone's cell is about 58–70 × 47–67 px upright
// and 53–73 × 41–60 px turned, a tablet's 97–170 × 90–156 px. The flattest case, a small phone turned in a browser
// (640 × 300), leaves a 2 × 2 card 94 × 70 px, 3 × 2 147 × 70, 3 × 3 147 × 111 and 4 × 3 200 × 111 px.
import { labels, msg } from "../../i18n";
import type { WidgetKind } from "../../types";
import { sameSize, type Form, type Side, type Size } from "./types";

export type PresetId = "small" | "medium" | "large";
/** One size of a widget: its cells upright and turned. */
export interface SizePreset { id: PresetId; portrait: Size; landscape: Size }
export const presetNames: Readonly<Record<PresetId, string>> = labels({ small: msg("Klein"), medium: msg("Mittel"), large: msg("Groß") });

type Cells = readonly [width: number, height: number];
/** Coarse cells. "Klein" on a phone and on a tablet (both ways), then "Mittel" and "Groß", each upright and turned. */
type Row = readonly [phoneSmall: Cells, tabletSmall: Cells, medium: Cells, mediumTurned: Cells, large: Cells, largeTurned: Cells];
const table: Readonly<Record<WidgetKind, Row>> = {
  clock:         [[2, 2], [2, 2], [3, 3], [3, 3], [6, 4], [6, 6]],
  weather:       [[2, 2], [2, 2], [3, 3], [3, 3], [6, 5], [6, 6]],
  calendar:      [[3, 2], [3, 2], [6, 4], [6, 3], [6, 8], [6, 6]],
  timer:         [[2, 2], [2, 2], [3, 3], [3, 3], [6, 5], [6, 6]],
  notes:         [[3, 2], [2, 2], [6, 4], [6, 3], [6, 8], [6, 6]],
  checklist:     [[3, 2], [2, 2], [6, 4], [4, 6], [6, 8], [6, 6]],
  news:          [[3, 2], [3, 2], [6, 3], [6, 3], [6, 7], [6, 6]],
  markets:       [[2, 2], [2, 2], [6, 3], [6, 3], [6, 7], [6, 6]],
  notifications: [[3, 2], [3, 2], [6, 4], [4, 6], [6, 8], [6, 6]],
  phone:         [[2, 2], [2, 2], [6, 2], [6, 2], [6, 3], [6, 3]],
  sensors:       [[3, 2], [3, 2], [6, 3], [6, 3], [6, 6], [6, 6]],
  network:       [[3, 2], [2, 2], [6, 3], [6, 3], [6, 5], [6, 6]],
  storage:       [[2, 2], [2, 2], [6, 3], [6, 3], [6, 5], [6, 6]],
  batteries:     [[2, 2], [2, 2], [6, 2], [6, 2], [6, 4], [6, 4]],
  powerplan:     [[2, 2], [2, 2], [6, 2], [6, 2], [6, 3], [6, 3]],
  media:         [[3, 3], [3, 2], [6, 4], [6, 4], [6, 7], [6, 6]],
  mixer:         [[3, 3], [3, 2], [6, 4], [6, 4], [6, 7], [6, 6]],
  audiodevices:  [[3, 2], [3, 2], [6, 3], [6, 3], [6, 6], [6, 6]],
  volume:        [[2, 2], [2, 2], [3, 3], [3, 3], [6, 3], [6, 3]],
  discord:       [[3, 2], [3, 2], [6, 4], [6, 4], [6, 7], [6, 6]],
  photos:        [[2, 2], [2, 2], [6, 4], [6, 4], [6, 8], [8, 6]],
  capture:       [[2, 2], [2, 2], [6, 3], [6, 3], [6, 4], [6, 4]],
  controls:      [[3, 2], [3, 2], [6, 3], [6, 3], [6, 5], [6, 5]],
  power:         [[2, 2], [2, 2], [6, 3], [6, 3], [6, 4], [6, 4]],
  oled:          [[2, 2], [2, 2], [3, 2], [3, 2], [6, 3], [6, 3]],
  hdr:           [[2, 2], [2, 2], [6, 2], [6, 2], [6, 3], [6, 3]],
  micmute:       [[2, 2], [2, 2], [3, 2], [3, 2], [3, 3], [3, 3]],
  dnd:           [[2, 2], [2, 2], [3, 2], [3, 2], [3, 3], [3, 3]],
  shortcuts:     [[3, 2], [3, 1], [6, 3], [6, 3], [6, 6], [6, 6]],
  windows:       [[3, 2], [3, 2], [6, 4], [6, 3], [6, 7], [6, 6]],
  homecontrols:  [[3, 2], [3, 2], [6, 4], [6, 3], [6, 6], [6, 6]],
  game:          [[3, 2], [3, 2], [6, 5], [4, 6], [6, 9], [9, 6]],
  friends:       [[3, 2], [3, 2], [6, 4], [4, 6], [6, 7], [6, 6]],
  agents:        [[4, 3], [4, 2], [6, 5], [6, 5], [6, 10], [9, 6]],
  limits:        [[3, 2], [3, 2], [6, 3], [6, 3], [6, 5], [6, 6]],
  github:        [[2, 2], [2, 2], [6, 4], [6, 3], [6, 7], [6, 6]],
  custom:        [[2, 2], [2, 2], [3, 3], [3, 3], [6, 5], [6, 5]],
};
const cells = ([w, h]: Cells, factor: number): Size => ({ w: w * factor, h: h * factor });

/** The smallest size of a kind on a phone or tablet, the same upright and turned (`fine`: in the cells of a fine page). */
export const smallestSize = (kind: WidgetKind, form: Form, fine = false): Size => cells(table[kind][form === "phone" ? 0 : 1], fine ? 2 : 1);

const known = new Map<string, readonly SizePreset[]>();
/** "Klein", "Mittel" and "Groß" of a kind, smallest first (`fine`: in the cells of a fine page). */
export function sizePresets(kind: WidgetKind, form: Form, fine = false): readonly SizePreset[] {
  const key = `${kind}:${form}:${fine}`;
  let presets = known.get(key);
  if (!presets) {
    const [, , medium, mediumTurned, large, largeTurned] = table[kind], factor = fine ? 2 : 1, small = smallestSize(kind, form, fine);
    presets = [{ id: "small", portrait: small, landscape: small }, { id: "medium", portrait: cells(medium, factor), landscape: cells(mediumTurned, factor) },
      { id: "large", portrait: cells(large, factor), landscape: cells(largeTurned, factor) }];
    known.set(key, presets);
  }
  return presets;
}
export const presetOf = (kind: WidgetKind, form: Form, id: PresetId, fine = false): SizePreset => sizePresets(kind, form, fine).find((preset) => preset.id === id)!;
/** The preset with exactly these cells on this side, or null for a size of its own. */
export const presetAt = (kind: WidgetKind, form: Form, side: Side, size: Size, fine = false): PresetId | null =>
  sizePresets(kind, form, fine).find((preset) => sameSize(preset[side], size))?.id ?? null;
