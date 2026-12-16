// Parts only phones and tablets show (lane L8b), loaded the first time they are needed (lazyPart.tsx), so the panel's start
// bundle stays as it was (bundleBudget.ts, ruling R11): the question before a marked start and the music row of an idle
// media card. The panel never renders them.
import { lazyPart } from "../lazyPart";

/** The question before a start the PC marked "Vor dem Ausführen bestätigen" (DeviceAsk.tsx). */
export const DeviceAskDialog = lazyPart(() => import("./DeviceAsk").then((m) => m.DeviceAskDialog));
/** Resume or open a music app on the PC from an idle media card (DeviceMusic.tsx). */
export const DeviceMusic = lazyPart(() => import("./DeviceMusic").then((m) => m.DeviceMusic));
