// OLED protection on the deck: when the fallback notice is needed, and when Standby may start the protection by itself.
import { defaultControlTiles, type Mode, type Monitor, type Profile, type Snapshot, type Widget } from "./types";
import { allPages } from "./deviceLayouts";
import { activeModes, idleStandby, modeRules } from "./modes";

/** Where OLED protection goes when started without a tile (hotkey, Standby): the first OLED tile's monitor, otherwise
 * the only monitor besides the dashboard. The tile also brings its emergency key. */
export function oledTarget(profile: Profile, snapshot: Pick<Snapshot, "monitors" | "dashboardDeviceName">): { target?: Monitor; tile?: Widget } {
  const tile = allPages(profile).flatMap((pg) => pg.widgets).find((w) => w.kind === "oled");
  const eligible = snapshot.monitors.filter((m) => m.deviceName !== snapshot.dashboardDeviceName);
  const target = tile?.config.monitorId ? eligible.find((m) => m.id === tile.config.monitorId) : eligible.length === 1 ? eligible[0] : undefined;
  return { target, tile };
}

/** A widget on the page that can end OLED protection itself: the OLED tile, or PC controls that include it. */
export function hasOledControl(widgets: Widget[]): boolean {
  return widgets.some((w) => w.kind === "oled" || (w.kind === "controls" && (w.config.controlTiles ?? defaultControlTiles).includes("oled")));
}

/**
 * The notice "OLED-Schutz aktiv … OLED-Schutz beenden" above the menu bar is only the way back when nothing else on the
 * screen offers one: not while editing or while a dialog or the settings are open (it must not cover them), and not
 * when the visible page already has an OLED tile. Gaming (quick tiles shown) and the Standby page "Klassisch" always show one; a
 * Standby page of widgets (0.34, `standbyDesigned`) only when they include one, else its way back keeps the button (StandbyFoot).
 */
export function oledNoticeVisible(o: { active: boolean; editing: boolean; overlayOpen: boolean; mode: Mode; widgets: Widget[]; gamingQuick: boolean; standbyDesigned?: boolean }): boolean {
  if (!o.active || o.editing || o.overlayOpen) return false;
  if (o.mode === "standby") return !!o.standbyDesigned && !hasOledControl(o.widgets);
  if (o.mode === "gaming") return !o.gamingQuick;
  if (o.mode !== "standard") return true;
  return !hasOledControl(o.widgets);
}

/** Windows reports a full-screen game, a presentation or another app that wants no interruptions. */
const busyStates = new Set(["busy", "fullscreen", "presentation"]);

/**
 * Standby option "Auch OLED-Schutz einschalten": the black-out may start only while really nothing happens. Idle input
 * alone is not enough (watching a video touches nothing), so it also waits while music or a video plays, while a game
 * or another full-screen app runs, and while the Gaming, Media or Discord view would apply.
 */
export function standbyOledAllowed(mode: Mode, snapshot: Snapshot, settings: Profile["settings"]): boolean {
  const rules = modeRules(settings);
  if (!settings.autoMode || !rules.standbyOled || mode !== "standby" || snapshot.oledActive) return false;
  const active = activeModes(snapshot, settings);
  // Standby picked by hand or by its own programs or time window: only the idle time starts the black-out.
  if (!idleStandby(snapshot, settings)) return false;
  if (active.gaming || active.media || active.discord || snapshot.game) return false;
  if (snapshot.media?.playing || snapshot.audio?.sessions.some((s) => s.playing)) return false;
  return !busyStates.has(snapshot.activity?.attention ?? "");
}
