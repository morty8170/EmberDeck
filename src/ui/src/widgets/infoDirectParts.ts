// The direct controls of the read-only cards (InfoDirect.tsx, lane L9i1): loaded the first time a phone or tablet shows
// one of these cards with the direct controls (lazyPart.tsx), never on the PC's panel, so the panel's start stays as it
// was. Until the file is there the card's place stays calm (a slow load shows the usual loading line).
import type { CSSProperties } from "react";
import { lazyPart } from "../lazyPart";

const load = () => import("./InfoDirect");
export const SensorsDirect = lazyPart(() => load().then((m) => m.SensorsDirect));
export const StorageDirect = lazyPart(() => load().then((m) => m.StorageDirect));
export const BatteriesDirect = lazyPart(() => load().then((m) => m.BatteriesDirect));
// The network and weather cards keep their normal look (it fits a half phone card); their values open these sheets.
export const NetworkSheet = lazyPart(() => load().then((m) => m.NetworkSheet), { frame: () => null });
export const WeatherSheet = lazyPart(() => load().then((m) => m.WeatherSheet), { frame: () => null });

/** A transparent button over a value of a card in its normal look (the value is the button; its name says what it
 * opens). Inline, so it works before InfoDirect.tsx and its stylesheet are loaded; the parent is positioned. */
export const coverStyle: CSSProperties = { position: "absolute", inset: 0, zIndex: 1, padding: 0, border: 0, borderRadius: "inherit", background: "transparent" };

/** What the normal look of each card needs (CSS px at --font-scale 1, the whole card box; widgets/direct/README.md):
 * a phone card smaller than 1.5 times this and a tablet card smaller than this show the direct controls. First values
 * from the panel's smallest cards that show every value without cutting; lane L9's phone fit bench measures them again. */
export const infoNormalSize = {
  sensors: { width: 260, height: 150 },
  weather: { width: 240, height: 140 },
  network: { width: 240, height: 130 },
  storage: { width: 260, height: 120 },
  batteries: { width: 240, height: 120 },
} as const;
