// Weather: the weather card (Open-Meteo, location from the settings); the media card shows it while nothing plays.
import { useEffect, useRef, useState } from "react";
import { CloudSun, LoaderCircle } from "lucide-react";
import { useDeckActions, useProfile } from "../DeckContext";
import { forecastStart, placeTime, usableWeather, weatherCondition, weatherExpired, weatherStaleNote } from "../weather";
import type { Weather } from "../types";
import { locale, t } from "../i18n";
import { useWidgetArgs } from "../widgetContext";
import { Empty } from "./Basics";
import { useControlStyle } from "./direct/controlStyle";
import { InfoCover } from "./InfoCover";
import { infoNormalSize, WeatherSheet } from "./readOnlyDirectParts";

export function weatherLabel(code: number) {
  return t(weatherCondition(code).label);
}
export function WeatherWidget() {
  const { run } = useDeckActions();
  const profile = useProfile();
  // On a phone the host reads the saved place itself (the device knows it only rounded).
  const deviceArgs = useWidgetArgs();
  const [weather, setWeather] = useState<Weather>();
  const [error, setError] = useState(false);
  // Time of the last answer (or failure): every refresh renders again, so kept weather is replaced once too old.
  const [checked, setChecked] = useState(0);
  // On a phone (or a tablet card too small) the card itself opens the hours and the next days (lane L9i1).
  const root = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("weather", root, infoNormalSize.weather) === "direct";
  const [sheet, setSheet] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  // Loaded ahead, so a tap opens the sheet at once.
  useEffect(() => { if (direct) WeatherSheet.preload(); }, [direct]);
  const config = profile.settings.weather;
  useEffect(() => {
    if (!config.enabled) {
      setWeather(undefined);
      return;
    }
    let live = true;
    // A failed refresh keeps the last weather of this place and says how old it is (the host also delivers its last
    // weather marked stale); only without any weather, or after three hours, the widget shows the error. Quiet: the
    // card shows the failure itself, a message every quarter of an hour would only cover the dashboard.
    const load = async () => {
      const result = await run("weather.read", deviceArgs(config), { quiet: true });
      if (live) {
        const usable = usableWeather(result);
        if (usable) setWeather(result);
        setError(!usable);
        setChecked(Date.now());
      }
    };
    setWeather(undefined);
    void load();
    const timer = setInterval(() => void load(), 900_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [config.enabled, config.latitude, config.longitude, config.unit, run, deviceArgs]);
  if (!config.enabled)
    return (
      <Empty
        icon={CloudSun}
        title={t("Dein Wetter, dein Standort")}
        detail={t("Standort in den Einstellungen wählen.")}
      />
    );
  const source = t("Wetterdaten: Open-Meteo · CC BY 4.0");
  // Only kept weather (a failed refresh) runs out; an answer that came through is current by definition.
  const expired = !!weather && (error || !!weather.stale) && weatherExpired(weather.updatedAt, checked || Date.now());
  if (!weather || expired)
    return (
      <Empty
        icon={error || expired ? CloudSun : LoaderCircle}
        title={error || expired ? t("Wetter nicht erreichbar") : t("Wetter wird geladen …")}
        detail={expired ? `${weatherStaleNote(weather!.updatedAt, true)} · Open-Meteo` : "Open-Meteo"}
      />
    );
  const data = weather.data;
  const start = forecastStart(data.hourly.time, placeTime(data, checked || Date.now()));
  const staleNote = weatherStaleNote(weather.updatedAt, error || !!weather.stale);
  const condition = weatherCondition(data.current.weather_code, data.current.is_day !== 0);
  const ConditionIcon = condition.icon;
  // The source stays named on every card size: as tooltip and for screen readers (small cards hide the line).
  return (
    <div ref={root} className="weather-content" title={source} style={direct ? { position: "relative" } : undefined}>
      <div className="weather-now">
        <ConditionIcon size={44} strokeWidth={1.2} aria-hidden="true" />
        <div>
          <strong>{Math.round(data.current.temperature_2m)}°</strong>
          <span>
            {t(config.name)} · {t(condition.label)}
          </span>
        </div>
      </div>
      <div className="forecast">
        {data.hourly.time.slice(start, start + 4).map((time, i) => (
          <div key={time}>
            <span>{time.slice(11, 16)}</span>
            <strong>
              {Math.round(data.hourly.temperature_2m[start + i])}°
            </strong>
          </div>
        ))}
      </div>
      <div className="daily-forecast">
        {data.daily.time.slice(0, 3).map((time, i) => (
          <span key={time}>
            {new Date(time + "T12:00:00").toLocaleDateString(locale(), {
              weekday: "short",
            })}{" "}
            {Math.round(data.daily.temperature_2m_min[i])}° /{" "}
            {Math.round(data.daily.temperature_2m_max[i])}°
          </span>
        ))}
      </div>
      {staleNote && <small className="weather-stale" role="status" title={weather.stale ? t(weather.stale) : undefined}>{staleNote}</small>}
      <small className="attribution" aria-hidden="true">{t("Open-Meteo · CC BY 4.0")}</small>
      <p className="sr-only">{source}</p>
      {direct && <InfoCover ref={opener} name={t("Wetter: Stunden und nächste Tage")} onOpen={() => setSheet((open) => !open)} />}
      {direct && sheet && <WeatherSheet weather={weather} place={t(config.name)} start={start} staleNote={staleNote} returnFocus={opener} onClose={() => setSheet(false)} />}
    </div>
  );
}
