// The clock screen saver's own choices (0.34, DeviceLayout.standby): its clock design as the small still clocks of the
// clock's design picker ("Nur Uhrzeit" is the plain dim time of before), how it will look, and the info lines below it. A
// data line names the data area it needs: the device shows it only with that area (remote/SaverPanel.tsx). For the
// settings of a device (studio/settings/StandbyGroup.tsx).
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { RemoteScopeName } from "../commands";
import { ClockFace } from "../clock/ClockFace";
import { clockDesigns, withDesign, type ClockDesign } from "../clock/clockConfig";
import { sampleTime } from "../clock/ClockSettings";
import { Toggle } from "../dialogs/controls";
import { t } from "../i18n";
import { nameWidth } from "../evenRow";
import { useRadioGroup } from "../radioGroup";
import { scopeLabels } from "../remote/grants";
import { SaverPanel } from "../remote/SaverPanel";
import { saverDesigns } from "../remote/Standby";
import "./parts.css";
import type { DeviceLayout } from "../types";

type Saver = NonNullable<DeviceLayout["standby"]>;

/** `title`: shown above the clocks instead of their full name. */
export function SaverClockPicker({ value, title, onChange }: { value?: ClockDesign; title?: string; onChange: (design: ClockDesign | undefined) => void }) {
  const ids: (ClockDesign | "plain")[] = ["plain", ...saverDesigns], nameOf = (id: ClockDesign | "plain") => (id === "plain" ? t("Nur Uhrzeit") : t(clockDesigns.find((d) => d.id === id)!.label));
  const chosen = value ?? "plain";
  const radios = useRadioGroup(ids, chosen);
  const time = useMemo(sampleTime, []);
  const label = t("Uhr des Bildschirmschoners");
  return <div className="field">
    <span className="field-label">{title ?? label}</span>
    {/* --tile: room for the longest name in this language, in em; two words may stand below each other. */}
    <div className="clock-design-grid compact" role="radiogroup" aria-label={label} onKeyDown={radios.onKeyDown}
      style={{ "--tile": Math.max(...ids.map((id) => nameWidth(nameOf(id).replaceAll("-", "- "), 2))).toFixed(2) } as CSSProperties}>
      {ids.map((id, index) => {
        const name = nameOf(id);
        return <button key={id} role="radio" aria-checked={id === chosen} aria-label={name} tabIndex={radios.tabIndex(index)}
          className={`clock-design-tile${id === chosen ? " active" : ""}`} onClick={() => onChange(id === "plain" ? undefined : id)}>
          <span className="clock-thumb saver-thumb" aria-hidden="true">
            {id === "plain" ? <span className="saver-plain-thumb">10:09</span> : <ClockFace config={withDesign({}, id)} time={time} thumb />}
          </span>
          <span className="clock-design-name">{name}</span>
        </button>;
      })}
    </div>
  </div>;
}

/** The saver as the device will show it: the same panel at the device's size, scaled into the settings, with the PC's data
 * cut to the device's data areas. It never wakes, shifts or sends anything. */
export function SaverPreview({ standby, scopes, screen }: { standby: Saver; scopes: readonly RemoteScopeName[]; screen: { w: number; h: number } }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 60_000); return () => window.clearInterval(timer); }, []);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setScale(Math.min(el.clientWidth / screen.w, el.clientHeight / screen.h) || 0.3);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [screen.w, screen.h]);
  return <div className="field">
    <span className="field-label">{t("So sieht der Bildschirmschoner aus")}</span>
    {/* In the shape of the device's screen, at most 300 px high (less in a low window) and as wide as the panel. */}
    <div ref={box} className="saver-preview" aria-hidden="true" style={{ aspectRatio: `${screen.w} / ${screen.h}`, width: `min(100%, calc(min(300px, 45vh) * ${(screen.w / screen.h).toFixed(3)}))` }}>
      <div className="saver-preview-screen" inert style={{ width: screen.w, height: screen.h, transform: `translate(-50%, -50%) scale(${scale})` }}>
        <SaverPanel look={standby} time={now} shift={{ x: 0, y: 0 }} scopes={scopes} />
      </div>
    </div>
  </div>;
}

/** "Unter der Uhr": the lines a clock can have below it. */
export function SaverLines({ standby, scopes, onChange }: { standby: Saver; scopes: readonly RemoteScopeName[]; onChange: (change: Partial<Saver>) => void }) {
  // The data area's name as under "Datenbereiche" (remote/grants.ts), so the way there is the same word.
  const off = (scope: RemoteScopeName) => t("Der Datenbereich „{scope}“ ist für dieses Gerät aus: Die Zeile erscheint erst, wenn er an ist.", { scope: t(scopeLabels[scope]) });
  const calendarMissing = (["homeAssistant", "calendar"] as const).find((scope) => !scopes.includes(scope));
  return <>
    <span className="field-label">{t("Unter der Uhr")}</span>
    <Toggle label={t("Datum")} checked={!!standby.infoDate} onChange={(infoDate) => onChange({ infoDate })} />
    <Toggle label={t("Wetter")} checked={!!standby.infoWeather} onChange={(infoWeather) => onChange({ infoWeather })}
      detail={scopes.includes("weather") ? t("Temperatur und Himmel am Wetterstandort des PCs.") : off("weather")} />
    <Toggle label={t("Nächster Termin")} checked={!!standby.infoCalendar} onChange={(infoCalendar) => onChange({ infoCalendar })}
      detail={calendarMissing ? off(calendarMissing) : t("Aus den Kalendern in Home Assistant.")} />
  </>;
}
