// The steps of an editor that changes the profile directly: how many of the app's one history are its own (ownSteps.ts), what is said
// once a change counts, and the one message with its way back. The editor of an own widget has a richer form of the same, because a
// ready-made widget can take the place of the person's own (WidgetEditor.tsx).
import "../locales/en-editors";
import { useEffect, useEffectEvent, useLayoutEffect, useReducer, useRef, useState } from "react";
import { useHistory } from "../DeckContext";
import { t } from "../i18n";
import { writeTyped } from "./controls";
import { ownSteps, type Kept } from "./ownSteps";
import { keepFocus } from "./way";

/** `undo`: it is about a change that takes something away; its "Rückgängig" always means the last step. */
export interface Notice { text: string; undo?: boolean }

export function useSteps({ undo: back, redo: forth, steps: own }: { undo: () => void; redo: () => void; steps?: Kept }) {
  const deck: Kept = useHistory(), history = own ?? deck, [steps, setSteps] = useState({ history, back: 0, forth: 0 });
  if (steps.history !== history) setSteps({ ...ownSteps(steps.history, history, steps), history });
  const [changed, setChanged] = useState(false), [said, say] = useState(""), [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    if (!notice) return;
    let timer = 0;
    // Not while the keyboard stands on its button.
    const wait = () => { timer = window.setTimeout(() => { if (document.querySelector(".we-notice")?.contains(document.activeElement)) wait(); else setNotice(null); }, notice.undo ? 12_000 : 7000); };
    wait();
    return () => window.clearTimeout(timer);
  }, [notice]);
  // Whether the profile took a change is known once it is drawn: it refuses what is too large, and says so itself.
  const waiting = useRef<{ was: Kept; then?: () => void; back?: boolean } | null>(null), [, look] = useReducer((n: number) => n + 1, 0);
  const taken = useEffectEvent(() => {
    const made = waiting.current;
    waiting.current = null;
    if (!made || made.was === history) return;
    setChanged(true);
    made.then?.();
    if (made.back) stepBack();
  });
  useLayoutEffect(() => { taken(); });
  /** `write` changes the profile; `then`: once that counts. */
  const change = (write: () => void, then?: () => void) => {
    waiting.current = { was: waiting.current?.was ?? history, then };
    setNotice(null);
    write();
    look();
  };
  const stepBack = () => { setNotice(null); if (steps.back) { back(); say(t("Rückgängig gemacht")); } };
  const undo = () => {
    keepFocus();
    // A word that still waits is a step of its own, which there is once the profile took it.
    writeTyped();
    if (waiting.current) waiting.current.back = true; else stepBack();
  };
  const redo = () => { keepFocus(); setNotice(null); if (steps.forth) { forth(); say(t("Wiederholt")); } };
  return { change, undo, redo, canUndo: steps.back > 0, canRedo: steps.forth > 0, changed, said, say, notice, setNotice, /** A change is on its way. */ busy: () => !!waiting.current };
}
