// Time: the clock card, digital here and analog in AnalogClock.tsx.
import { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { useProfile } from "../DeckContext";
import { AnalogClock, msUntilNextTick } from "../AnalogClock";
import { zoneOffset } from "../featureConfig";
import type { Widget } from "../types";
import { locale } from "../i18n";

export function ClockWidget({ widget }: { widget: Widget }) {
  if (widget.config.clockStyle === "analog") return <AnalogClock widget={widget} />;
  return <DigitalClock widget={widget} />;
}
function DigitalClock({ widget }: { widget: Widget }) {
  const seconds = widget.config.showSeconds ?? false;
  const hour12 = useProfile().settings.clock24 === false;
  const zone = widget.config.timeZone;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // Wakes at the next second only while seconds are shown, otherwise at the next minute (like the analog face).
    const step = seconds ? 1000 : 60_000;
    let timer = 0;
    const plan = () => { timer = window.setTimeout(() => { setNow(new Date()); plan(); }, msUntilNextTick(Date.now(), step)); };
    plan();
    return () => window.clearTimeout(timer);
  }, [seconds]);
  const label = widget.config.zoneLabel || (zone ? zone.split("/").at(-1)!.replace(/_/g, " ") : "");
  const offset = zoneOffset(zone, now);
  return (
    <div className="clock-content">
      {label && <span className="clock-zone">{label}{offset && <small>{offset}</small>}</span>}
      <div className="clock-digits">
        {now.toLocaleTimeString(hour12 ? "en-US" : locale(), {
          hour: hour12 ? "numeric" : "2-digit",
          minute: "2-digit",
          hour12,
          timeZone: zone,
          ...(seconds ? { second: "2-digit" } : {}),
        })}
      </div>
      {(widget.config.showDate ?? true) && <p>
        <CalendarDays size={25} strokeWidth={1.7} />
        {now.toLocaleDateString(locale(), {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: zone,
        })}
      </p>}

    </div>
  );
}
