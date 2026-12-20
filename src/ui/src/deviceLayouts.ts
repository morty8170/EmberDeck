// Phone and tablet layouts of a profile (profile.deviceLayouts, at most 8). One place decides what such a layout shows,
// for the phone interface and the preview alike. "auto" follows the panel's Start dashboard (minus the hidden widgets),
// so a widget added on the PC appears there by itself; "custom" has its own pages, built from the same Page and Widget
// shapes and checked like the panel's pages (profile.ts). A phone or tablet never shows a widget smaller than it fits there
// (phoneMinSize, A3): an automatic layout gets its own places on the device, turned and upright, and what no longer fits
// moves to the next page (fitDevicePages); the device centre's editor keeps own layouts at those sizes.
import { modes, type DeviceLayout, type Page, type Profile, type Widget, type WidgetKind } from "./types";
// Ids without crypto.randomUUID (it is missing on a phone's page over plain HTTP).
import { newId } from "./ids";
import { coarseUnit, unitOf, type GridUnit } from "./gridUnit";
import { minSize } from "./profile";
import { portraitLayout, portraitMinRows } from "./portrait";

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
 * but one page always remains); custom: its own pages. The profile is not changed.
 */
export function resolveDeviceLayout(profile: Profile, layout: DeviceLayout): Page[] {
  if (layout.mode === "custom") return layout.pages ?? [];
  const hidden = new Set(layout.hidden);
  const pages = profile.layouts.standard.map((page) => ({ ...page, widgets: page.widgets.filter((w) => !hidden.has(w.id)) }));
  const shown = pages.filter((page) => page.widgets.length);
  return fitDevicePages(shown.length ? shown : pages.slice(0, 1), layout.form, rasterStepOf(profile, layout));
}

// ---- Smallest sizes on a phone or tablet (A3, lane L4) ----

type Form = DeviceLayout["form"];
type Cells = { x: number; y: number; w: number; h: number };
type Size = { w: number; h: number };
/** The smallest size of a kind on a phone or tablet, in coarse cells (turned: 12 × 6, upright: 6 × 12), where it is
 * larger than the catalogue's minimum. Measured with the phone fit test (showcase/phonefit.showcase.ts: the smallest size
 * at which the kind's smallest level shows no finding on every size of that form, as the app and in a browser with its
 * bars, at every text size up to 1.4). A phone turned in a browser has the flattest cells (640 × 300 CSS px: about
 * 53 × 41 px), so its cards need more rows than on a panel; upright and on a tablet the catalogue's minimum mostly does. */
export const phoneMinimums: Readonly<Record<Form, Readonly<Record<"landscape" | "portrait", Partial<Record<WidgetKind, Size>>>>>> = {
  // Measured 2026-12-16, review round (Test-Fit.ps1 -Target phone -MinSizes, de: with the Discord buttons, the Wi-Fi chip,
  // control cut, text hidden to fit and the legibility floor); kinds not named keep the catalogue's minimum.
  phone: {
    landscape: { agents: { w: 6, h: 6 }, audiodevices: { w: 12, h: 4 }, batteries: { w: 2, h: 3 },
      checklist: { w: 3, h: 6 }, clock: { w: 3, h: 6 }, discord: { w: 4, h: 3 }, game: { w: 4, h: 6 },
      homecontrols: { w: 3, h: 3 }, media: { w: 3, h: 5 }, mixer: { w: 3, h: 3 }, network: { w: 3, h: 4 },
      news: { w: 12, h: 2 }, notes: { w: 3, h: 3 }, sensors: { w: 4, h: 5 }, shortcuts: { w: 3, h: 3 },
      volume: { w: 2, h: 3 }, weather: { w: 3, h: 6 } },
    portrait: { agents: { w: 4, h: 6 }, audiodevices: { w: 6, h: 4 }, checklist: { w: 3, h: 5 }, clock: { w: 2, h: 3 },
      discord: { w: 4, h: 3 }, game: { w: 3, h: 5 }, media: { w: 3, h: 4 }, mixer: { w: 3, h: 3 },
      network: { w: 3, h: 3 }, news: { w: 6, h: 2 }, notes: { w: 3, h: 3 }, sensors: { w: 5, h: 2 },
      shortcuts: { w: 3, h: 2 }, volume: { w: 2, h: 3 }, weather: { w: 3, h: 4 } },
  },
  tablet: {
    landscape: { calendar: { w: 3, h: 3 }, news: { w: 3, h: 2 }, weather: { w: 2, h: 3 } },
    portrait: { calendar: { w: 3, h: 3 }, checklist: { w: 2, h: 3 }, shortcuts: { w: 3, h: 2 } },
  },
};

