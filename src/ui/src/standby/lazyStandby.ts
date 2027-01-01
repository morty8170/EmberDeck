// The PC's Standby: the page "Klassisch", the notice and way back over the other templates and the stage around both
// (PanelStandby.tsx), and its own background with the photo note (StandbyBackdrop.tsx). Loaded the first time a Standby shows
// (App.tsx) or its settings show a preview (StandbySettings.tsx), on the PC only and nowhere statically, so their files stay
// their own and the phone page never counts them (bundleBudget.ts, notOnPhoneParts; a device has remote/DeviceStandby.tsx).
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";

const load = notOnPhone("standby/StandbyBackdrop.tsx", () => import("./StandbyBackdrop"));
export const StandbyBackdrop = lazyPart(() => load().then((m) => m.StandbyBackdrop));
export const StandbyPhotoHint = lazyPart(() => load().then((m) => m.StandbyPhotoHint));

const loadPage = notOnPhone("standby/PanelStandby.tsx", () => import("./PanelStandby"));
export const PanelStandby = lazyPart(() => loadPage().then((m) => m.PanelStandby));
export const StandbyFoot = lazyPart(() => loadPage().then((m) => m.StandbyFoot), { frame: () => null });
export const StandbyStage = lazyPart(() => loadPage().then((m) => m.StandbyStage));
