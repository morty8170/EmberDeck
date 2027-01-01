// The PC's mixer and volume card as late parts with one shared load (AudioPanel.tsx): they come with the first card or window that
// shows one, so the start stays small. A phone or tablet has its own (audioDirectParts.ts) and never loads them.
import { inCard, lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";

const load = notOnPhone("widgets/AudioPanel.tsx", () => import("./AudioPanel"));
export const MixerBoard = lazyPart(() => load().then((m) => m.MixerBoard), inCard);
export const VolumePanel = lazyPart(() => load().then((m) => m.VolumePanel), inCard);
export const LargeMixer = lazyPart(() => load().then((m) => m.LargeMixer));
