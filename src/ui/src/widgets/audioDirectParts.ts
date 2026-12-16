// The audio widgets' direct controls (AudioDirect.tsx, lane L9x) as lazy parts, with one shared load: only a phone or
// tablet whose card uses the direct controls loads them, never the PC's panel (its start stays as it was). Also what each
// widget's normal controls need in a card (CSS px at --font-scale 1, widgets/direct/README.md) – first values, to be
// measured on the phone fit bench.
import { lazyPart } from "../lazyPart";

const load = () => import("./AudioDirect");
export const VolumeDirect = lazyPart(() => load().then((m) => m.VolumeDirect));
export const MicDirect = lazyPart(() => load().then((m) => m.MicDirect));
export const MixerDirect = lazyPart(() => load().then((m) => m.MixerDirect));
export const AudioDevicesDirect = lazyPart(() => load().then((m) => m.AudioDevicesDirect));

/** The volume tile with its name, − / + and the bar. */
export const volumeNormalSize = { width: 180, height: 110 } as const;
/** The microphone tile with its title and state. */
export const micNormalSize = { width: 120, height: 100 } as const;
/** The mixer card's faders: two whole strips with their name and mute button. */
export const mixerNormalSize = { width: 180, height: 220 } as const;
/** The audio devices' list: two whole entries. */
export const audioDevicesNormalSize = { width: 200, height: 140 } as const;
