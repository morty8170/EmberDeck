// The automatic views (Gaming, Medien, Development, Discord Stream, Standby) on a phone or tablet. The PC's view pages
// are built for the panel: they start games, open the PC's panels and dialogs, join Discord channels and read agent
// sessions. A device gets the same topics as cards of pseudo widgets instead, each through the widget gate like a widget
// on Start (remote/RemoteWidgets.tsx): its data area decides, PC-only cards (OLED protection) are calm placeholders, the
// agents show status and counts, Discord who is in the call with the full mixer beside it (every running app, not only
// the overall volume). Nothing here reaches a PC-only action. The PC knows these cards by id, kind and settings
// (RemoteDashboard.Views.cs; deviceViewsOnPc.test.tsx compares): a card that names itself in a command and does not stand
// there is refused, whatever the device may do.
import { useProfile } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { GlassSurface } from "../GlassSurface";
import { WidgetBoundary } from "../ErrorBoundary";
import { t } from "../i18n";
import { mixerSelection } from "../mixer";
import { widgetCatalog } from "../profile";
import type { Mode, Widget, WidgetKind } from "../types";
import { WidgetContent, WidgetIcon } from "../widgets";
import { WidgetFrame } from "../widgetContext";

const card = (id: string, kind: WidgetKind, config: Widget["config"] = {}): Widget => ({ id: `view-${id}`, kind, x: 0, y: 0, w: 4, h: 3, config });

/** The cards of each view on a device. */
export const deviceViewCards: Record<Exclude<Mode, "standard">, readonly Widget[]> = {
  gaming: [card("game", "game"), card("sensors", "sensors", { display: "graph" }), card("network", "network"), card("mic", "micmute"), card("oled", "oled")],
  media: [card("media", "media"), card("mixer", "mixer"), card("audio", "audiodevices")],
  development: [card("codex", "agents", { agent: "codex" }), card("claude", "agents", { agent: "claude" })],
  discord: [card("discord", "discord"), card("mixer", "mixer")],
  standby: [card("clock", "clock", { showDate: true }), card("weather", "weather"), card("calendar", "calendar"), card("oled", "oled")],
};

const labelOf = (widget: Widget) => widget.kind === "agents"
  ? (widget.config.agent === "claude" ? "Claude Code" : "Codex")
  : t(widgetCatalog[widget.kind].name);

export function DeviceModePage({ mode, gamingHardware }: { mode: Mode; gamingHardware?: Widget["config"]["display"] }) {
  const cards = mode === "standard" ? [] : deviceViewCards[mode];
  const override = gamingHardware === "bars" || gamingHardware === "numbers" ? gamingHardware : undefined;
  // The mixer of a view shows the programs chosen on the device's own mixer card, if it has one.
  const profile = useProfile(), mixer = mixerSelection(allPages(profile).flatMap((page) => page.widgets), [], null)?.config;
  const configured = cards.map((widget) => widget.kind === "sensors" && override ? { ...widget, config: { ...widget.config, display: override } }
    : widget.kind === "mixer" && mixer ? { ...widget, config: { mixerMode: mixer.mixerMode, mixerPinned: mixer.mixerPinned, mixerHidden: mixer.mixerHidden } } : widget);
  return <div className={`mode-page device-view device-view-${mode}`}>
    {configured.map((widget) => <GlassSurface key={widget.id} className="widget mode-card device-view-card" role="region" aria-label={labelOf(widget)} data-widget-kind={widget.kind}>
      <span className="widget-heading device-view-heading"><WidgetIcon kind={widget.kind} /><span className="widget-heading-text">{labelOf(widget)}</span></span>
      <div className="widget-body mode-card-body">
        <WidgetBoundary><WidgetFrame widget={widget}><WidgetContent widget={widget} /></WidgetFrame></WidgetBoundary>
      </div>
    </GlassSurface>)}
  </div>;
}
