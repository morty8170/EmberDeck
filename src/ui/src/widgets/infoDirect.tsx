// Direct controls of the reading widgets on a phone or tablet (lane L9i2, "Das Ding selbst ist der Knopf", rules 1 and 2
// of widgets/direct/README.md): the agents' status, the usage limits, the clock and the picture frame. Nothing here acts on
// the PC – a tap shows more. (News and prices: NewsDirect.tsx, MarketsDirect.tsx.)
//
// - Cards (OpenDetails): one invisible button over the card (its name says what opens), a tap shows the details sheet –
//   the clock with seconds, date and calendar week; an agent's counts and limits. (The limits' card: LimitsCard.tsx.)
//   The card's own look stays.
// - The picture frame (PhotoOpen): tap = the picture large in a sheet, swipe sideways = next/previous picture (the frame's
//   own arrows stay as the accessible way).
//
// Loaded lazily (lazyPart in each widget) only where a widget shows its direct variant, so the PC's panel never loads
// this file. The widgets decide with useControlStyle (widgets/direct/controlStyle.ts).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Clock3, Images } from "lucide-react";
import { agentIcon } from "../development/icons";
import { useProfile, useSnapshot } from "../DeckContext";
import { limitsFreshness, limitWindows } from "../agentLimits";
import { zoneOffset } from "../featureConfig";
import { locale, t } from "../i18n";
import type { Widget } from "../types";
import { RateLimit } from "./RateLimit";
import { useDirectGesture } from "./direct/useDirectGesture";
import { WidgetSheet } from "./sheet/WidgetSheet";
import { calendarWeek, timeText, zoneName } from "../clock/clockTime";
import { useHour12 } from "../clock/useHour12";
import "./infoDirect.css";

/* ------------------------------------------- the card's own button ------------------------------------------- */

/** One invisible button over the card (infoDirect.css .info-open; its name says what opens) and the sheet it opens. */
export function OpenDetails({ label, title, subtitle, icon, here = true, children }: { label: string; title: string; subtitle?: string; icon?: ReactNode;
  /** The card has the button now. An open sheet stays when it goes (a turned device whose card became larger). */
  here?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return <>
    {(here || open) && <button ref={button} type="button" className="info-open" aria-label={label} title={label} onClick={() => setOpen(true)} />}
    {open && <WidgetSheet title={title} subtitle={subtitle} icon={icon} returnFocus={button} onClose={() => setOpen(false)}>{children}</WidgetSheet>}
  </>;
}

/* ------------------------------------------------ agents ------------------------------------------------ */

type Provider = "codex" | "claude";
/** An agent's limits as the device gets them (status and counts, no sessions): both windows with reset and forecast. */
export function AgentLimits({ provider }: { provider: Provider }) {
  const state = useSnapshot((s) => s[provider]);
  const fresh = limitsFreshness(provider, state.limitsAt, useHour12());
  return <div className="info-detail-limits">
    {limitWindows(provider, state).map(({ key, window, label }) => <RateLimit key={key} window={window} at={state.limitsAt} label={label} />)}
    {fresh.stale && fresh.at && <small className="limits-age">{t("Stand {time}", { time: fresh.at })}</small>}
  </div>;
}

/** The agent's status card: a tap shows its counts and its usage limits. Approvals keep their own card (DeviceApprovals). */
export function AgentOpen({ provider, name, status, counts, here }: { here?: boolean; provider: Provider; name: string; status: string; counts: { sessions: number; active: number; waiting: number } }) {
  const Sign = agentIcon[provider];
  return <OpenDetails here={here} label={t("{name} – Details", { name })} title={name} subtitle={status} icon={<Sign size={20} />}>
    <div className="info-detail">
      <dl className="info-detail-facts">
        <div><dt>{t("Sitzungen")}</dt><dd>{counts.sessions}</dd></div>
        <div><dt>{t("Aktiv")}</dt><dd>{counts.active}</dd></div>
        <div data-waiting={counts.waiting > 0 || undefined}><dt>{t("Warten auf dich")}</dt><dd>{counts.waiting}</dd></div>
      </dl>
      <h3 className="info-detail-heading">{t("Nutzungslimits")}</h3>
      <AgentLimits provider={provider} />
    </div>
  </OpenDetails>;
}

/* ------------------------------------------------ clock ------------------------------------------------ */

// The ISO calendar week lives with the clock designs (clock/clockTime.ts); kept here for the details below.
export { calendarWeek } from "../clock/clockTime";

const zoneNameOf = (widget: Widget) => zoneName(widget.config.timeZone, widget.config.zoneLabel);

function ClockDetails({ widget }: { widget: Widget }) {
  const settings = useProfile().settings;
  // The clock's own 12/24 h choice (0.34), else the settings'.
  const hour12 = widget.config.clockHours ? widget.config.clockHours === "12" : settings.clock24 === false;
  const zone = widget.config.timeZone;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 1000); return () => window.clearInterval(timer); }, []);
  const offset = zoneOffset(zone, now);
  const places = widget.config.clockDesign === "world" ? widget.config.clockZones ?? [] : [];
  return <div className="info-detail">
    <strong className="info-detail-big">{timeText(now, zone, hour12, true)}</strong>
    <p className="info-detail-text">{now.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: zone })}</p>
    <dl className="info-detail-facts">
      <div><dt>{t("Kalenderwoche")}</dt><dd>{calendarWeek(now, zone)}</dd></div>
      {zone && <div><dt>{t("Zeitzone")}</dt><dd>{offset ? `${zone} (${offset})` : zone}</dd></div>}
      {/* The world clock's further places, each with its time. */}
      {places.map((place) => <div key={place.zone}><dt>{zoneName(place.zone, place.label)}</dt>
        <dd>{timeText(now, place.zone, hour12)}{zoneOffset(place.zone, now) && ` (${zoneOffset(place.zone, now)})`}</dd></div>)}
    </dl>
  </div>;
}

