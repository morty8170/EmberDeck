// Standby templates (0.34): the pages the Standby view can start from, built from real widgets in the fine raster
// (24 × 12, portrait 12 × 24). A part that needs an optional integration is left out when it is not set up (the next
// appointment without a Home Assistant calendar, the weather without a place), unless the template is about it ("Uhr +
// Wetter" keeps its weather card, which then says how to set it up): nothing is ever invented. "Klassisch" is a fixed
// page (OneThing.tsx); `classicPage` has the same parts as widgets, the start of "Anpassen" from there.
// Pure apart from new ids, so the settings, App and the tests share it.
import { allPages } from "../deviceLayouts";
import { fineUnit } from "../gridUnit";
import { localize, msg, t } from "../i18n";
import { newWidget, uid } from "../profile";
import type { Page, PageOptions, Profile, Snapshot, Widget, WidgetConfig, WidgetKind } from "../types";
import type { PhotoSource } from "../featureConfig";
import { defaultStandbyBackground, standbyTemplateIds, standbyTemplateLooks, type StandbyDesign, type StandbyTemplateId } from "./standbyDesign";

export { standbyTemplateIds };

/** Names and one line for the template picker. */
export const standbyTemplateInfo: Record<StandbyTemplateId, { name: string; detail: string }> = {
  classic: { name: msg("Klassisch"), detail: msg("Eine Sache ganz groß: meist die Uhr, sonst was gerade ansteht oder wer auf dich wartet.") },
  nightstand: { name: msg("Nachttisch"), detail: msg("Große Uhr mit Datum, dazu Wetter und der nächste Termin.") },
  clockWeather: { name: msg("Uhr + Wetter"), detail: msg("Ruhig und groß: die Zeit und das Wetter.") },
  infoWall: { name: msg("Info-Wand"), detail: msg("Uhr, Wetter, Termine, Musik und Hardware auf einen Blick.") },
  minimalOled: { name: msg("Minimal OLED"), detail: msg("Kontur-Uhr auf Schwarz, die langsam wandert.") },
  photoFrame: { name: msg("Fotorahmen"), detail: msg("Deine Fotos als Diashow mit kleiner Uhr.") },
};
for (const entry of Object.values(standbyTemplateInfo)) localize(entry, ["name", "detail"]);

/** What a template can build on right now: a weather place, and a Home Assistant calendar for the next appointment. */
export interface StandbyCaps { weather: boolean; calendar: boolean }
export const standbyCapKeys = ["haStatus", "haControls"] as const;
export function standbyCaps(snapshot: Pick<Snapshot, (typeof standbyCapKeys)[number]>, settings: Pick<Profile["settings"], "weather">): StandbyCaps {
  return {
    weather: !!settings.weather?.enabled,
    calendar: snapshot.haStatus === "Verbunden" && (snapshot.haControls ?? []).some((c) => c.domain === "calendar"),
  };
}

type Place = { x: number; y: number; w: number; h: number };
/** One widget of a template: its landscape place (24 × 12) and, where the automatic portrait arrangement would leave
 * room unused, its own portrait place (12 × 24). */
interface Slot { kind: WidgetKind; land: Place; portrait?: Place; config?: WidgetConfig }
const at = (x: number, y: number, w: number, h: number): Place => ({ x, y, w, h });
/** The big clock of a template that is about it: frameless and without a title row, the figures stand on the background
 * (calm, and dark on an OLED screen). The other widgets keep the card of the theme: on the Standby's own background a
 * calm, dark one with a quiet rim (standbyStage.css), on the theme's background the theme's own. */
const bare: WidgetConfig = { cardStyle: "clear", hideTitle: true };
const untitled: WidgetConfig = { hideTitle: true };

/** Klassisch as widgets: the big clock on the left, weather, appointments and status beside it (its four switches decide
 * the same parts). The status card is the notifications widget here. */
function classicSlots(o: PageOptions): Slot[] {
  const rows: Slot[][] = [];
  if (o.standbyWeather ?? true) rows.push([{ kind: "weather", land: at(14, 0, 10, 0), config: { hideTitle: true } }]);
  if (o.standbyCalendar ?? true) rows.push([{ kind: "calendar", land: at(14, 0, 10, 0), config: { hideTitle: true } }]);
  rows.push((o.standbyStatus ?? true)
    ? [{ kind: "notifications", land: at(14, 0, 6, 0) }, { kind: "oled", land: at(20, 0, 4, 0) }]
    : [{ kind: "oled", land: at(14, 0, 10, 0) }]);
  const height = 12 / rows.length;
  return [
    { kind: "clock", land: at(0, 0, 14, 12), config: { showDate: true, showSeconds: o.standbySeconds ?? false, hideTitle: true } },
    ...rows.flatMap((row, index) => row.map((slot) => ({ ...slot, land: { ...slot.land, y: index * height, h: height } }))),
  ];
}

