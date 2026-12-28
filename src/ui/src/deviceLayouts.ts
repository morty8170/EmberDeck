// Phone and tablet layouts of a profile (profile.deviceLayouts, at most 8). One place decides what such a layout shows,
// for the phone interface and the preview alike. "auto" follows the panel's Start dashboard (minus the hidden widgets),
// so a widget added on the PC appears there by itself; "custom" has its own pages, built from the same Page and Widget
// shapes and checked like the panel's pages (profile.ts). A phone or tablet never shows a widget smaller than it fits there
// (phoneMinSize, A3): an automatic layout gets its own places on the device, turned and upright, and what no longer fits
// moves to the next page (fitDevicePages); own layouts are arranged at those sizes by devices/layout.
import { modes, type DeviceLayout, type Page, type Profile, type Widget, type WidgetKind } from "./types";
// Ids without crypto.randomUUID (it is missing on a phone's page over plain HTTP).
import { newId } from "./ids";
import { unitOf, type GridUnit } from "./gridUnit";
import { minSize } from "./profile";
import { validWidened } from "./oldStrips";
import { canShare } from "./devices/layout/arrange";
import { arrangedFrom, boxesOf, orderOf, withPlaces } from "./devices/layout/follow";
import { smallestSize } from "./devices/layout/sizes";
import { areaOf, boardOf, sides, type Side } from "./devices/layout/types";

export const maxDeviceLayouts = 8;
export const maxDeviceLayoutPages = 12;
export const maxPageWidgets = 36;
export const minFontScale = 0.7, maxFontScale = 1.4;
/** Default text scale per form (missing fontScale). */
export const defaultFontScale = { phone: 0.9, tablet: 1 } as const;

/** A new, automatic layout with the defaults; with `from` it starts as a copy of that layout (own pages and widgets get
 * new ids, since ids are unique across the whole profile). */
export function newDeviceLayout(form: DeviceLayout["form"], name: string, from?: DeviceLayout): DeviceLayout {
  if (from) {
    const copy = structuredClone(from);
    copy.id = newId();
    copy.name = name;
    copy.form = form;
    // Named by the widgets' ids, which are new here (oldStrips.ts).
    delete copy.widened;
    for (const page of copy.pages ?? []) {
      page.id = newId();
      for (const w of page.widgets) w.id = newId();
    }
    return copy;
  }
  return { id: newId(), name, form, mode: "auto", hidden: [], fontScale: defaultFontScale[form], autoViews: true };
}

/**
 * The pages a layout shows. auto: the Start dashboard without the hidden widgets (a page left empty by that drops out,
 * but one page always remains); custom: its own pages exactly as they are stored, places and settings alike. The editor
 * compares, adds and copies on what this returns, so a default of the device (the hardware card's graph on a phone,
 * widgets/Sensors.tsx) belongs into the drawing, never in here. The profile is not changed.
 */
export function resolveDeviceLayout(profile: Profile, layout: DeviceLayout): Page[] {
  if (layout.mode === "custom") return layout.pages ?? [];
  const hidden = new Set(layout.hidden);
  const pages = profile.layouts.standard.map((page) => ({ ...page, widgets: page.widgets.filter((w) => !hidden.has(w.id)) }));
  const shown = pages.filter((page) => page.widgets.length);
  return fitDevicePages(shown.length ? shown : pages.slice(0, 1), layout.form);
}

// ---- Smallest sizes on a phone or tablet (A3, lane L4) ----

type Form = DeviceLayout["form"];
type Cells = { x: number; y: number; w: number; h: number };
type Size = { w: number; h: number };
/** The smallest size of `kind` on a device of `form`, the same upright and turned, in the cells of its page (a fine page
 * counts half cells: every value doubled): "Klein" in the table of all sizes (devices/layout/sizes.ts). */
export const phoneMinSize = (kind: WidgetKind, form: Form, _portrait: boolean, fine: boolean): Size => smallestSize(kind, form, fine);

