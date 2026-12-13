// E24: a phone or tablet that stays on all day. At night (22:00 to 7:00) a dark layer dims the screen (the page cannot
// set the device's brightness), after the layout's minutes without a touch a screen saver covers it (a clock, or plain
// black for OLED screens), and the content shifts by a few pixels every minute against burn-in. A tap wakes the screen;
// it lands on the saver, never on the widget underneath. The PC's own brightness and OLED protection are not touched.
import { useEffect, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { locale, t } from "../i18n";
import { nightDim, standbyShift } from "../shell/display";
import type { DeviceLayout } from "../types";

export type StandbySettings = NonNullable<DeviceLayout["standby"]>;
/** A layout without its own choice: dim at night and shift, no screen saver. */
export const defaultStandby: StandbySettings = { dimNight: true, saver: "off", saverMinutes: 10, shift: true };
const activity = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

// The panel's Standby rules (shell/display.ts), applied to every view of a device.
const isNight = (time: Date) => nightDim(time, "standby");
/** A new place every minute, at most a few pixels from the middle. */
function shiftOf(time: Date) {
  const vars = standbyShift(time, "standby") as Record<string, string>;
  return { x: parseFloat(vars["--shift-x"]) || 0, y: parseFloat(vars["--shift-y"]) || 0 };
}

export function Standby({ settings, enabled = true, children }: { settings?: StandbySettings; enabled?: boolean; children: ReactNode }) {
  const s = settings ?? defaultStandby;
  const [tick, setTick] = useState(() => new Date());
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => setTick(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  useEffect(() => {
    if (!enabled || s.saver === "off") { setSaving(false); return; }
    const wait = Math.max(1, s.saverMinutes) * 60_000;
    let timer = window.setTimeout(() => setSaving(true), wait);
    const touched = () => { window.clearTimeout(timer); timer = window.setTimeout(() => setSaving(true), wait); };
    for (const name of activity) window.addEventListener(name, touched, { capture: true, passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const name of activity) window.removeEventListener(name, touched, { capture: true });
    };
  }, [enabled, s.saver, s.saverMinutes]);
  const shift = shiftOf(tick);
  const style = enabled && s.shift ? { "--device-shift-x": `${shift.x}px`, "--device-shift-y": `${shift.y}px` } as CSSProperties : undefined;
  const wake = (event: { preventDefault(): void; stopPropagation(): void }) => { event.preventDefault(); event.stopPropagation(); setSaving(false); };
  const onKey = (event: KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") wake(event); };
  return <>
    <div className="remote-standby" style={style}>{children}</div>
    {enabled && s.dimNight && isNight(tick) && <div className="remote-dim" aria-hidden="true" />}
    {enabled && saving && <div className="remote-saver" data-saver={s.saver} role="button" tabIndex={0} aria-label={t("Bildschirmschoner: zum Aufwecken tippen")}
      onClick={wake} onKeyDown={onKey}>
      {s.saver === "clock" && <time style={{ translate: `${shift.x * 4}px ${shift.y * 4}px` }}>{tick.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}</time>}
    </div>}
  </>;
}
