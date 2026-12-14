// The dashboard and its screen: text size from the window, the minute clock of Standby and the evening profile, the
// panel's brightness per view, OLED protection in Standby and the glass quality measurement. Brightness and OLED
// protection act on the PC's monitors and come only from the panel (hostRole "panel").
import { useEffect, useRef, useState } from "react";
import { call, nativeAvailable } from "../bridge";
import { useDeckActions, useSnapshot, useSnapshotStore } from "../DeckContext";
import { measureGlassQuality } from "../glass";
import { t } from "../i18n";
import { oledTarget, standbyOledAllowed } from "../oled";
import { autoTextScale } from "../profile";
import { hostRole } from "../transport";
import type { Mode, Profile } from "../types";

/** Text grows with the window's pixel size (see autoTextScale); the user's font size multiplies on top. */
export function useTextScale() {
  const [textScale, setTextScale] = useState(() => autoTextScale(window.innerWidth, window.innerHeight));
  useEffect(() => {
    const update = () => setTextScale(autoTextScale(window.innerWidth, window.innerHeight));
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return textScale;
}

/** Minute clock for the Standby pixel shift, the night dimming and the evening profile: renders the caller once a
 * minute while Standby is shown or the evening profile is on, and is set anew whenever the view changes. */
export function useStandbyClock(mode: Mode, evening: boolean) {
  const [tick, setTick] = useState(() => new Date());
  useEffect(() => {
    if (mode !== "standby" && !evening) return;
    setTick(new Date());
    const timer = setInterval(() => setTick(new Date()), 60_000);
    return () => clearInterval(timer);
  }, [mode, evening]);
  return tick;
}

/** Panel brightness per view (DDC/CI), told to the host once when the view, its value or the dashboard's monitor
 * changes. A view without its own value ("Wie vorher") sends null: the host gives back the brightness from before a view
 * with its own value (for example a dark Standby), unless someone changed it meanwhile (ViewBrightness.cs).
 * `onPanel` false (the usage "devices": the window is the device centre on the main monitor): no view sets a brightness
 * there; one set on the panel before is given back once (null). */
export function useViewBrightness(ready: boolean, mode: Mode, viewBrightness: number | undefined, onPanel = true) {
  const { toast } = useDeckActions();
  const brightnessKey = useRef("");
  const dashboardMonitor = useSnapshot((s) => s.monitors.find((m) => m.deviceName === s.dashboardDeviceName)?.id);
  useEffect(() => {
    // The PC's monitor, from the panel only: a phone or the preview never sets it (DDC/CI never acts from a device).
    if (!ready || !dashboardMonitor || !nativeAvailable() || hostRole() !== "panel") return;
    const key = onPanel ? `${mode}:${viewBrightness ?? "before"}:${dashboardMonitor}` : `off:${dashboardMonitor}`;
    if (brightnessKey.current === key) return;
    const nothingSet = brightnessKey.current === "";
    brightnessKey.current = key;
    if (!onPanel && nothingSet) return;
    const value = onPanel ? viewBrightness ?? null : null;
    void call("display.viewBrightness", { id: dashboardMonitor, value })
      .catch(() => { if (value !== null) toast(t("Das Display nimmt keine Helligkeit per DDC/CI an.")); });
  }, [ready, mode, viewBrightness, dashboardMonitor, toast, onPanel]);
}

/** Standby option "Auch OLED-Schutz einschalten": once per standby phase, and only while nothing plays or runs full
 * screen (oled.ts). Any input ends it (exitOnInput), which also ends the idle time and so the standby phase. Checked on
 * every host update without rendering the caller. `onPanel` false (the usage "devices"): never – there is no panel
 * showing Standby, only the device centre on the main monitor. */
export function useStandbyOled(mode: Mode, profile: Profile, onPanel = true) {
  const { run } = useDeckActions();
  const store = useSnapshotStore();
  const standbyOled = useRef(false);
  useEffect(() => {
    // OLED protection covers the PC's monitors: only the panel switches it on, never a phone or the preview.
    if (mode !== "standby" || !onPanel || hostRole() !== "panel") { standbyOled.current = false; return; }
    const check = () => {
      const snapshot = store.get();
      // Only the deck full screen on its panel (no title bar): a copy in a window (a second EmberDeck, window mode) would
      // black out the panel another copy shows.
      if (standbyOled.current || snapshot.titleBar !== false || !standbyOledAllowed(mode, snapshot, profile.settings)) return;
      const { target, tile } = oledTarget(profile, snapshot);
      if (!target) return;
      standbyOled.current = true;
      void run("oled.toggle", { id: target.id, key: tile?.config.hotkey ?? 79, exitOnInput: true });
    };
    check();
    return store.subscribe(check);
  }, [mode, store, profile, run, onPanel]);
}

/** Glass quality (glass.ts): a PC that keeps a low frame rate with the refraction gets simple glass, measured once a
 * few seconds after the start (not with opaque cards, which have no glass to lower). */
export function useGlassQuality(ready: boolean, opaqueCards: boolean) {
  useEffect(() => {
    if (!ready || opaqueCards) return;
    const timer = window.setTimeout(() => void measureGlassQuality(), 6000);
    return () => window.clearTimeout(timer);
  }, [ready, opaqueCards]);
}