/** The form of the layout this phone or tablet page shows (shownDeviceLayout: the device's own layout, on the stage of
 * "Handy & Tablet" the one being arranged). Without a layout the page's own size decides (600 CSS px on the short side and
 * more: a tablet, remote/device.ts viewportForm). */
export const shownLayoutForm = (profile: Profile): Form =>
  profile.deviceLayouts?.[0]?.form ?? (Math.min(innerWidth, innerHeight) >= 600 ? "tablet" : "phone");

/** Columns of a coarse page step by two when the device shows it in 6 columns (layoutEdit.ts rasterStep). */
export const rasterStepOf = (profile: Profile, layout: DeviceLayout): 1 | 2 => (layout.columns ?? profile.settings.columns) === 6 ? 2 : 1;
const overlapsAny = (place: Cells, taken: readonly Cells[]) =>
  taken.some((o) => place.x < o.x + o.w && o.x < place.x + place.w && place.y < o.y + o.h && o.y < place.y + place.h);
const inside = (place: Cells, cols: number, rows: number) => place.x >= 0 && place.y >= 0 && place.x + place.w <= cols && place.y + place.h <= rows;
/** The first free place of a size (top to bottom, left to right; columns in `step`), or null. */
function freeCells(taken: readonly Cells[], w: number, h: number, cols: number, rows: number, step: number): Cells | null {
  for (let y = 0; y + h <= rows; y++)
    for (let x = 0; x + w <= cols; x += step)
      if (!overlapsAny({ x, y, w, h }, taken)) return { x, y, w, h };
  return null;
}
const roundUp = (n: number, step: number) => Math.ceil(n / step) * step;

/** Where a widget goes on a device page turned: its own place grown to the smallest size, else the first free place at
 * that size, else the first free place at its smallest size there. */
function landscapePlace(widget: Widget, unit: GridUnit, form: Form, step: number, taken: readonly Cells[]): Cells | null {
  const min = phoneMinSize(widget.kind, form, false, unit.fine);
  const w = Math.min(unit.cols, roundUp(Math.max(widget.w, min.w), step)), h = Math.min(unit.rows, Math.max(widget.h, min.h));
  const own = { x: widget.x, y: widget.y, w, h };
  if (own.x % step === 0 && inside(own, unit.cols, unit.rows) && !overlapsAny(own, taken)) return own;
  return freeCells(taken, w, h, unit.cols, unit.rows, step)
    ?? freeCells(taken, Math.min(unit.cols, roundUp(min.w, step)), Math.min(unit.rows, min.h), unit.cols, unit.rows, step);
}

/**
 * The pages of an automatic layout as a device of `form` shows them: every page of the PC is one page there, turned
 * exactly as on the PC where every card is large enough for the device, else its cards arranged anew in the same order,
 * large ones large and small ones small, without holes (devices/layout). Upright a page keeps the places it got on a PC
 * screen used upright; without them it is arranged from its turned side. Only when its widgets cannot share one page at
 * their smallest sizes does it become two or more, about equally full. Nothing is cut off or left out. Never more than
 * twelve pages (maxDeviceLayoutPages, what an own layout may hold: a copy starts from these): a PC page that would need
 * more than are left is shown as on the PC, also with cards below their smallest size there. The pages given are not
 * changed.
 */
