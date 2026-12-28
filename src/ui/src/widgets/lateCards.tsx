// Cards that load when the first one of their kind is shown (lazyPart.tsx): most dashboards have none of them, so the start
// does not carry them. The register (widgets.tsx) names them like every other card.
import { inCard, lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";

/** The cards of 0.36. A phone or tablet draws the HDR card (with the right "PC-Steuerung"), never the other two (remote/remoteSupport.ts). */
export const HdrCard = lazyPart(() => import("../hdr/HdrCard").then((m) => m.HdrCard), inCard);
export const CaptureCard = lazyPart(notOnPhone("capture/CaptureCard.tsx", () => import("../capture/CaptureCard").then((m) => m.CaptureCard)), inCard);
export const PhoneCard = lazyPart(notOnPhone("phone/PhoneCard.tsx", () => import("../phone/PhoneCard").then((m) => m.PhoneCard)), inCard);
