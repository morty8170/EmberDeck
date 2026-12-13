// How current the account limits of an agent are, with one rule for the KI-Center and the limit widgets.
import { locale, t } from "./i18n";
import type { AgentSession, RateWindow, TokenBreakdown } from "./types";

/** Age after which limits count as old, per provider. Codex: renewed with every agent check (once a minute while
 * shown) and pushed by Codex itself. Claude: the probe runs every 15 minutes at most (automatic only when switched on),
 * plus every EmberDeck task and the status line; the threshold is that interval plus a buffer. */
export function limitsStaleAfterMs(provider: "codex" | "claude"): number {
  return provider === "codex" ? 5 * 60_000 : 20 * 60_000;
}

/** Whether limits are missing or older than their provider's threshold, and the time to show ("Stand 14:05"). */
export function limitsFreshness(provider: "codex" | "claude", limitsAt: string | undefined, now = Date.now()): { stale: boolean; at?: string } {
  const time = limitsAt ? Date.parse(limitsAt) : NaN;
  if (!Number.isFinite(time)) return { stale: true };
  const at = new Date(time).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  return { stale: now - time > limitsStaleAfterMs(provider), at };
}

/** Claude limits while "Claude-Limits automatisch aktualisieren" is off (the default since 0.26.0: every automatic probe
 * spends about 1.6k tokens of the person's Claude plan): the time of the last values and that nothing refreshes them by
 * itself, for the KI-Center, the settings and the limit widget. Null while the automatic refresh is on. */
export function claudeLimitsNote(limitsAt: string | undefined, auto: boolean, now = Date.now()): string | null {
  if (auto) return null;
  const { at } = limitsFreshness("claude", limitsAt, now);
  return at ? t("Stand {time} · automatische Aktualisierung aus", { time: at }) : t("Automatische Aktualisierung aus");
}

/** Pace forecast for one limit window until its reset, from the values the host already delivers (no extra requests).
 * - `ok`: at the current pace the window lasts until the reset; `tight`: about at the limit when it resets;
 *   `full`: runs out before the reset, `fullInMs` from `now` (`exhausted` when already used up).
 * - No forecast (`null`) without data, without window length or reset, after the reset or in the quiet zone at the start
 *   of the window, where a few percent would extrapolate wildly.
 * - `uncertain`: the values are older than 30 minutes, so the pace may have changed since.
 * `projected` is the use expected at the reset in percent (for the mark on the ring). Linear: an estimate, not a promise. */
export interface LimitForecast {
  kind: "ok" | "tight" | "full";
  projected: number;
  fullInMs?: number;
  /** The window is used up already (100 %). */
  exhausted?: true;
  uncertain: boolean;
}
export const FORECAST_QUIET = 0.05;
export const FORECAST_TOLERANCE = 5;
export const FORECAST_UNCERTAIN_MS = 30 * 60_000;
export function limitForecast(window: RateWindow | undefined, limitsAt: string | undefined, now = Date.now()): LimitForecast | null {
  if (!window || !Number.isFinite(window.usedPercent) || !window.windowDurationMins || !window.resetsAt) return null;
  const length = window.windowDurationMins * 60_000;
  const reset = window.resetsAt * 1000;
  if (!(length > 0) || reset <= now) return null;
  const measured = limitsAt ? Date.parse(limitsAt) : NaN;
  // The percentage belongs to the moment it was read, not to now.
  const at = Number.isFinite(measured) ? Math.min(measured, now) : now;
  const uncertain = !Number.isFinite(measured) || now - measured > FORECAST_UNCERTAIN_MS;
  const used = Math.max(0, Math.min(100, window.usedPercent));
  if (used >= 100) return { kind: "full", projected: 100, fullInMs: 0, exhausted: true, uncertain };
  const elapsed = (length - (reset - at)) / length;
  if (!(elapsed >= FORECAST_QUIET) || elapsed > 1) return null;
  const projected = used / elapsed;
  if (projected <= 100 - FORECAST_TOLERANCE) return { kind: "ok", projected, uncertain };
  if (projected <= 100 + FORECAST_TOLERANCE) return { kind: "tight", projected: Math.min(100, projected), uncertain };
  const ratePerMs = used / (elapsed * length);
  const fullAt = at + (100 - used) / ratePerMs;
  return { kind: "full", projected: 100, fullInMs: Math.max(0, Math.min(reset, fullAt) - now), uncertain };
}

/** Short, rounded duration for the forecast ("~1 Std. 20 Min.", "~45 Min.", "~2 T. 3 Std."). */
export function forecastDuration(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return t("~{m} Min.", { m: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = Math.round((minutes - hours * 60) / 10) * 10;
    if (rest >= 60) return t("~{h} Std.", { h: hours + 1 });
    return rest ? t("~{h} Std. {m} Min.", { h: hours, m: rest }) : t("~{h} Std.", { h: hours });
  }
  const days = Math.floor(hours / 24);
  const restHours = hours - days * 24;
  return restHours ? t("~{d} T. {h} Std.", { d: days, h: restHours }) : t("~{d} T.", { d: days });
}

/** One short line for the forecast, for the ring, the KI-Center and screen readers. */
export function forecastText(forecast: LimitForecast | null): string | null {
  if (!forecast) return null;
  if (forecast.exhausted) return t("Limit erreicht");
  const base = forecast.kind === "ok" ? t("Reicht bis Reset")
    : forecast.kind === "tight" ? t("Knapp bis Reset")
      : t("Voll in {time}", { time: forecastDuration(forecast.fullInMs ?? 0) });
  return forecast.uncertain ? t("{text} (Prognose unsicher)", { text: base }) : base;
}

/** Context use of a Codex thread: the latest model call without its reasoning output (what stays in the window), never
 * the thread total, which adds up every call and grows past the window. Null when Codex did not report it. */
export function codexContextTokens(usage: AgentSession["tokenUsage"]): number | null {
  const last: TokenBreakdown | undefined = usage?.last;
  if (!last || !Number.isFinite(last.totalTokens)) return null;
  return Math.max(0, last.totalTokens - (Number.isFinite(last.reasoningOutputTokens) ? last.reasoningOutputTokens! : 0));
}
