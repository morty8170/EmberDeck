// Random but repeatable own layouts of phones and tablets for property tests: every raster and unit, cards with no, some
// or all upright places, upright places that overlap (a duplicated card keeps its original's), rows of smallest cards at
// the top as somebody may build them, hardware cards without a chosen display. Everything is invented and passes the
// strict profile check.
import { newDeviceLayout, phoneMinSize } from "../deviceLayouts";
import { coarseUnit, fineUnit, type Columns, type GridUnit } from "../gridUnit";
import { defaultProfile, minSize, newWidget, overlaps, profileSchema, validateProfile, widgetCatalog } from "../profile";
import type { DeviceLayout, Page, Profile, Widget, WidgetKind } from "../types";

export type Random = (below: number) => number;
/** Numbers from 0 to below - 1, the same sequence for the same seed. */
export function random(seed: number): Random {
  let state = seed >>> 0;
  return (below) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % below;
  };
}

type Cells = { x: number; y: number; w: number; h: number };
const kinds = Object.keys(widgetCatalog) as WidgetKind[];

/** Every free place of a size, columns in `step`. */
export function freePlaces(taken: readonly Cells[], w: number, h: number, cols: number, rows: number, step = 1): Cells[] {
  const out: Cells[] = [];
  for (let y = 0; y + h <= rows; y++) for (let x = 0; x + w <= cols; x += step)
    if (!taken.some((other) => overlaps({ x, y, w, h }, other))) out.push({ x, y, w, h });
  return out;
}

function page(next: Random, id: string, form: DeviceLayout["form"], unit: GridUnit, step: number): Page {
  const widgets: Widget[] = [];
  const upright = next(4); // 0: none stored, 1: all, 2: some, 3: all, with one card on another's place
  const row = next(4) === 0; // smallest cards side by side from the top left corner
  for (let i = 0, count = next(7); i < count; i++) {
    const kind = kinds[next(kinds.length)];
    const own = minSize(kind, unit), device = phoneMinSize(kind, form, false, unit.fine);
    const even = (n: number) => Math.min(unit.cols, Math.ceil(n / step) * step);
    const w = even(row ? device.w : own.w + next(unit.cols / 2)), h = Math.min(unit.rows, row ? device.h : own.h + next(unit.rows / 2));
    const places = freePlaces(widgets, w, h, unit.cols, unit.rows, step);
    if (!places.length) continue;
    const widget: Widget = { ...newWidget(kind), id: `${id}-w${i}`, ...(row ? places[0] : places[next(places.length)]) };
    if (kind !== "custom" && next(3) === 0) widget.config = { ...widget.config, title: `Titel ${i}` };
    const taken = widgets.flatMap((other) => other.portrait ? [other.portrait] : []);
    const pw = Math.min(unit.portraitCols, own.w + next(unit.portraitCols)), ph = Math.min(unit.portraitRows, own.h + next(unit.portraitRows / 3));
    const uprights = freePlaces(taken, pw, ph, unit.portraitCols, unit.portraitRows);
    if (uprights.length && (upright === 1 || upright === 3 || (upright === 2 && next(2) === 0))) widget.portrait = uprights[next(uprights.length)];
    widgets.push(widget);
  }
  if (upright === 3 && widgets.length > 1 && widgets[0].portrait) {
    const place = widgets[0].portrait, last = widgets[widgets.length - 1], min = minSize(last.kind, unit);
    if (place.w >= min.w && place.h >= min.h) last.portrait = { ...place };
  }
  return { id, name: id, ...(unit.fine ? { fine: true as const } : {}), widgets };
}

/** A profile of today with one own device layout ("dl-random"), different for every seed: any raster may be chosen. */
export function randomProfile(seed: number): Profile {
  const next = random(seed);
  const form = next(2) ? "phone" : "tablet";
  const own = [undefined, 6, 12, 24][next(4)] as Columns | undefined;
  const profile = defaultProfile();
  profile.settings.schema = profileSchema;
  profile.settings.columns = ([6, 12, 24] as const)[next(3)];
  // The panel's Start page has to fit its raster.
  if (profile.settings.columns === 6) profile.layouts.standard[0].widgets = [{ ...newWidget("clock"), id: "w-clock" }];
  const columns = own ?? profile.settings.columns;
  const unit = columns === 24 ? fineUnit : coarseUnit, step = columns === 6 ? 2 : 1;
  const pages = Array.from({ length: 1 + next(3) }, (_, i) => page(next, `own-${i + 1}`, form, unit, step));
  profile.deviceLayouts = [{ ...newDeviceLayout(form, "Zufall"), id: "dl-random", mode: "custom", ...(own ? { columns: own } : {}), pages, seenPanelWidgets: [] }];
  return validateProfile(profile);
}
