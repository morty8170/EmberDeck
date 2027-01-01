// The audio cards of a phone or tablet (AudioDirect.tsx) as lazy parts with one shared load, never on the PC's panel (its
// start stays as it was). Also what the microphone's normal controls need in a card (CSS px at --font-scale 1,
// widgets/direct/README.md), measured on the phone fit bench (Test-Fit.ps1 -Target phone -NormalSizes).
import { lazyPart } from "../lazyPart";

const load = () => import("./AudioDirect");
export const VolumeCard = lazyPart(() => load().then((m) => m.VolumeCard));
export const VolumeDeviceTile = lazyPart(() => load().then((m) => m.VolumeDeviceTile));
export const MixerCard = lazyPart(() => load().then((m) => m.MixerCard));
export const MixerSheet = lazyPart(() => load().then((m) => m.MixerSheet));
export const AudioDevicesDirect = lazyPart(() => load().then((m) => m.AudioDevicesDirect));

/** The microphone tile with its title and state. */
export const micNormalSize = { width: 123, height: 59 } as const;
