// What the keys for captures do on the PC, the same on a capture card (CaptureCard.tsx) and on the Gaming page (gaming/PanelKeys.tsx): how
// each stands right now, what a tap does, and the quiet layer it may open (CaptureLayers.tsx). How they are drawn is each place's own.
import { useContext, useEffect, useState, type ReactNode } from "react";
import { useDeckActions } from "../DeckContext";
import { inCard, lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";
import { StillPreviewContext } from "../widgetContext";
import { AREA } from "./captureGrammar";
import { captureFace, cardKeys, keyName, nextChange } from "./captureKeys";
import type { CaptureLayer } from "./CaptureLayers";
import { canKeep } from "./captureSaid";
import { spokenKey } from "./captureSpoken";
import { useCaptureStage } from "./captureStage";
import type { CaptureState } from "./captureTypes";
import type { ShownKey } from "./KeyTile";

const CaptureLayers = lazyPart(notOnPhone("capture/CaptureLayers.tsx", () => import("./CaptureLayers").then((m) => m.CaptureLayers)), inCard);

/** The time as the keys need it: again when a word on one has had its time, and once a second while the level of a clip rises. */
function useNow(state: CaptureState, longest: number): number {
  const [, again] = useState(0), now = Date.now(), wait = nextChange(state, now, longest), until = wait === null ? 0 : now + wait;
  useEffect(() => {
    if (!until) return;
    const timer = window.setTimeout(() => again((n) => n + 1), Math.max(0, until - Date.now()) + 5);
    return () => window.clearTimeout(timer);
  }, [until]);
  return now;
}

export interface CaptureTaps {
  keys: ShownKey[]; now: number;
  /** Which captures a key speaks for (captureStage.ts). */
  answers: (key: string) => (asked: string) => boolean;
  tap: (key: ShownKey) => void;
  /** The view of the last captures, from `id` on. */
  open: (id?: string, ask?: boolean) => void;
  openKeys: () => void;
  /** The PC can keep the last seconds at all, so the view has their switch. */
  switches: boolean;
  /** A picture of a card only: nothing happens. */
  still: boolean;
  layer: ReactNode;
}
/** `scale`: the person's text size on this place. */
export function useCaptureTaps(chosen: readonly string[] | undefined, state: CaptureState, scale: number): CaptureTaps {
  const { run } = useDeckActions(), still = useContext(StillPreviewContext);
  const all = cardKeys(chosen, state), now = useNow(state, Math.max(0, ...all.map(({ seconds }) => seconds ?? 0))), answers = useCaptureStage(all.map(({ key }) => key), still);
  const keys = all.map((one): ShownKey => {
    const name = keyName(one, all), face = captureFace(one, state, now, answers(one.key));
    return { at: one, name, face, spoken: (short, line) => spokenKey(one, short, line, face.words?.[0]) };
  });

  // The layer closes when Windows is locked: what it shows must not lie open afterwards.
  const [layer, setLayer] = useState<CaptureLayer | null>(null);
  useEffect(() => setLayer(null), [state.since]);
  // Saved meanwhile, or its time is over.
  const waits = !!state.waiting;
  useEffect(() => { if (!waits) setLayer((old) => old?.about === "unsaved" ? null : old); }, [waits]);
  // A picture of EmberDeck itself is taken before the layer lies on it.
  const [soon, setSoon] = useState(false);
  useEffect(() => { if (!waits) setSoon(false); }, [waits]);
  useEffect(() => { if (!soon) return; const timer = window.setTimeout(() => { setSoon(false); setLayer((old) => old ?? { about: "unsaved" }); }, 600); return () => window.clearTimeout(timer); }, [soon]);
  const tap = ({ at: { key, seconds, screen }, face }: ShownKey) => {
    if (still) return;
    switch (face.tap) {
      case "why": return setLayer({ about: "why", topic: face.why! });
      case "unsaved":
        // The key still does what stands on it, or the next moment would be lost to the trouble with the one before. Not when as much waits as
        // there is room for: a further one would push out the oldest.
        if (key !== AREA && (state.waiting?.more ?? 0) < 2) void (seconds ? run("capture.clip", { seconds }) : run("capture.shot", { key }));
        return screen?.deck ? setSoon(true) : setLayer({ about: "unsaved" });
      case "screen": return setLayer({ about: "screen", key });
      case "ask": return setLayer({ about: "ask" });
      case "start": return void run("capture.replay", { mode: "last" });
      case "save": return void run("capture.clip", { seconds: seconds! });
      case "area": return void run("capture.area");
      case "cancel": return void run("capture.cancel");
      case "shoot": return void run("capture.shot", { key });
    }
  };
  return { keys, now, answers, tap, still, switches: canKeep(state),
    open: (id, ask) => { if (!still) setLayer({ about: "view", id, ask }); }, openKeys: () => { if (!still) setLayer({ about: "keys" }); },
    layer: layer && <CaptureLayers layer={layer} state={state} keys={keys} scale={scale} onTap={tap} onLayer={setLayer} onClose={() => setLayer(null)} /> };
}
