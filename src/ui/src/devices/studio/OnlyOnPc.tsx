// The words below a card's settings beside a phone or tablet: what the same card can be set to on the PC and not here, by the names it has
// there, and what the device does in its own way. Nothing is missing without a word (cardParity.test.tsx compares both for every kind).
import "../../locales/en-capture";
import "../../locales/en-shortcut-editor";
import "../../locales/en-studio-shelf";
import { designHas, designOf } from "../../clock/clockConfig";
import type { DeviceCard } from "../../FeatureSettings";
import { msg, t } from "../../i18n";
import type { Widget, WidgetKind } from "../../types";

/** A device shows an agent's state and counts, no sessions; its prices warn nobody; a picture there is the whole card; no program of
 * the PC is in front there. */
const only: Partial<Record<WidgetKind, string>> = {
  agents: msg("Sitzung anheften"), markets: msg("Kurswarnungen"), photos: msg("Abgerundete Ecken"), shortcuts: msg("Eigene Shortcuts je Programm"),
};
/** Without a title line on a device at any size, unless it shows the PC's controls: the card is its content. */
const untitled: ReadonlySet<WidgetKind> = new Set<WidgetKind>(["agents", "batteries", "capture", "clock", "controls", "discord", "dnd", "limits", "media", "micmute", "network", "oled", "power",
  "sensors", "shortcuts", "storage", "volume", "weather"]);
export const titledThere = (kind: WidgetKind) => !untitled.has(kind);

export function OnlyOnPc({ widget: { kind, config }, device: { buttons, titled } }: { widget: Widget; device: DeviceCard }) {
  const what = [only[kind], kind === "news" && !buttons && msg("Karten oder Ticker statt der Liste"), !titled && msg("Titelzeile ausblenden"), msg("Lang drücken auf die Karte")].filter((name): name is string => !!name);
  const own = kind === "capture" ? t("Einen Bereich oder ein Fenster wählst du mit der Maus am PC.")
    : kind === "clock" && designHas(designOf(config), "font") ? t("Eine Schrift zeigt das Gerät nur, wenn es sie selbst hat.") : "";
  return <p className="muted card-only-pc">{own && `${own} `}{t("Nur bei Karten am PC: {what}.", { what: what.map((name) => t(name)).join(", ") })}</p>;
}
