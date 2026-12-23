// A theme with a season (themePacks.ts: "Weihnachtsabend", 1 December to 6 January) goes by itself once that is over, and what was
// there before comes back: the look, and the theme of each view that used it. The profile keeps that (settings.beforeSeason) from
// the moment the person chooses such a theme or its picture. Pure functions; DeckContext runs them: `remembering` with every
// change, `endSeason` at the start, with every other profile that comes in and while the app runs.
import { t } from "./i18n";
import { available, packById, seasonal } from "./themePacks";
import { bringBack, currentValues, findTheme, packValues, validThemeValues } from "./themes";
import { modes, type Mode, type Profile, type ThemeValues } from "./types";

type Settings = Profile["settings"];
/** The look of the theme with this id; empty without one, so nothing of a season. */
const lookOf = (s: Settings, id: string | undefined): Partial<ThemeValues> => findTheme(s, id)?.values ?? {};

/** A change that also remembers what was there before when it brings a theme with a season. Only then: the other brightness, the
 * same theme once more, or its picture first and the theme later all keep what was there before the first of them. */
export const remembering = (change: (profile: Profile) => void) => (profile: Profile) => {
  const was = profile.settings, look = currentValues(was);
  const views = modes.filter((view) => !seasonal(lookOf(was, was.modeThemes?.[view]))).map((view) => [view, was.modeThemes?.[view] ?? ""] as const);
  change(profile);
  const s = profile.settings, now = views.filter(([view]) => seasonal(lookOf(s, s.modeThemes?.[view])));
  if (seasonal(s) && !seasonal(look)) s.beforeSeason = { ...s.beforeSeason, look };
  if (now.length) s.beforeSeason = { ...s.beforeSeason, views: { ...s.beforeSeason?.views, ...Object.fromEntries(now) } };
};

/** Keeps of what is remembered only what is valid and still counts, for the profile's check: the look while the app shows a theme
 * with a season, a view's theme while that view does. The rest goes, so also once the person chose something else. */
export function tidyBeforeSeason(s: Settings) {
  if (!("beforeSeason" in s)) return;
  const kept = s.beforeSeason as { look?: unknown; views?: object } | null | undefined;
  delete s.beforeSeason;
  const look = seasonal(s) && validThemeValues(kept?.look) && !seasonal(kept.look) && kept.look;
  const views = Object.entries(kept?.views ?? {}).filter(([view, id]) =>
    seasonal(lookOf(s, s.modeThemes?.[view as Mode])) && (id === "" || (!!findTheme(s, id) && !seasonal(lookOf(s, id)))));
  if (look || views.length) s.beforeSeason = { ...(look && { look }), ...(views.length > 0 && { views: Object.fromEntries(views) }) };
}

/** What belongs to a theme that is not there `now`: the style, its scene as the motif (also under a picture of the person's own),
 * the views with such a theme. Undefined: nothing. */
function gone(s: Settings, now?: Date) {
  const style = !available({ style: s.style }, now), motif = !available({ background: s.background }, now);
  const views = modes.filter((view) => !available(lookOf(s, s.modeThemes?.[view]), now));
  return style || motif || views.length ? { style, motif, views } : undefined;
}

/** Takes away what is not there any more and brings back what was there before: the whole look, in the brightness of now and with
 * the personal preferences of now (Ember without one); only the background where only that was the season's (the theme's own
 * without one); each view's theme, or none. True when something changed; a second run finds nothing. */
export function endSeason({ settings: s }: Profile, now?: Date): boolean {
  const over = gone(s, now);
  if (!over) return false;
  tidyBeforeSeason(s);
  const { look, views } = s.beforeSeason ?? {};
  // (Another theme that came with the picture since then is no reason to keep it: the look from before is a whole one.)
  if (over.style || (over.motif && look && look.style !== (s.style ?? "ember"))) bringBack(s, look ?? packValues(packById("ember")));
  else if (over.motif && look) {
    const { background, backgroundMedia, backgroundBrightness, backgroundTint, backgroundDim, backgroundBlur } = look;
    Object.assign(s, { background, backgroundMedia, backgroundBrightness, backgroundTint, backgroundDim, backgroundBlur });
  }
  if (!available({ background: s.background }, now)) s.background = packById(s.style).scene;
  for (const view of over.views) {
    if (views?.[view]) s.modeThemes![view] = views[view];
    else delete s.modeThemes![view];
  }
  tidyBeforeSeason(s);
  return true;
}

/** What the person reads when that happens; "" when nothing of it was to be seen, undefined when there is nothing to end. */
export function seasonNews({ settings: s }: Profile, now?: Date): string | undefined {
  const over = gone(s, now);
  if (!over) return undefined;
  if (!over.views.length && available(s, now)) return "";
  const pause = t("Das Weihnachts-Theme ist bis zum 1. Dezember in der Pause.");
  return s.beforeSeason ? `${pause} ${t("Dein vorheriges Design ist wieder da.")}` : pause;
}
