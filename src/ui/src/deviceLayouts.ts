// Phone and tablet layouts of a profile (profile.deviceLayouts, at most 8). One place decides what such a layout shows,
// for the phone interface and the preview alike. "auto" follows the panel's Start dashboard (minus the hidden widgets),
// so a widget added on the PC appears there by itself; "custom" has its own pages, built from the same Page and Widget
// shapes and checked like the panel's pages (profile.ts). The portrait arrangement stays portraitLayout (portrait.ts):
// it happens where the grid is drawn; this file only returns pages.
import { modes, type DeviceLayout, type Page, type Profile, type Widget } from "./types";
// Ids without crypto.randomUUID (it is missing on a phone's page over plain HTTP).
import { newId } from "./ids";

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
  return shown.length ? shown : pages.slice(0, 1);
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
  const s = layout.standby;
  if (s !== undefined && !(s && typeof s === "object" && typeof s.dimNight === "boolean" && typeof s.shift === "boolean"
    && savers.includes(s.saver) && finite(s.saverMinutes, 1, 720))) bad.push("standby");
  return bad;
}
