// The PC's weather for everything that shows it: the weather card, the other side of the media card, a device's Standby view
// and the line of its screen saver, the day arc clock. The PC asks the weather service and keeps the answer; whatever shows
// the weather reads it when it appears, and then regularly.
//
// A phone or tablet reads over a link that comes and goes: an iPhone drops it whenever it sleeps or changes its network.
// Until 0.35.1 a read that fell into such a moment was repeated only a quarter of an hour later, and for as long one card
// said "Wetter nicht erreichbar" beside another one that had its weather from before. So what did not come is asked for
// again soon, on a device at once when the link is back; a device's page keeps the last weather for what opens later
// (keptWeather.ts); and a device says that there is none only after a while (PATIENCE_MS).
import { useEffect, useState } from "react";
import { pauseAfter } from "./askAgain";
import { hostNow } from "./hostClock";
import { onLinkReady } from "./bridge";
import { useDeckActions, useProfile } from "./DeckContext";
import { keepWeather, keptWeather } from "./keptWeather";
import { hostRole } from "./transport";
import type { Weather } from "./types";
import { usableWeather, weatherExpired } from "./weather";
import { useWidgetArgs } from "./widgetContext";

const EVERY_MS = 15 * 60_000;
/** The PC answered with weather from before and fetches the newest meanwhile (`renewing`): asked for once after this; if it
 * is not there yet, it is asked for with the pauses of every read that did not bring the newest (askAgain.ts pauseAfter). */
const RENEWED_MS = 1000;
/** A read without any answer counts as failed. (The PC gives the weather service 15 s at most.) */
const ANSWER_MS = 20_000;
/** For so long a device takes it for a moment without its link, which the page itself shows (ConnectionState.tsx). The PC
 * has no such moments: there the first failed read counts. */
const PATIENCE_MS = 8000;

export interface WeatherNow {
  weather?: Weather;
  /** "current": the newest weather the PC has. "loading": it is on its way. "failed": it did not come. In the last two
   * `weather` may be the one from before. */
  state: "current" | "loading" | "failed";
  /** `weather` is from before and no longer worth showing (weather.ts WEATHER_KEPT_MS). */
  expired: boolean;
  /** When this was so (on the PC's clock, hostClock.ts). */
  at: number;
}
/** What is known of a place before the first read ends. */
const before = (place: string): WeatherNow => ({ weather: keptWeather(place), state: "loading", expired: false, at: hostNow() });

/** Reads the weather of `place` now, every `every` ms, and sooner as long as the newest has not come. */
function follow(place: string, every: number, read: () => Promise<Weather | undefined>, show: (now: WeatherNow) => void): () => void {
  const device = hostRole() === "remote";
  let live = true, weather = keptWeather(place), timer: ReturnType<typeof setTimeout> | undefined;
  /** The newest read; when one last brought the newest weather; since when, and how often, none did; whether the next one
   * comes for what the PC is fetching (RENEWED_MS). */
  let newest = 0, current = 0, since = 0, misses = 0, renewed = false;
  const load = () => {
    const mine = ++newest;
    since ||= Date.now();
    const end = (answer?: Weather) => {
      const usable = usableWeather(answer), at = Date.now();
      // That an older read brought nothing means nothing while a newer one is on its way.
      if (!live || (!usable && mine !== newest)) return;
      clearTimeout(timer);
      if (usable) {
        weather = answer;
        if (device) keepWeather(place, answer);
      } else weather ??= keptWeather(place);
      if (usable && !answer.stale && !answer.renewing) {
        since = misses = 0;
        current = at;
      } else {
        current = 0;
        renewed = !!answer?.renewing && !renewed;
        timer = setTimeout(load, renewed ? RENEWED_MS : pauseAfter(misses++));
      }
      show({ weather, state: !since ? "current" : at - since < (device ? PATIENCE_MS : 0) ? "loading" : "failed", expired: since > 0 && weatherExpired(weather?.updatedAt), at: hostNow() });
    };
    clearTimeout(timer);
    timer = setTimeout(() => end(), ANSWER_MS);
    void read().then(end);
  };
  load();
  const regular = setInterval(load, every);
  // While a phone sleeps its timers stand still, so the clock decides whether it is time again.
  const deaf = device ? onLinkReady(() => { if (Date.now() - current >= every) load(); }) : undefined;
  return () => {
    live = false;
    clearTimeout(timer);
    clearInterval(regular);
    deaf?.();
  };
}

/** The weather of the place in the settings, as long as it is on and `active`. Quiet: whoever shows it says itself that it
 * did not come; a message every quarter of an hour would only cover the dashboard. */
export function useWeather(active = true, every = EVERY_MS): WeatherNow {
  const { run } = useDeckActions();
  const { enabled, name, latitude, longitude, unit } = useProfile().settings.weather;
  // On a phone the host reads the saved place itself (the device knows it only rounded).
  const args = useWidgetArgs();
  const place = active && enabled ? JSON.stringify([name, latitude, longitude, unit]) : "";
  const [known, setKnown] = useState(() => ({ place, now: before(place) }));
  useEffect(() => {
    if (!place) { setKnown({ place, now: before(place) }); return; }
    return follow(place, every, () => run("weather.read", args({ enabled, name, latitude, longitude, unit }), { quiet: true }), (now) => setKnown({ place, now }));
  }, [place, every, run, args, enabled, name, latitude, longitude, unit]);
  return known.place === place ? known.now : before(place);
}
