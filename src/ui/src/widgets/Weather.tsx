// Weather: the weather card (Open-Meteo, location from the settings); the media card shows it while nothing plays.
import { useEffect, useState } from "react";
import { CloudSun, LoaderCircle } from "lucide-react";
import { useDeckActions, useProfile } from "../DeckContext";
import { placeTime, usableWeather, weatherCondition, weatherExpired, weatherStaleNote } from "../weather";
import type { Weather } from "../types";
import { t } from "../i18n";
import { lazyPart } from "../lazyPart";
import { hostRole } from "../transport";
import { useWidgetArgs } from "../widgetContext";
import { Nothing } from "./Nothing";
import { openSettingsTab } from "../IntegrationGuide";

/** As much of the weather as the card's size holds. Loaded with the first weather, not with the start (bundleBudget.ts). */
const WeatherCard = lazyPart(() => import("./WeatherCard").then((m) => m.WeatherCard));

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
  const config = profile.settings.weather;
  useEffect(() => {
    if (!config.enabled) {
      setWeather(undefined);
      return;
    }
    WeatherCard.preload();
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
      <Nothing
        icon={CloudSun}
        title={t("Wetter nicht eingerichtet")}
        action={() => openSettingsTab("weather")}
        actionLabel={t("Wetterstandort wählen")}
        detail={hostRole() === "panel" ? t("Standort in den Einstellungen wählen.") : t("Am PC einrichten.")}
      />
    );
  // Only kept weather (a failed refresh) runs out; an answer that came through is current by definition.
  const expired = !!weather && (error || !!weather.stale) && weatherExpired(weather.updatedAt, checked || Date.now());
  if (!weather || expired)
    return (
      <Nothing
        icon={error || expired ? CloudSun : LoaderCircle}
        title={error || expired ? t("Wetter nicht erreichbar") : t("Wetter wird geladen …")}
        detail={expired ? `${weatherStaleNote(weather!.updatedAt, true)} · Open-Meteo` : "Open-Meteo"}
      />
    );
  return <WeatherCard weather={weather} failed={error || !!weather.stale} at={placeTime(weather.data, checked || Date.now())} />;
}
