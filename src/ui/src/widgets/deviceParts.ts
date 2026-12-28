// Parts only phones and tablets show (lane L8b), loaded the first time they are needed (lazyPart.tsx), so the panel's start
// bundle stays as it was (bundleBudget.ts, ruling R11): the question before a marked start and the media card while nothing
// plays. The panel never renders them.
import { lazyPart } from "../lazyPart";

/** The question before a start with "Jedes Mal fragen", or one out of a file (DeviceAsk.tsx). */
export const DeviceAskDialog = lazyPart(() => import("./DeviceAsk").then((m) => m.DeviceAskDialog));
/** The media card while nothing plays: resume or open a music app on the PC (DeviceMusic.tsx). */
export const DeviceMusic = lazyPart(() => import("./DeviceMusic").then((m) => m.DeviceMusic));
