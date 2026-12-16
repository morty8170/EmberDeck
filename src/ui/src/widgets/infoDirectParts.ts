// The parts of widgets/infoDirect.tsx (lane L9i2: direct controls of the reading widgets), one loader for all: the PC's
// panel never loads that file; on a phone or tablet it loads the first time a card shows its direct variant, and nothing
// shows while it loads (the card keeps its own content).
import type { ComponentType } from "react";
import { lazyPart } from "../lazyPart";

type Parts = typeof import("./infoDirect");
const part = <P extends object>(pick: (m: Parts) => ComponentType<P>) => lazyPart(() => import("./infoDirect").then(pick), { frame: () => null });

export const NewsDirect = part((m) => m.NewsDirect);
export const MarketsDirect = part((m) => m.MarketsDirect);
export const GitHubDirect = part((m) => m.GitHubDirect);
export const GamesDirect = part((m) => m.GamesDirect);
export const GameOpen = part((m) => m.GameOpen);
export const AgentOpen = part((m) => m.AgentOpen);
export const LimitsOpen = part((m) => m.LimitsOpen);
export const ClockOpen = part((m) => m.ClockOpen);
export const PhotoOpen = part((m) => m.PhotoOpen);
