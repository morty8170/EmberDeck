// The fader for a part that is there at the start or often without one: it comes when it is first shown.
import { inCard, lazyPart } from "../../lazyPart";

export const LateFader = lazyPart(() => import("./Fader").then((m) => m.Fader), inCard);
