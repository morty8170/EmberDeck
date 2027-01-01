// E24: a phone or tablet that stays on all day. At night (22:00 to 7:00) a dark layer dims the screen (the page cannot
// set the device's brightness), after the layout's minutes without a touch a screen saver covers it (a clock, or plain
// black for OLED screens), and the content shifts by a few pixels every minute against burn-in. A tap wakes the screen;
// it lands on the saver, never on the widget underneath. The PC's own brightness and OLED protection are not touched.
// Since 0.34 the clock saver can show a clock design and info lines (SaverPanel.tsx); without them it is the plain time. From 22
// to 7 it has the ember tones of every Standby place (standby/standbyParts.css).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { clockDesignIds, type ClockDesign } from "../clock/clockConfig";
import { t } from "../i18n";
import { nightDim, standbyShift } from "../shell/display";
import type { DeviceLayout } from "../types";
import { appBridge } from "./appBridge";
import { SaverPanel } from "./SaverPanel";
import { timeOfDay } from "../calendarTime";

/** The app's brightness at night (0…1) and the value that gives the choice back to the system. */
const nightBrightness = 0.15;
const systemBrightness = -1;

export type StandbySettings = NonNullable<DeviceLayout["standby"]>;
/** A layout without its own choice: shift, no night dimming (only when the user switches it on; profile migration 6
 * switched it off once on existing devices), no screen saver. */
export const defaultStandby: StandbySettings = { dimNight: false, saver: "off", saverMinutes: 10, shift: true };
const activity = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

/** Minutes until the screen saver: a finite whole number from 1 to 720 (12 h); anything else the default. */
export const saverMinutesOf = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(720, Math.max(1, Math.round(value))) : defaultStandby.saverMinutes;

/** Clock designs a screen saver offers: every design except the world clock (its places are set per clock widget). */
export const saverDesigns = clockDesignIds.filter((id) => id !== "world");

/** Standby settings as stored on this device (or sent by the PC), each field checked; undefined when it is no object.
 * The saver's design and lines (0.34) are kept only when valid: an unknown design (a newer version's) is the plain time. */
export function cleanStandby(value: unknown): StandbySettings | undefined {
  if (!value || typeof value !== "object") return undefined;
  const v = value as Record<string, unknown>;
  const clean: StandbySettings = {
    dimNight: typeof v.dimNight === "boolean" ? v.dimNight : defaultStandby.dimNight,
    saver: v.saver === "clock" || v.saver === "black" || v.saver === "off" ? v.saver : defaultStandby.saver,
    saverMinutes: saverMinutesOf(v.saverMinutes),
    shift: typeof v.shift === "boolean" ? v.shift : defaultStandby.shift,
  };
  if (typeof v.clockDesign === "string" && (saverDesigns as readonly string[]).includes(v.clockDesign)) clean.clockDesign = v.clockDesign as ClockDesign;
  for (const key of ["infoDate", "infoWeather", "infoCalendar"] as const) if (v[key] === true) clean[key] = true;
  return clean;
}

// The panel's Standby rules (shell/display.ts), applied to every view of a device.
const isNight = (time: Date) => nightDim(time, "standby");
/** A new place every minute, at most a few pixels from the middle. */
function shiftOf(time: Date) {
  const vars = standbyShift(time, "standby") as Record<string, string>;
  return { x: parseFloat(vars["--shift-x"]) || 0, y: parseFloat(vars["--shift-y"]) || 0 };
}

export function Standby({ settings, enabled = true, children }: { settings?: StandbySettings; enabled?: boolean; children: ReactNode }) {
  const s = settings ?? defaultStandby;
  const minutes = saverMinutesOf(s.saverMinutes);
  const [tick, setTick] = useState(() => new Date());
  const [saving, setSaving] = useState(false);
  const saver = useRef<HTMLDivElement>(null);
  // The screen saver takes the focus (a key wakes the screen; nothing under it can be reached meanwhile).
  useEffect(() => { if (saving) saver.current?.focus({ preventScroll: true }); }, [saving]);
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => setTick(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  useEffect(() => {
    if (!enabled || s.saver === "off") { setSaving(false); return; }
    const wait = minutes * 60_000;
    let timer = window.setTimeout(() => setSaving(true), wait);
    const touched = () => { window.clearTimeout(timer); timer = window.setTimeout(() => setSaving(true), wait); };
    for (const name of activity) window.addEventListener(name, touched, { capture: true, passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const name of activity) window.removeEventListener(name, touched, { capture: true });
    };
  }, [enabled, s.saver, minutes]);
  // In the Android app the night dims the screen itself (real brightness, also saving power on OLED); the dark layer is
  // for a browser, which cannot set the device's brightness. The system's brightness comes back by day and on leaving.
  const bridge = useMemo(() => appBridge(), []);
  const dimNow = enabled && s.dimNight && isNight(tick);
  useEffect(() => {
    if (!bridge) return;
    bridge.setBrightness(dimNow ? nightBrightness : systemBrightness);
    return () => bridge.setBrightness(systemBrightness);
  }, [bridge, dimNow]);
  const shift = shiftOf(tick);
  const style = enabled && s.shift ? { "--device-shift-x": `${shift.x}px`, "--device-shift-y": `${shift.y}px` } as CSSProperties : undefined;
  const wake = (event: { preventDefault(): void; stopPropagation(): void }) => { event.preventDefault(); event.stopPropagation(); setSaving(false); };
  const onKey = (event: KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") wake(event); };
  return <>
    {/* Under the screen saver nothing can be reached (keyboard, screen reader) until a tap wakes the screen. */}
    <div className="remote-standby" style={style} inert={(enabled && saving) || undefined}>{children}</div>
    {dimNow && !bridge && <div className="remote-dim" aria-hidden="true" />}
    {enabled && saving && <div ref={saver} className="remote-saver standby-tones" data-saver={s.saver} data-night={isNight(tick) || undefined} role="button" tabIndex={0} aria-label={t("Bildschirmschoner: zum Aufwecken tippen")}
      onClick={wake} onKeyDown={onKey}>
      {s.saver === "clock" && (s.clockDesign || s.infoDate || s.infoWeather || s.infoCalendar
        ? <SaverPanel look={s} time={tick} shift={shift} />
        : <time style={{ translate: `${shift.x * 4}px ${shift.y * 4}px` }}>{timeOfDay(tick.getTime())}</time>)}
      {isNight(tick) && <div className="standby-night" aria-hidden="true" />}
    </div>}
  </>;
}
