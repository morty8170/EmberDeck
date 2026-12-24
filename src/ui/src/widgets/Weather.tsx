// Weather: the weather card (Open-Meteo, location from the settings); the media card shows it while nothing plays.
import { useEffect } from "react";
import { CloudSun, LoaderCircle } from "lucide-react";
import { useProfile } from "../DeckContext";
import { placeTime, weatherCondition, weatherStaleNote } from "../weather";
import { t } from "../i18n";
import { inCard, lazyPart } from "../lazyPart";
import { hostRole } from "../transport";
import { useWeather } from "../useWeather";
import { Nothing } from "./Nothing";
import { openSettingsTab } from "../IntegrationGuide";

/** As much of the weather as the card's size holds. Loaded with the first weather, not with the start (bundleBudget.ts). */
const WeatherCard = lazyPart(() => import("./WeatherCard").then((m) => m.WeatherCard), inCard);

export function weatherLabel(code: number) {
  return t(weatherCondition(code).label);
}
export function WeatherWidget() {
  const { enabled } = useProfile().settings.weather;
  // A failed refresh keeps the last weather of the place and says how old it is; only without any weather, or after three
  // hours, the widget shows the error.
  const { weather, state, expired, at } = useWeather(), failed = state === "failed";
  useEffect(() => { if (enabled) WeatherCard.preload(); }, [enabled]);
  if (!enabled)
    return (
      <Nothing
        icon={CloudSun}
        title={t("Wetter nicht eingerichtet")}
        action={() => openSettingsTab("weather")}
        actionLabel={t("Wetterstandort wählen")}
        detail={hostRole() === "panel" ? t("Standort in den Einstellungen wählen.") : t("Am PC einrichten.")}
      />
    );
  if (!weather || expired)
    return (
      <Nothing
        icon={failed ? CloudSun : LoaderCircle}
        title={failed ? t("Wetter nicht erreichbar") : t("Wetter wird geladen …")}
        detail={failed && weather ? `${weatherStaleNote(weather.updatedAt, true)} · Open-Meteo` : "Open-Meteo"}
      />
    );
  return <WeatherCard weather={weather} failed={failed} at={placeTime(weather.data, at)} />;
}