/** The smallest size of `kind` on a device of `form`, upright or turned, in the cells of its page (a fine page counts
 * half cells: every value doubled). Never below the catalogue's minimum (profile.ts minSize), never beyond the raster. */
export function phoneMinSize(kind: WidgetKind, form: Form, portrait: boolean, fine: boolean): Size {
  const base = minSize(kind, coarseUnit);
  const table = phoneMinimums[form][portrait ? "portrait" : "landscape"];
  const own = table[kind] ?? base;
  const cols = portrait ? coarseUnit.portraitCols : coarseUnit.cols, rows = portrait ? coarseUnit.portraitRows : coarseUnit.rows;
  const w = Math.min(cols, Math.max(base.w, own.w)), h = Math.min(rows, Math.max(base.h, own.h));
  return fine ? { w: w * 2, h: h * 2 } : { w, h };
}

/** The form of the layout this phone or tablet page shows (shownDeviceLayout: the device's own layout, in the device
 * centre's preview the edited one) – the same the editor's refusal reads (useDeviceLayoutEditor.ts: layout.form). Without
 * a layout the page's own size decides (600 CSS px on the short side and more: a tablet, remote/device.ts viewportForm). */
export const shownLayoutForm = (profile: Profile): Form =>
  profile.deviceLayouts?.[0]?.form ?? (Math.min(innerWidth, innerHeight) >= 600 ? "tablet" : "phone");

/** The smallest size a card on a phone or tablet page of `form` may be resized to in the editor (Grid.tsx): its smallest
 * size there, but never more than its size now (GridStack would grow it by itself), never below the catalogue's. */
export function deviceMinSize(kind: WidgetKind, unit: GridUnit, portrait: boolean, now: Size, form: Form): Size {
  const phone = phoneMinSize(kind, form, portrait, unit.fine), own = minSize(kind, unit);
  return { w: Math.max(own.w, Math.min(phone.w, now.w)), h: Math.max(own.h, Math.min(phone.h, now.h)) };
}

/** Columns of a coarse page step by two when the device shows it in 6 columns (layoutEdit.ts rasterStep). */
const rasterStepOf = (profile: Profile, layout: DeviceLayout): 1 | 2 => (layout.columns ?? profile.settings.columns) === 6 ? 2 : 1;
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
 * that size, else the first free place at its smallest size there (`compact`: its smallest size right away). */
function landscapePlace(widget: Widget, unit: GridUnit, form: Form, step: number, taken: readonly Cells[], compact = false): Cells | null {
  const min = phoneMinSize(widget.kind, form, false, unit.fine);
  const w = Math.min(unit.cols, roundUp(compact ? min.w : Math.max(widget.w, min.w), step)), h = Math.min(unit.rows, compact ? min.h : Math.max(widget.h, min.h));
  const own = { x: widget.x, y: widget.y, w, h };
  if (own.x % step === 0 && inside(own, unit.cols, unit.rows) && !overlapsAny(own, taken)) return own;
  return freeCells(taken, w, h, unit.cols, unit.rows, step)
    ?? freeCells(taken, Math.min(unit.cols, roundUp(min.w, step)), Math.min(unit.rows, min.h), unit.cols, unit.rows, step);
}
/** Where a widget goes upright: a stored place of its own when it is large enough and free, else half or the whole width
 * (as portrait.ts arranges a page) at its height, down to its smallest size there. */
function portraitPlace(widget: Widget, unit: GridUnit, form: Form, taken: readonly Cells[], compact = false): Cells | null {
  const min = phoneMinSize(widget.kind, form, true, unit.fine);
  const cols = unit.portraitCols, rows = unit.portraitRows;
  const stored = widget.portrait;
  if (!compact && stored && stored.w >= min.w && stored.h >= min.h && inside(stored, cols, rows) && !overlapsAny(stored, taken)) return { ...stored };
  const half = cols / 2;
  const wantW = compact ? min.w : Math.max(min.w, widget.w >= 5 * unit.factor ? cols : half);
  const wantH = compact ? min.h : Math.min(rows, Math.max(min.h, widget.h, (portraitMinRows[widget.kind] ?? 0) * unit.factor));
  for (let w = Math.min(cols, wantW); w >= min.w; w--)
    for (let h = wantH; h >= min.h; h--) {
      const place = freeCells(taken, w, h, cols, rows, 1);
      if (place) return place;
    }
  return null;
}

