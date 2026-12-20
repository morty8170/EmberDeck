// "Alarm beenden" on the panel for a repeating kitchen timer alarm, on every page and view: the timer widget may be on
// another page when a timer runs out, and the PC's sound goes on until somebody ends it (or 30 minutes have passed). The
// widget has its own button; this one is for when it is not in view. Only the panel shows it (a phone or tablet reads timers
// while a timer widget is shown, which has the button). Looks like the other messages at the bottom (.toast).
import { BellRing } from "lucide-react";
import { useDeckActions } from "./DeckContext";
import { t } from "./i18n";
import { takeTimers, useRingingTimers } from "./kitchenTimer";
import { hostRole } from "./transport";

export function TimerAlarmBanner() {
  const ringing = useRingingTimers();
  const { run } = useDeckActions();
  if (hostRole() !== "panel" || !ringing.length) return null;
  const end = () => { for (const id of ringing) void Promise.resolve(run("timer.dismiss", { id })).then((answer) => { if (answer) takeTimers(answer); }); };
  return <div className="toast-stack timer-alarm-banner" role="alert">
    <div className="toast glass with-action">
      <span><BellRing size={18} aria-hidden="true" /> {t("Timer abgelaufen")}</span>
      <button className="toast-action" onClick={end}>{t("Alarm beenden")}</button>
    </div>
  </div>;
}
