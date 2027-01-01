// One limit window of an agent's plan in words and a bar: its name, how much is used, when it starts anew and whether it lasts. The
// same everywhere it is written out: the agents' card, the Development page, the KI-Center, a phone's card and sheet
// (styles/editors.css .limit-block).
import { forecastText, limitForecast, resetPassed, valueKnown } from "../agentLimits";
import { saidAt } from "../clock/clockTime";
import { useHour12 } from "../clock/useHour12";
import { locale, percentSign, t } from "../i18n";
import type { RateWindow } from "../types";

/** When a limit window starts anew; empty: not known. */
export function resetText(window: RateWindow | undefined, hour12: boolean) {
  if (!window || !valueKnown(window) || resetPassed(window)) return resetPassed(window) ? t("Zurückgesetzt") : t("Noch keine Daten");
  if (!window.resetsAt) return "";
  const reset = new Date(window.resetsAt * 1000), time = saidAt(reset.getTime(), hour12);
  return reset.toDateString() === new Date().toDateString() ? t("Reset um {time}", { time }) : `${t("Reset")} ${reset.toLocaleDateString(locale(), { weekday: "short" }).replace(".", "")} ${time}`;
}
export function RateLimit({ window, label, at }: {
  window: RateWindow | undefined;
  label: string;
  /** When the host read the limits (for the pace forecast). */
  at?: string;
}) {
  // (The same name whether the window has a value or started anew.)
  const minutes = window?.windowDurationMins, reset = resetText(window, useHour12());
  const name = minutes === 10080 ? t("Woche") : minutes && minutes % 60 === 0 ? (minutes === 60 ? t("1 Stunde") : t("{v} Stunden", { v: minutes / 60 })) : label;
  if (!window || !valueKnown(window) || resetPassed(window)) return <div className="limit-block unavailable">
    <span className="limit-name">{name}</span><strong className="limit-value">—</strong><small>{reset}</small>
  </div>;
  const used = Math.max(0, Math.min(100, window.usedPercent)), level = used >= 90 ? "critical" : used >= 70 ? "high" : "";
  const forecast = limitForecast(window, at), pace = forecastText(forecast);
  return <div className={`limit-block ${level}`} role="group" aria-label={t("{name}: {percent} Prozent genutzt", { name, percent: Math.round(used) })}>
    <span className="limit-name">{name}</span>
    <strong className="limit-value">{Math.round(used)}<small>{percentSign()}</small></strong>
    <div className="meter"><span style={{ width: `${used}%` }} /></div>
    {reset && <small>{reset}</small>}
    {pace && <small className={`limit-forecast ${forecast!.kind}`}>{pace}</small>}
  </div>;
}