export function fitDevicePages(pages: readonly Page[], form: Form): Page[] {
  const out: Page[] = [];
  // Each PC page keeps at least one page; it is split only while the pages after it still have theirs.
  pages.forEach((page, i) => {
    const fitted = fittedOf(page, form);
    out.push(...(out.length + fitted.groups.length + (pages.length - i - 1) <= maxDeviceLayoutPages ? fitDevicePage(page, form, fitted) : [page]));
  });
  return out;
}
/** The widgets of a page in as few groups as can share a device page each, in reading order and about equally full. */
function sharedOut(page: Page, form: Form): Widget[][] {
  const room = (widgets: readonly Widget[]) => widgets.length <= maxPageWidgets && sides.every((side) => canShare(widgets.map((w) => w.kind), form, side));
  if (room(page.widgets)) return [page.widgets];
  const { factor, fine } = unitOf(page), order = orderOf(boxesOf(page, "landscape")).map(({ id }) => page.widgets.find((w) => w.id === id)!);
  const cells = (w: Widget) => Math.max(areaOf(w), areaOf(smallestSize(w.kind, form, fine))) / factor ** 2;
  // Each widget goes to the first page with room that is not fuller than `most` cells.
  const share = (most: number) => {
    const groups: { widgets: Widget[]; used: number }[] = [];
    for (const widget of order) {
      const own = cells(widget), group = groups.find((g) => g.used + own <= most && room([...g.widgets, widget]));
      if (group) { group.widgets.push(widget); group.used += own; } else groups.push({ widgets: [widget], used: own });
    }
    return groups.map((g) => page.widgets.filter((w) => g.widgets.includes(w)));
  };
  const fewest = share(Infinity), all = order.reduce((sum, w) => sum + cells(w), 0);
  for (let most = Math.ceil(all / fewest.length); most < all; most += 4) { const groups = share(most); if (groups.length === fewest.length) return groups; }
  return fewest;
}
/** What the fitting made of a page, its widgets by number: which ones share a device page, and (only once these are shown)
 * their places there. Kept by everything it depends on: a device gets the whole profile again at every change of it, and a
 * phone needs a while to arrange twelve pages. */
interface Fitted { groups: number[][]; parts?: { at: number; place: Cells & { portrait?: Cells } }[][] }
const fittedBefore = new Map<string, Fitted>();
function fittedOf(page: Page, form: Form): Fitted {
  const key = JSON.stringify([form, !!page.fine, page.widgets.map(({ kind, x, y, w, h, portrait }) => [kind, x, y, w, h, portrait])]);
  let fitted = fittedBefore.get(key);
  if (!fitted) {
    if (fittedBefore.size >= 60) fittedBefore.clear();
    fitted = { groups: sharedOut(page, form).map((widgets) => widgets.map((w) => page.widgets.indexOf(w))) };
    fittedBefore.set(key, fitted);
  }
  return fitted;
}
function fitDevicePage(page: Page, form: Form, fitted: Fitted): Page[] {
  fitted.parts ??= arrangedParts(page, form, fitted.groups.map((group) => group.map((at) => page.widgets[at])))
    .map((widgets, i) => widgets.map(({ x, y, w, h, portrait }, n) => ({ at: fitted.groups[i][n], place: { x, y, w, h, ...(portrait ? { portrait } : {}) } })));
  return fitted.parts.map((part, i) => ({ ...page, ...(i ? { id: `${page.id}~${i + 1}`, name: `${page.name.slice(0, 74)} (${i + 1})` } : {}),
    widgets: part.map(({ at, place }) => ({ ...page.widgets[at], ...place })) }));
}
function arrangedParts(page: Page, form: Form, groups: Widget[][]): Widget[][] {
  const { fine } = unitOf(page);
  const good = (part: Page, side: Side) => {
    const boxes = boxesOf(part, side), board = boardOf(page, side);
    return boxes.length === part.widgets.length && boxes.every((box, i) => {
      const min = smallestSize(part.widgets.find((w) => w.id === box.id)!.kind, form, fine);
      return box.w >= min.w && box.h >= min.h && inside(box, board.cols, board.rows) && !overlapsAny(box, boxes.slice(i + 1));
    });
  };
  const arranged = (part: Page, side: Side, from: Side): Page => { const boxes = arrangedFrom(part, form, side, from); return boxes ? withPlaces(part, side, boxes) : part; };
  return groups.map((widgets) => {
    const whole = groups.length === 1, part = whole ? page : { ...page, widgets };
    const upright = widgets.some((w) => w.portrait), turned = whole && good(part, "landscape") ? part : arranged(part, "landscape", "landscape");
    return (whole && upright && good(part, "portrait") ? turned : arranged(turned, "portrait", upright ? "portrait" : "landscape")).widgets;
  });
}

