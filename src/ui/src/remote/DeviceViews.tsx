// The automatic views (Gaming, Medien, Development, Discord Stream, Standby) on a phone or tablet. The PC's view pages
// are built for the panel: they start games, open the PC's panels and dialogs, join Discord channels and read agent
// sessions. A device gets the same topics as cards of pseudo widgets instead, each through the widget gate like a widget
// on Start (remote/RemoteWidgets.tsx): its data area decides, PC-only cards (OLED protection) are calm placeholders, the
// agents show how they are doing with the last hour below them (development/DeviceDevelopment.tsx), Discord who is in the call with
// the full mixer beside it (every running app, not only the overall volume). Standby is one page instead, whose lines are its cards
// (DeviceStandby.tsx): without its data area a line is not there. Gaming is the PC's own picture with this device's data and rights
// (gaming/DeviceGaming.tsx). Nothing here reaches a PC-only action. The PC knows these cards by id, kind and settings
// (RemoteDashboard.Views.cs; deviceViewsOnPc.test.tsx compares): a card that names itself in a command and does not stand
// there is refused, whatever the device may do.
import type { ReactNode } from "react";
import { useProfile } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { GlassSurface } from "../GlassSurface";
import { WidgetBoundary } from "../ErrorBoundary";
import { t } from "../i18n";
import { inCard, lazyPart } from "../lazyPart";
import { mixerSelection } from "../mixer";
import { widgetCatalog } from "../profile";
import { nowhere, type StandbyNav } from "../standby/standbyNav";
import type { Mode, Widget, WidgetKind } from "../types";
import { WidgetContent, WidgetIcon } from "../widgets";
import { WidgetFrame } from "../widgetContext";

/** Gaming is one picture instead of a stack of cards, the same as on the PC with this device's data and rights. */
const DeviceGaming = lazyPart(() => import("../gaming/DeviceGaming").then((m) => m.DeviceGaming), inCard);

const card = (id: string, kind: WidgetKind, config: Widget["config"] = {}): Widget => ({ id: `view-${id}`, kind, x: 0, y: 0, w: 4, h: 3, config });

/** The cards of each view on a device; for Gaming what its page asks the PC for in the name of a card. */
export const deviceViewCards: Record<Exclude<Mode, "standard">, readonly Widget[]> = {
  gaming: [card("game", "game"), card("sensors", "sensors", { display: "graph" }), card("capture", "capture"), card("discord", "discord"), card("friends", "friends"), card("dnd", "dnd"), card("oled", "oled")],
  media: [card("media", "media")],
  development: [card("codex", "agents", { agent: "codex" }), card("claude", "agents", { agent: "claude" }), card("focus", "timer", { timerDnd: true })],
  discord: [card("discord", "discord"), card("mixer", "mixer")],
  standby: [card("clock", "clock", { showDate: true }), card("weather", "weather"), card("calendar", "calendar"), card("notifications", "notifications"), card("oled", "oled")],
};
const DeviceStandby = lazyPart(() => import("./DeviceStandby").then((m) => m.DeviceStandby), { askAgain: true });
const [, weather, calendar, notifications, oled] = deviceViewCards.standby, standbyLines = { weather, calendar, notifications, oled };

const DeviceDevelopment = lazyPart(() => import("../development/DeviceDevelopment").then((m) => m.DeviceDevelopment), { askAgain: true });
/** The view "Discord" is a page of its own, the same as on the PC (discord/DiscordPage.tsx); its call and its mixer stay the cards
 * above for the PC, each through its gate. */
const DeviceDiscordPage = lazyPart(() => import("./DeviceDiscordPage").then((m) => m.DeviceDiscordPage), { askAgain: true });

/** "Medien" is no stack of cards but the player as a whole page. */
const DeviceMedia = lazyPart(() => import("./DeviceMedia").then((m) => m.DeviceMedia), inCard);

const labelOf = (widget: Widget) => widget.kind === "agents"
  ? (widget.config.agent === "claude" ? "Claude Code" : "Codex")
  : t(widgetCatalog[widget.kind].name);

/** One card of a view, through the widget gate; `children`: what it shows in place of the widget's own content. */
export function ViewCard({ widget, label = labelOf(widget), children }: { widget: Widget; label?: string; children?: ReactNode }) {
  return <GlassSurface className="widget mode-card device-view-card" role="region" aria-label={label} data-widget-kind={widget.kind}>
    <span className="widget-heading device-view-heading"><WidgetIcon kind={widget.kind} /><span className="widget-heading-text">{label}</span></span>
    <div className="widget-body mode-card-body">
      <WidgetBoundary><WidgetFrame widget={widget}>{children ?? <WidgetContent widget={widget} />}</WidgetFrame></WidgetBoundary>
    </div>
  </GlassSurface>;
}

export function DeviceModePage({ mode, gamingHardware, nav = nowhere }: { mode: Mode; gamingHardware?: Widget["config"]["display"]; nav?: StandbyNav }) {
  const cards = mode === "standard" ? [] : deviceViewCards[mode];
  // The mixer of a view shows the programs chosen on the device's own mixer card, if it has one.
  const profile = useProfile(), mixer = mixerSelection(allPages(profile).flatMap((page) => page.widgets), [], null)?.config;
  if (mode === "gaming") return <DeviceGaming hardware={gamingHardware} />;
  if (mode === "media") return <div className="mode-page device-view device-view-media"><DeviceMedia widget={cards[0]!} /></div>;
  if (mode === "standby") return <DeviceStandby cards={standbyLines} nav={nav} />;
  const configured = cards.map((widget) => widget.kind === "mixer" && mixer ? { ...widget, config: { mixerMode: mixer.mixerMode, mixerPinned: mixer.mixerPinned, mixerHidden: mixer.mixerHidden } } : widget);
  if (mode === "development") return <DeviceDevelopment />;
  if (mode === "discord") return <DeviceDiscordPage widget={configured[0]} mixer={configured[1]} media={deviceViewCards.media[0]} />;
  return <div className={`mode-page device-view device-view-${mode}`}>{configured.map((widget) => <ViewCard key={widget.id} widget={widget} />)}</div>;
}
