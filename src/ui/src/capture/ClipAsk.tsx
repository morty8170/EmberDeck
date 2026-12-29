// "Am PC fragen" on a phone or tablet (DeviceClips.tsx): the question about the last seconds comes up on the dashboard, on whatever page, as after
// a tap on a clip key there. Only this small listener is part of the start; the question loads when somebody asks.
import { useEffect, useState } from "react";
import { subscribe } from "../bridge";
import type { Events } from "../commands";
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";
import { hostRole } from "../transport";

const ClipQuestion = lazyPart(notOnPhone("capture/CaptureLayers.tsx", () => import("./CaptureLayers").then((m) => m.ClipQuestion)), { instead: () => null });

export function ClipAsk() {
  const [asked, setAsked] = useState<Events["capture.ask"] | null>(null);
  useEffect(() => hostRole() === "panel" ? subscribe("capture.ask", setAsked) : undefined, []);
  return asked && <ClipQuestion asked={asked} onClose={() => setAsked(null)} />;
}
