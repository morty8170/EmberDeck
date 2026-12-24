// The direct controls of the read-only cards (ReadOnlyDirect.tsx, WeatherSheet.tsx, lane L9i1): loaded the first time a
// phone or tablet shows one of these cards with the direct controls (lazyPart.tsx), never on the PC's panel, so the
// panel's start stays as it was. Until the file is there the card's place stays calm (a slow load shows the usual loading
// line).
import { lazyPart } from "../lazyPart";
import { pendingSheetFrame } from "./InfoCover";

const load = () => import("./ReadOnlyDirect");
export const StorageDirect = lazyPart(() => load().then((m) => m.StorageDirect));
export const BatteriesDirect = lazyPart(() => load().then((m) => m.BatteriesDirect));
export const SensorsDirect = lazyPart(() => import("./SensorsDirect").then((m) => m.SensorsDirect));
// The values of the network and weather cards open these sheets. A slow or failed load shows in a calm panel at the bottom
// of the page, never as nothing (InfoCover.tsx).
export const NetworkSheet = lazyPart(() => load().then((m) => m.NetworkSheet), { frame: pendingSheetFrame });
export const WeatherSheet = lazyPart(() => import("./WeatherSheet").then((m) => m.WeatherSheet), { frame: pendingSheetFrame });

/** What the normal look of each card needs (CSS px at --font-scale 1, the whole card box; widgets/direct/README.md):
 * a phone card smaller than 1.5 times this and a tablet card smaller than this show the direct controls. Measured on the
 * phone fit bench (Test-Fit.ps1 -Target phone -NormalSizes): the smallest card that shows every value of a roomy card.
 * Drives and batteries fill every size with their cells, so the PC's rows come only when asked for („Knöpfe wie am PC“). */
export const infoNormalSize = {
  weather: { width: 248, height: 285, asked: true },   // the same card at every size (WeatherCard.tsx): always the button
  storage: { width: 104, height: 236, asked: true },
  batteries: { width: 240, height: 259, asked: true },
} as const;
