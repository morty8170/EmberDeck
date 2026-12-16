// Time: the clock card, digital here and analog in AnalogClock.tsx.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarDays } from "lucide-react";
import { useProfile } from "../DeckContext";
import { AnalogClock, msUntilNextTick } from "../AnalogClock";
import { zoneOffset } from "../featureConfig";
import type { Widget } from "../types";
import { locale } from "../i18n";
import { hostRole } from "../transport";
import { useControlStyle } from "./direct/controlStyle";
import { ClockOpen } from "./infoDirectParts";

/** What the clock needs in a card (CSS px at --font-scale 1; widgets/direct/README.md). */
export const clockNormalSize = { width: 200, height: 130 } as const;

export function ClockWidget({ widget }: { widget: Widget }) {
  const face = widget.config.clockStyle === "analog" ? <AnalogClock widget={widget} /> : <DigitalClock widget={widget} />;
  // The PC's panel shows the face alone; a phone or tablet with direct controls opens the details with a tap.
  return hostRole() === "panel" ? face : <ClockOnDevice widget={widget}>{face}</ClockOnDevice>;
}
function ClockOnDevice({ widget, children }: { widget: Widget; children: ReactNode }) {
  const probe = useRef<HTMLSpanElement>(null);
  const direct = useControlStyle("clock", probe, clockNormalSize) === "direct";
  return <>{children}<span ref={probe} hidden />{direct && <ClockOpen widget={widget} />}</>;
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
