// The Standby's own background and its photo note (StandbyBackdrop.tsx), loaded the first time a Standby with one shows
// (App.tsx) or its settings show a preview (StandbySettings.tsx): one loader for both, on the PC only. Loaded nowhere
// else (neither statically), so its file stays its own and the phone page never counts it (bundleBudget.ts,
// notOnPhoneParts; a device shows its views as cards, remote/DeviceViews.tsx).
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";

const load = notOnPhone("standby/StandbyBackdrop.tsx", () => import("./StandbyBackdrop"));
export const StandbyBackdrop = lazyPart(() => load().then((m) => m.StandbyBackdrop));
export const StandbyPhotoHint = lazyPart(() => load().then((m) => m.StandbyPhotoHint));
