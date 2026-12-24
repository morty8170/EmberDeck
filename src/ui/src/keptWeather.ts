// The last weather the page of a phone or tablet got from the PC, in memory only: a card that opens later (a view, the other
// side of the media card, the screen saver) shows it at once instead of waiting for its own answer (useWeather.ts). The PC's
// window needs none, its weather is kept by the PC itself (WeatherService.cs).
import type { Weather } from "./types";
import { weatherExpired, WEATHER_KEPT_MS } from "./weather";

let kept: { place: string; weather: Weather; at: number } | null = null;

export function keepWeather(place: string, weather: Weather) { kept = { place, weather, at: Date.now() }; }
/** The weather of `place` while it is worth showing. Its age counts from its arrival, too: a tablet's clock may be wrong. */
export function keptWeather(place: string): Weather | undefined {
  const now = Date.now();
  return kept?.place === place && now - kept.at < WEATHER_KEPT_MS && !weatherExpired(kept.weather.updatedAt, now) ? kept.weather : undefined;
}
/** Once the weather is off on the PC or no longer for this device (DeckContext.tsx); each test starts without it, too. */
export function forgetWeather() { kept = null; }