function nightstandSlots(caps: StandbyCaps): Slot[] {
  const clock = (land: Place, portrait: Place): Slot => ({ kind: "clock", land, portrait, config: { ...bare, clockDesign: "minimal", showDate: true } });
  const weather = (land: Place, portrait: Place): Slot => ({ kind: "weather", land, portrait, config: { ...untitled } });
  const calendar = (land: Place, portrait: Place): Slot => ({ kind: "calendar", land, portrait, config: { ...untitled } });
  if (caps.weather && caps.calendar) return [clock(at(0, 0, 24, 7), at(0, 0, 12, 14)), weather(at(0, 7, 9, 5), at(0, 14, 12, 5)), calendar(at(9, 7, 15, 5), at(0, 19, 12, 5))];
  if (caps.weather) return [clock(at(0, 0, 24, 7), at(0, 0, 12, 16)), weather(at(6, 7, 12, 5), at(0, 16, 12, 8))];
  if (caps.calendar) return [clock(at(0, 0, 24, 7), at(0, 0, 12, 16)), calendar(at(5, 7, 14, 5), at(0, 16, 12, 8))];
  return [clock(at(0, 0, 24, 12), at(0, 0, 12, 24))];
}

/** A flip clock without a card (its digits are cards of their own) beside the weather on its card, both large; the
 * weather card stays without a place: it is half of this template and says how to choose one. */
const clockWeatherSlots = (): Slot[] => [
  { kind: "clock", land: at(0, 0, 14, 12), portrait: at(0, 0, 12, 12), config: { ...bare, clockDesign: "flip", showDate: true } },
  { kind: "weather", land: at(14, 3, 10, 6), portrait: at(0, 13, 12, 9), config: { ...untitled } },
];

/** Top row: clock, weather and appointments where they can show something; below music and the hardware. */
function infoWallSlots(caps: StandbyCaps): Slot[] {
  const top: { kind: WidgetKind; config?: WidgetConfig }[] = [{ kind: "clock", config: { showDate: true, hideTitle: true } }];
  if (caps.weather) top.push({ kind: "weather" });
  if (caps.calendar) top.push({ kind: "calendar" });
  const widths = top.length === 3 ? [8, 8, 8] : top.length === 2 ? [10, 14] : [24];
  let x = 0;
  return [
    ...top.map((slot, i) => { const land = at(x, 0, widths[i], 6); x += widths[i]; return { ...slot, land }; }),
    { kind: "media", land: at(0, 6, 12, 6) },
    { kind: "sensors", land: at(12, 6, 12, 6), config: { display: "graph" } },
  ];
}

/** An outline clock in the middle of black, room around it for the drift. */
const minimalOledSlots = (): Slot[] => [
  { kind: "clock", land: at(4, 2, 16, 8), portrait: at(1, 7, 10, 10), config: { ...bare, clockDesign: "outline", showDate: true, clockDateStyle: "short" } },
];

/** The photos are the background (settings.standby.photoSource); a small clock on its card in the lower left corner
 * (on photos a dark card that blurs the picture behind it), in the bold digits that stay readable on any picture. */
const photoFrameSlots = (): Slot[] => [
  { kind: "clock", land: at(0, 9, 7, 3), portrait: at(0, 20, 8, 4), config: { showDate: true, clockDateStyle: "short", hideTitle: true } },
];

function slotsOf(id: StandbyTemplateId, caps: StandbyCaps, options: PageOptions): Slot[] {
  switch (id) {
    case "classic": return classicSlots(options);
    case "nightstand": return nightstandSlots(caps);
    case "clockWeather": return clockWeatherSlots();
    case "infoWall": return infoWallSlots(caps);
    case "minimalOled": return minimalOledSlots();
    case "photoFrame": return photoFrameSlots();
  }
}

const widgetOf = (slot: Slot): Widget => ({
  ...newWidget(slot.kind, slot.land.x, slot.land.y, fineUnit), ...slot.land,
  ...(slot.portrait ? { portrait: { ...slot.portrait } } : {}),
  config: structuredClone(slot.config ?? {}),
});

/** The page of a template with fresh ids (one fine page, named "Standby"). "Klassisch" gives its widget version. */
export function templatePage(id: StandbyTemplateId, caps: StandbyCaps, options: PageOptions = {}): Page {
  return { id: uid(), name: t("Standby"), widgets: slotsOf(id, caps, options).map(widgetOf), fine: true };
}
/** Klassisch as an editable page, from the switches of the fixed view (start of "Anpassen" from Klassisch). */
export const classicPage = (options: PageOptions = {}) => templatePage("classic", { weather: true, calendar: true }, options);

/** The pictures of the first picture frame widget with a source, for a photo background that has none yet. */
export function photoSourceInProfile(profile: Profile): PhotoSource | undefined {
  for (const page of allPages(profile)) for (const w of page.widgets) if (w.kind === "photos" && w.config.photoSource) return { ...w.config.photoSource };
  return undefined;
}

/** Chooses a template on a profile being changed (DeckActions.update): its page (except Klassisch, whose fixed view
 * needs none), its background and drift. The photos, their interval and the album cover stay the person's; a photo
 * background without pictures takes those of a picture frame widget when there is one. */
export function applyStandbyTemplate(p: Profile, id: StandbyTemplateId, caps: StandbyCaps) {
  const before = p.settings.standby;
  const look = standbyTemplateLooks[id];
  const next: StandbyDesign = { template: id };
  if (look.background !== defaultStandbyBackground(id)) next.background = look.background;
  const photoSource = before?.photoSource ?? (look.background === "photo" ? photoSourceInProfile(p) : undefined);
  if (photoSource) next.photoSource = photoSource;
  if (before?.photoSeconds !== undefined) next.photoSeconds = before.photoSeconds;
  if (before?.cover) next.cover = true;
  if (look.drift) next.drift = true;
  p.settings.standby = next;
  if (id !== "classic") p.layouts.standby = [templatePage(id, caps, p.settings.pages ?? {})];
}