/** Fills a page the fitting changed, so none is left half empty: every place is pulled up while the row above it is free
 * (by row, like GridStack's gravity: a card that kept its PC row on a later page moves to the top), then grows down into
 * the free rows below it and last sideways into free columns (in `step`, the shown raster). Changes the places given. */
function fillPage(places: Cells[], cols: number, rows: number, step: number) {
  for (const place of [...places].sort((a, b) => a.y - b.y || a.x - b.x))
    while (place.y > 0 && !overlapsAny({ ...place, y: place.y - 1, h: 1 }, places)) place.y--;
  const grow = (cell: (p: Cells) => Cells, apply: (p: Cells) => void) => {
    for (let grown = true; grown;) {
      grown = false;
      for (const place of places) {
        const free = cell(place);
        if (inside(free, cols, rows) && !overlapsAny(free, places)) { apply(place); grown = true; }
      }
    }
  };
  grow((p) => ({ ...p, y: p.y + p.h, h: 1 }), (p) => { p.h++; });
  grow((p) => ({ ...p, x: p.x + p.w, w: step }), (p) => { p.w += step; });
  grow((p) => ({ ...p, x: p.x - step, w: step }), (p) => { p.x -= step; p.w += step; });
}

/** Match the area of a manually sized card across the two rasters. Keep the opposite
 * card's own aspect ratio where possible, rather than turning a list into a thin column. */
export function rotatedSize(source: Size, preferred: Size, min: Size, cols: number, rows: number, step: number): Size {
  const area = source.w * source.h;
  const width = Math.max(Math.sqrt(area * preferred.w / preferred.h), area / rows);
  const w = Math.min(cols, Math.max(roundUp(min.w, step), Math.round(width / step) * step));
  return { w, h: Math.min(rows, Math.max(min.h, Math.round(area / w))) };
}

/** Arrange only the opposite orientation. Try moving without resizing first. If that
 * fails, reduce cards together in small steps and grow the result into the remaining
 * space. The old all-minimum fallback left entire pages of tiny cards in a corner. */
export function arrangeOpposite(cards: Widget[], unit: GridUnit, form: Form | undefined, portrait: boolean, landscapeStep: number): Widget[] | null {
  const cols = portrait ? unit.portraitCols : unit.cols, rows = portrait ? unit.portraitRows : unit.rows;
  const step = portrait ? 1 : landscapeStep;
  const specs = cards.map((card, index) => {
    const min = form ? phoneMinSize(card.kind, form, portrait, unit.fine) : minSize(card.kind, unit);
    const own = (portrait ? card.portrait : card) ?? min;
    return { index, w: Math.max(min.w, own.w), h: Math.max(min.h, own.h), min };
  });
  if (specs.reduce((sum, { min }) => sum + roundUp(min.w, step) * min.h, 0) > cols * rows) return null;
  for (const scale of [1, .85, .7, .55, .4, .25, 0]) {
    const sizes = specs.map(({ index, w, h, min }) => ({
      index, w: roundUp(Math.round(min.w + (w - min.w) * scale), step), h: Math.round(min.h + (h - min.h) * scale),
    }));
    if (sizes.reduce((sum, s) => sum + s.w * s.h, 0) > cols * rows) continue;
    for (const axis of ["h", "w"] as const) {
      const placed: Cells[] = [];
      const ordered: Cells[] = [];
      for (const size of sizes.sort((a, b) => b[axis] - a[axis] || b.w * b.h - a.w * a.h)) {
        const pos = freeCells(placed, size.w, size.h, cols, rows, step);
        if (!pos) break;
        placed.push(pos);
        ordered[size.index] = pos;
      }
      if (placed.length !== cards.length) continue;
      if (scale < 1) fillPage(placed, cols, rows, step);
      return cards.map((card, index) => portrait ? { ...card, portrait: ordered[index] } : { ...card, ...ordered[index] });
    }
  }
  return null;
}

/** An own layout after a change (a copy of a card made in its settings): widgets that are new in it and smaller
 * than a device of `form` shows them grow to that size, at their place when it is free, else at the next free place of
 * their page or on a new page (at most 12). Everything else stays as it is. */
