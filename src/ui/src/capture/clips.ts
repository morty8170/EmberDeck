// The sign for the last seconds and when it shows, once for the two bars of which one is always there on the PC: the menu bar
// (shell/Dock.tsx) and, where "Handy & Tablet" is the whole window, that window's own (devices/studio/TopBar.tsx).
import { useSnapshot } from "../DeckContext";
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";
import { keepsSeconds } from "./captureGrammar";

export const ClipSign = lazyPart(notOnPhone("capture/ClipSign.tsx", () => import("./ClipSign").then((m) => m.ClipSign)), { instead: () => null });
/** Seconds of a screen lie in memory ("kept"), or may at any time ("on"): the sign's place stays free. */
export const useClips = () => useSnapshot(({ capture }) => { const replay = capture?.replay; return !replay ? "" : keepsSeconds(replay) ? "kept" : replay.mode !== "off" && replay.holds ? "on" : ""; });