/**
 * The pages of an automatic layout as a device of `form` shows them: every widget at least its smallest size there
 * (phoneMinSize), turned (its landscape place) and upright (its own portrait place, so the grid never leaves one out).
 * Widgets keep their place where it is free, else take the next free one (at their smallest size when that is all that
 * is left); one that no longer fits its page waits for the next page while the widgets after it still fill this one (in
 * reading order), so no page is left half empty, and nothing is cut off or left out. A page that fits as it is comes
 * back unchanged; its upright places are stored only where portrait.ts would arrange a widget below its smallest size
 * there or leave one out. Never more than twelve pages (maxDeviceLayoutPages, what an own layout may hold: "Anpassen"
 * copies these pages): beyond that a PC page that needs fewer pages with every widget at its smallest size is split that
 * way (one that fits as it is stays as it is), and a PC page that still needs more pages than are left is shown as on the
 * PC: nothing is lost and the copy stays a valid own layout, but its widgets keep their PC sizes there, also below their
 * smallest size on the device, without a note (the grid names only widgets without a place). The pages given are not
 * changed.
 */
export function fitDevicePages(pages: readonly Page[], form: Form, step: 1 | 2 = 1): Page[] {
  const fitted = pages.map((page) => fitDevicePage(page, form, step, false));
  if (fitted.flat().length <= maxDeviceLayoutPages) return fitted.flat();
  const out: Page[] = [];
  // Each PC page keeps at least one page; a page's own split only while the pages after it still have theirs.
  fitted.forEach((own, i) => {
    const compact = own.length > 1 ? fitDevicePage(pages[i], form, step, true) : own;
    const split = compact.length < own.length ? compact : own;
    out.push(...(out.length + split.length + (pages.length - i - 1) <= maxDeviceLayoutPages ? split : [pages[i]]));
  });
  return out;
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

function fitDevicePage(page: Page, form: Form, step: 1 | 2, compact: boolean): Page[] {
  const out: Page[] = [];
  const unit = unitOf(page);
  const columnStep = unit.fine ? 1 : step;
  let rest = [...page.widgets].sort((a, b) => a.y - b.y || a.x - b.x);
  const parts: Widget[][] = [];
  while (rest.length || !parts.length) {
    const part: { widgets: Widget[]; land: Cells[]; port: Cells[] } = { widgets: [], land: [], port: [] };
    const add = (widget: Widget, land: Cells, port: Cells) => { part.land.push(land); part.port.push(port); part.widgets.push({ ...widget, ...land, portrait: port }); };
    const later: Widget[] = [];
    for (const widget of rest) {
      const land = landscapePlace(widget, unit, form, columnStep, part.land, compact);
      const port = land && portraitPlace(widget, unit, form, part.port, compact);
      if (land && port) add(widget, land, port); else later.push(widget);
    }
    // Larger than its raster even alone (cannot happen with the catalogue's sizes): shown at its own place.
    if (!part.widgets.length && later.length) {
      const widget = later.shift()!;
      add(widget, landscapePlace(widget, unit, form, columnStep, [], compact) ?? { x: 0, y: 0, w: Math.min(widget.w, unit.cols), h: Math.min(widget.h, unit.rows) },
        portraitPlace(widget, unit, form, [], compact) ?? { x: 0, y: 0, w: unit.portraitCols, h: Math.min(unit.portraitRows, widget.h) });
    }
    parts.push(part.widgets);
    rest = later;
  }
  // A page that fits as it is keeps its upright places from portrait.ts (where they reach every widget's smallest size;
  // a stored place of its own stays). A page the fitting changed is filled (fillPage), turned and upright: its cards move
  // up and grow into the free cells below and beside them, so no page is left half empty (also a later page, whose cards
  // came with their PC rows; the large turned sizes leave room upright).
  const unchanged = parts.length === 1 && parts[0].every((w) => { const o = page.widgets.find((p) => p.id === w.id)!; return o.x === w.x && o.y === w.y && o.w === w.w && o.h === w.h; });
  const ownPortrait = (widgets: Widget[]): Widget[] => {
    const bare = widgets.map((w) => ({ ...w, portrait: page.widgets.find((o) => o.id === w.id)?.portrait }));
    const places = portraitLayout(bare, unit);
    return bare.every((w) => { const p = places.get(w.id), min = phoneMinSize(w.kind, form, true, unit.fine); return p && p.w >= min.w && p.h >= min.h; }) ? bare : widgets;
  };
  const filled = (widgets: Widget[]): Widget[] => {
    const land = widgets.map(({ x, y, w, h }) => ({ x, y, w, h })), port = widgets.map((w) => ({ ...w.portrait! }));
    fillPage(land, unit.cols, unit.rows, columnStep);
    fillPage(port, unit.portraitCols, unit.portraitRows, 1);
    return widgets.map((w, i) => ({ ...w, ...land[i], portrait: port[i] }));
  };
  parts.forEach((group, index) => {
    // The widgets in the page's own order (the reading order only decided where they go).
    const widgets = unchanged ? ownPortrait(group) : filled(group);
    const placed = page.widgets.flatMap((w) => widgets.filter((p) => p.id === w.id));
    out.push(index === 0 ? { ...page, widgets: placed } : { ...page, id: `${page.id}~${index + 1}`, name: `${page.name} ${index + 1}`, widgets: placed });
  });
  return out;
}

/** Widgets the editor's change made smaller than a device of `form` shows them (turned or upright), with their kind: a
 * resize that stops there is refused (useDeviceLayoutEditor.ts). A widget that was that small already may stay so (an own
 * layout from before these sizes); it only must not shrink further. */
export function shrunkBelowPhoneMin(before: readonly Page[], after: readonly Page[], form: Form): Widget[] {
  const old = new Map(before.flatMap((page) => page.widgets.map((w) => [w.id, w] as const)));
  // Upright places the grid computed (none stored yet): what the frame showed before the change.
  const shownUpright = new Map(before.flatMap((page) => [...portraitLayout(page.widgets, unitOf(page))]));
  const found: Widget[] = [];
  for (const page of after) {
    const unit = unitOf(page);
    for (const widget of page.widgets) {
      const was = old.get(widget.id);
      const land = phoneMinSize(widget.kind, form, false, unit.fine), port = phoneMinSize(widget.kind, form, true, unit.fine);
      const smaller = (now: Size, then: Size | undefined, min: Size) => (now.w < min.w && (!then || now.w < then.w)) || (now.h < min.h && (!then || now.h < then.h));
      if (smaller(widget, was, land) || (widget.portrait && smaller(widget.portrait, was?.portrait ?? shownUpright.get(widget.id), port))) found.push(widget);
    }
  }
  return found;
}

/** An own layout after a change (adding from the library, a copy of a PC widget): widgets that are new in it and smaller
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
 * everything that looks for a widget or a state by id wherever it is. */
export function allPages(profile: Profile): Page[] {
  return [
    ...modes.flatMap((mode) => profile.layouts[mode] ?? []),
    ...(profile.deviceLayouts ?? []).flatMap((layout) => layout.mode === "custom" ? layout.pages ?? [] : []),
  ];
}
/** Every widget of every page (see allPages). */
export const allWidgets = (profile: Profile): Widget[] => allPages(profile).flatMap((page) => page.widgets);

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
/** Whether a device with this layout shows its audio island: its own "on" or "off", else (automatic, missing or unknown:
 * a device's profile is the host's projection, never repaired there) the PC's "Audio-Insel". Without a layout (the
 * panel) the PC's setting alone. */
export const deviceIslandOn = (layout: { island?: unknown } | null | undefined, audioIsland: boolean | undefined): boolean =>
  layout?.island === "on" || (layout?.island !== "off" && audioIsland !== false);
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
  if (layout.fontScale !== undefined && !finite(layout.fontScale, minFontScale, maxFontScale)) bad.push("fontScale");
  if (layout.orientation !== undefined && !orientations.includes(layout.orientation)) bad.push("orientation");
  if (layout.columns !== undefined && layout.columns !== 6 && layout.columns !== 12 && layout.columns !== 24) bad.push("columns");
  if (layout.autoViews !== undefined && typeof layout.autoViews !== "boolean") bad.push("autoViews");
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