/** The clock: a tap shows the time with seconds, the whole date, the calendar week and the time zone. */
export function ClockOpen({ widget }: { widget: Widget }) {
  const name = zoneNameOf(widget);
  return <OpenDetails label={name ? t("Uhr {zone} – Details", { zone: name }) : t("Uhr – Details")} title={name || t("Uhr")} icon={<Clock3 size={20} />}>
    <ClockDetails widget={widget} />
  </OpenDetails>;
}

/* ------------------------------------------------ pictures ------------------------------------------------ */

export interface PictureShown { url: string; name: string; date?: number }
/** The picture frame's picture: tap = large in a sheet (the picture of that moment, the slideshow goes on behind it),
 * swipe sideways = next/previous (the frame's arrows stay the accessible way). */
export function PhotoOpen({ picture, index, total, onStep }: { picture: PictureShown; index: number; total: number; onStep: (by: 1 | -1) => void }) {
  const [open, setOpen] = useState<{ picture: PictureShown; index: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const label = t("Bild „{name}“ groß zeigen", { name: picture.name });
  const g = useDirectGesture({ onTap: () => setOpen({ picture, index }), onSwipe: total > 1 ? onStep : undefined, label });
  const when = (ms?: number) => ms && ms > 0 ? new Date(ms).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" }) : "";
  return <>
    <button ref={button} className="info-open photo-open" title={label} {...g.surface} {...g.button} />
    {open && <WidgetSheet title={open.picture.name} icon={<Images size={20} />} returnFocus={button} onClose={() => setOpen(null)}
      subtitle={[when(open.picture.date), total > 1 ? t("Bild {i} von {n}", { i: open.index + 1, n: total }) : ""].filter(Boolean).join(" · ") || undefined}>
      <img className="info-detail-picture photo-detail" src={open.picture.url} alt={open.picture.name} draggable={false} />
    </WidgetSheet>}
  </>;
}