export function newWidgetsAtPhoneMin(before: readonly Page[], after: readonly Page[], form: Form, step: 1 | 2 = 1): Page[] {
  const known = new Set(before.flatMap((page) => page.widgets.map((w) => w.id)));
  const pages = after.map((page) => ({ ...page, widgets: [...page.widgets] }));
  const extra: Page[] = [];
  for (const page of pages) {
    const unit = unitOf(page);
    const columnStep = unit.fine ? 1 : step;
    for (const widget of [...page.widgets]) {
      if (known.has(widget.id)) continue;
      const min = phoneMinSize(widget.kind, form, false, unit.fine);
      if (widget.w >= min.w && widget.h >= min.h) continue;
      const others = page.widgets.filter((w) => w.id !== widget.id);
      const place = landscapePlace({ ...widget, portrait: undefined }, unit, form, columnStep, others);
      const grown: Widget = { ...widget, ...(place ?? {}) };
      delete grown.portrait;
      if (place) { page.widgets[page.widgets.indexOf(widget)] = grown; continue; }
      page.widgets.splice(page.widgets.indexOf(widget), 1);
      const home = [...pages, ...extra].find((p) => unitOf(p).fine === unit.fine && landscapePlace(grown, unit, form, columnStep, p.widgets));
      if (home) { home.widgets.push({ ...grown, ...landscapePlace(grown, unit, form, columnStep, home.widgets)! }); continue; }
      if (pages.length + extra.length >= maxDeviceLayoutPages) { page.widgets.push(widget); continue; }
      extra.push({ id: newId(), name: `${page.name} ${pages.length + extra.length + 1}`, ...(unit.fine ? { fine: true as const } : {}),
        widgets: [{ ...grown, ...landscapePlace(grown, unit, form, columnStep, [])! }] });
    }
  }
  return [...pages, ...extra];
}

/**
 * The layout a phone, tablet or preview shows: the host sends only the device's assigned layout (or none, then the
 * Start dashboard automatically, with the form's defaults). No random id here: the phone's page may run without
 * crypto.randomUUID (plain HTTP).
 */
export function shownDeviceLayout(profile: Profile, form: DeviceLayout["form"]): DeviceLayout {
  return profile.deviceLayouts?.[0] ?? { id: "", name: "", form, mode: "auto", hidden: [], fontScale: defaultFontScale[form], autoViews: true };
}

/** Every page of the profile: the panel's pages of every view and the own pages of custom device layouts. For
 * everything that looks for a widget or a state by id wherever it is. What has to reach all that is stored: `storedPages`. */
export function allPages(profile: Profile): Page[] {
  return [
    ...modes.flatMap((mode) => profile.layouts[mode] ?? []),
    ...(profile.deviceLayouts ?? []).flatMap((layout) => layout.mode === "custom" ? layout.pages ?? [] : []),
  ];
}

/** Every page that stands in the profile, also those a layout still holds while it shows the Start dashboard (mode "auto"): nobody
 * sees them, but they are saved, exported and could be shown again. For the marks of an import and the export without personal
 * content. */
export const storedPages = (profile: Profile): Page[] =>
  [...modes.flatMap((mode) => profile.layouts[mode] ?? []), ...(profile.deviceLayouts ?? []).flatMap((layout) => layout.pages ?? [])];

/** Text scale of a layout: its own value, else the default of its form, kept between 0.7 and 1.4. The viewport is not
 * used yet; it is part of the call so a size-dependent rule can come without changing the callers. */
export function deviceFontScale(layout: DeviceLayout, _viewport?: { width: number; height: number }): number {
  const scale = layout.fontScale ?? defaultFontScale[layout.form];
  return Math.min(maxFontScale, Math.max(minFontScale, scale));
}

