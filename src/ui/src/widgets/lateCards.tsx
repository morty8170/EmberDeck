// Cards that load when the first one of their kind is shown (lazyPart.tsx): most dashboards have none of them, so the start
// does not carry them. The register (widgets.tsx) names them like every other card.
import { inCard, lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";
import { hostRole } from "../transport";
import type { Widget } from "../types";

/** The cards of 0.36. A phone or tablet draws the HDR card and a capture card of its own (with the right "PC-Steuerung"), never the
 * third one (remote/remoteSupport.ts). */
export const HdrCard = lazyPart(() => import("../hdr/HdrCard").then((m) => m.HdrCard), inCard);
const PanelCapture = lazyPart(notOnPhone("capture/CaptureCard.tsx", () => import("../capture/CaptureCard").then((m) => m.CaptureCard)), inCard);
const DeviceCapture = lazyPart(() => import("../capture/DeviceCapture").then((m) => m.DeviceCapture), inCard);
export const CaptureCard = ({ widget }: { widget: Widget }) => hostRole() === "panel" ? <PanelCapture widget={widget} /> : <DeviceCapture widget={widget} />;
export const PhoneCard = lazyPart(notOnPhone("phone/PhoneCard.tsx", () => import("../phone/PhoneCard").then((m) => m.PhoneCard)), inCard);
