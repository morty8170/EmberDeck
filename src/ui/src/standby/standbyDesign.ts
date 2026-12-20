// Standby (0.34): what the profile keeps about the Standby view besides its page, and its rules. Pure (no React, no
// profile import), so the profile check, the views and the tests share it. The page itself is `layouts.standby` (one
// fine page, 24 × 12), made from a template (standbyTemplates.ts) and changed in the layout editor.
//
// Saved as settings.standby (types.ts), every field optional except the template, so a missing object is exactly the
// view of before 0.34:
//   template      the template the page came from: "classic" (the fixed view of before, its four switches in
//                 settings.pages), one of the designed templates, or "custom" once the page was changed in the editor
//   background    "theme" (missing: the theme's background, as before), "black", "gradient" (from the theme's accent) or
//                 "photo" (a slideshow of photoSource)
//   photoSource   the pictures of the photo background (a host id like the picture frame widget's), photoSeconds the
//                 change interval (missing = 60 s)
//   cover         the album cover, blurred, behind everything while music plays (missing = off)
//   drift         the whole content wanders slowly over the minutes, on top of the pixel shift (missing = off)
// Older versions keep the object as it is (an unknown setting) and show their fixed Standby view; the page they never
// show. A template, background or photo source this version does not know (a newer version's) is repaired when loading:
// the page stays as "custom", the background becomes the theme's.
import { validPhotoSource, type PhotoSource } from "../featureConfig";

export const standbyTemplateIds = ["classic", "nightstand", "clockWeather", "infoWall", "minimalOled", "photoFrame"] as const;
export type StandbyTemplateId = (typeof standbyTemplateIds)[number];
/** The template, or "custom": the page was changed in the editor after it came from a template. */
export type StandbyTemplate = StandbyTemplateId | "custom";
export const standbyBackgrounds = ["theme", "black", "gradient", "photo"] as const;
export type StandbyBackground = (typeof standbyBackgrounds)[number];
/** Change intervals of the photo background offered in the settings (seconds). */
export const standbyPhotoIntervals = [30, 60, 300, 900] as const;
export const defaultPhotoSeconds = 60;

export interface StandbyDesign {
  template: StandbyTemplate;
  background?: StandbyBackground;
  photoSource?: PhotoSource;
  photoSeconds?: number;
  cover?: boolean;
  drift?: boolean;
}
/** The design with every default filled in. */
export interface StandbyLook {
  template: StandbyTemplate;
  background: StandbyBackground;
  photoSource?: PhotoSource;
  photoSeconds: number;
  cover: boolean;
  drift: boolean;
}

/** The Standby of a profile, defaults filled in: without its own design "Klassisch" on the theme's background. */
export function standbyOf(settings: { standby?: StandbyDesign }): StandbyLook {
  const s = settings.standby;
  return {
    template: s?.template ?? "classic",
    background: s?.background ?? "theme",
    photoSource: s?.photoSource,
    photoSeconds: s?.photoSeconds ?? defaultPhotoSeconds,
    cover: s?.cover ?? false,
    drift: s?.drift ?? false,
  };
}
/** The Standby view shows its page (a template other than "Klassisch", or a page changed in the editor). */
export const standbyDesigned = (settings: { standby?: StandbyDesign }) => standbyOf(settings).template !== "classic";

/** The classes of the Standby page's stage for its background (standbyStage.css): on its own background (black,
 * gradient, photos) the cards that follow the theme get a calm, dark surface with a quiet rim instead of glass. */
export const standbySurface = (background: StandbyBackground) => background === "theme" ? "" : `own-bg bg-${background}`;
/** The Standby background is dark whatever the theme (black, photos: dimmed pictures), so the view and its preview use
 * the theme's dark colors there; the gradient follows the theme's own scheme. */
export const standbyDarkBackground = (background: StandbyBackground) => background === "black" || background === "photo";

/** What choosing a template sets besides its page: the background it is drawn for, the drift, and whether it keeps an
 * OLED screen mostly dark ("OLED-schonend": a black background, a frameless clock and dark, quiet cards). */
export const standbyTemplateLooks: Record<StandbyTemplateId, { background: StandbyBackground; drift: boolean; oled: boolean }> = {
  classic: { background: "theme", drift: false, oled: false },
  nightstand: { background: "black", drift: false, oled: true },
  clockWeather: { background: "gradient", drift: false, oled: false },
  infoWall: { background: "theme", drift: false, oled: false },
  minimalOled: { background: "black", drift: true, oled: true },
  photoFrame: { background: "photo", drift: false, oled: false },
};

const templates: readonly string[] = [...standbyTemplateIds, "custom"];
const seconds = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 10 && v <= 3600;
const flag = (v: unknown) => v === undefined || typeof v === "boolean";

/** The strict check (editing, saving): every known field valid. Fields of a newer version are left alone. */
export function validStandbyDesign(value: unknown): value is StandbyDesign {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const s = value as Record<string, unknown>;
  return typeof s.template === "string" && templates.includes(s.template)
    && (s.background === undefined || (typeof s.background === "string" && (standbyBackgrounds as readonly string[]).includes(s.background)))
    && validPhotoSource(s.photoSource) && (s.photoSeconds === undefined || seconds(s.photoSeconds)) && flag(s.cover) && flag(s.drift);
}

/** Loading: keeps what is valid. A template this version does not know becomes "custom" (its page stays as it is), an
 * unknown background the theme's; a broken photo source or interval goes. Undefined when nothing usable is left. */
export function repairStandbyDesign(value: unknown): StandbyDesign | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const s = { ...(value as Record<string, unknown>) };
  if (typeof s.template !== "string") return undefined;
  if (!templates.includes(s.template)) s.template = "custom";
  if (s.background !== undefined && !(typeof s.background === "string" && (standbyBackgrounds as readonly string[]).includes(s.background))) delete s.background;
  if (!validPhotoSource(s.photoSource)) delete s.photoSource;
  if (s.photoSeconds !== undefined && !seconds(s.photoSeconds)) delete s.photoSeconds;
  for (const key of ["cover", "drift"]) if (!flag(s[key])) delete s[key];
  return s as unknown as StandbyDesign;
}

/** Asked for by the settings ("Anpassen"): App opens the layout editor on the Standby page. */
export const editStandbyEvent = "emberdeck:edit-standby";