// ---- Checks (used by checkProfile in profile.ts; pure, no profile needed) ----
const orientations = ["auto", "landscape", "portrait"];
const savers = ["off", "clock", "black"];
/** "Bedienung" (DeviceLayout.controlMode; what each means: widgets/direct/controlStyle.ts), automatic first. */
export const controlModes = ["auto", "direct", "buttons"] as const satisfies readonly NonNullable<DeviceLayout["controlMode"]>[];
/** "Audio-Insel" of a device (DeviceLayout.island), automatic ("Wie am PC") first. */
export const islandModes = ["auto", "on", "off"] as const satisfies readonly NonNullable<DeviceLayout["island"]>[];
/** Phones ignore legacy island values. Tablets can use "on" or "off", else (automatic, missing or unknown:
 * a device's profile is the host's projection, never repaired there) the PC's "Audio-Insel". Without a layout (the
 * panel) the PC's setting alone. */
export const deviceIslandOn = (layout: { island?: unknown; form?: Form } | null | undefined, audioIsland: boolean | undefined, form = layout?.form): boolean =>
  form !== "phone" && (layout?.island === "on" || (layout?.island !== "off" && audioIsland !== false));
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length >= 1 && v.length <= max;
const finite = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

/** The required head of a layout: an invalid one cannot be repaired and the layout is left out. */
export function validDeviceLayoutHead(layout: unknown): layout is DeviceLayout {
  const l = layout as DeviceLayout;
  return !!l && typeof l === "object" && text(l.id, 64) && text(l.name, 60)
    && (l.form === "phone" || l.form === "tablet") && (l.mode === "auto" || l.mode === "custom");
}

/** The optional fields of a layout that are present but wrong (they are dropped on load, `hidden` becomes empty). */
export function invalidDeviceLayoutFields(layout: DeviceLayout): (keyof DeviceLayout)[] {
  const bad: (keyof DeviceLayout)[] = [];
  const ids = (v: unknown) => Array.isArray(v) && v.length <= 1000 && v.every((id) => text(id, 64));
  if (!ids(layout.hidden)) bad.push("hidden");
  if (layout.seenPanelWidgets !== undefined && !ids(layout.seenPanelWidgets)) bad.push("seenPanelWidgets");
  if (layout.widened !== undefined && !validWidened(layout.widened)) bad.push("widened");
  if (layout.fontScale !== undefined && !finite(layout.fontScale, minFontScale, maxFontScale)) bad.push("fontScale");
  if (layout.orientation !== undefined && !orientations.includes(layout.orientation)) bad.push("orientation");
  if (layout.columns !== undefined && layout.columns !== 6 && layout.columns !== 12 && layout.columns !== 24) bad.push("columns");
  if (layout.autoViews !== undefined && typeof layout.autoViews !== "boolean") bad.push("autoViews");
  if (layout.gamingHardware !== undefined && !["graph", "bars", "numbers"].includes(layout.gamingHardware)) bad.push("gamingHardware");
  if (layout.startPage !== undefined && !(Number.isInteger(layout.startPage) && finite(layout.startPage, 0, maxDeviceLayoutPages - 1))) bad.push("startPage");
  if (layout.controlMode !== undefined && !(controlModes as readonly unknown[]).includes(layout.controlMode)) bad.push("controlMode");
  if (layout.island !== undefined && !(islandModes as readonly unknown[]).includes(layout.island)) bad.push("island");
  const s = layout.standby;
  // The saver's design and info lines (0.34): a design name of a newer version stays (the device falls back to the plain
  // time, remote/Standby.tsx cleanStandby), so the layout keeps its other standby choices.
  const flag = (v: unknown) => v === undefined || typeof v === "boolean";
  if (s !== undefined && !(s && typeof s === "object" && typeof s.dimNight === "boolean" && typeof s.shift === "boolean"
    && savers.includes(s.saver) && finite(s.saverMinutes, 1, 720)
    && (s.clockDesign === undefined || (typeof s.clockDesign === "string" && /^[a-z]{1,24}$/.test(s.clockDesign)))
    && flag(s.infoDate) && flag(s.infoWeather) && flag(s.infoCalendar))) bad.push("standby");
  return bad;
}
