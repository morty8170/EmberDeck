// Time: the clock card. Every design (digital, analog, Flip, word clock …) is a ClockFace (clock/ClockFace.tsx).
import { useRef, type ReactNode } from "react";
import type { Widget } from "../types";
import { hostRole } from "../transport";
import { ClockFace } from "../clock/ClockFace";
import { useControlStyle } from "./direct/controlStyle";
import { ClockOpen } from "./infoDirectParts";

/** What the clock needs in a card (CSS px at --font-scale 1; widgets/direct/README.md). */
export const clockNormalSize = { width: 74, height: 82 } as const;

export function ClockWidget({ widget }: { widget: Widget }) {
  // The PC's panel shows the face alone; on a phone or tablet the face plans itself for its card, and with direct controls
  // a tap opens the details.
  return hostRole() === "panel" ? <ClockFace config={widget.config} /> : <ClockOnDevice widget={widget}><ClockFace config={widget.config} fit /></ClockOnDevice>;
}
function ClockOnDevice({ widget, children }: { widget: Widget; children: ReactNode }) {
  const probe = useRef<HTMLSpanElement>(null);
  const direct = useControlStyle("clock", probe, clockNormalSize) === "direct";
  return <>{children}<span ref={probe} hidden />{direct && <ClockOpen widget={widget} />}</>;
}
