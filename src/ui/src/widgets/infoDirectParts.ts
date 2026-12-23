// The parts of widgets/infoDirect.tsx (lane L9i2: direct controls of the reading widgets), one loader for all, and the
// news' and the prices' own files: the PC's panel never loads them; on a phone or tablet they load the first time a card
// shows its direct variant, and nothing shows while they load (the card keeps its own content).
import type { ComponentType } from "react";
import { inCard, lazyPart } from "../lazyPart";

type Parts = typeof import("./infoDirect");
const part = <P extends object>(pick: (m: Parts) => ComponentType<P>) => lazyPart(() => import("./infoDirect").then(pick), inCard);

export const NewsDirect = lazyPart(() => import("./NewsDirect").then((m) => m.NewsDirect), inCard);
export const MarketsDirect = lazyPart(() => import("./MarketsDirect").then((m) => m.MarketsDirect), inCard);
export const AgentOpen = part((m) => m.AgentOpen);
export const ClockOpen = part((m) => m.ClockOpen);
export const PhotoOpen = part((m) => m.PhotoOpen);
