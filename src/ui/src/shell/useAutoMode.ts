import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSnapshotStore } from "../DeckContext";
import { useDemand } from "../featureHooks";
import { discordForAutoMode } from "../hostInterest";
import { detectMode, nextMode, type ModeState } from "../modes";
import { hasTimeTrigger } from "../modeTriggers";
import { addBreadcrumb } from "../report/breadcrumbs";
import type { Mode, Profile } from "../types";

/** The view shown and the automatic change between views (modes.ts). The rules are checked on every host update
 * without rendering the caller (nextMode returns the same state while nothing changes), and every half minute while a
 * view has its own time window, which starts and ends without a host update. A view picked by hand stays until the
 * detected activity changes; nothing changes while the layout editor is open. */
export function useAutoMode(settings: Profile["settings"], editing: boolean) {
  const store = useSnapshotStore();
  const [modeState, setModeState] = useState<ModeState>({
    current: "standard",
    candidate: "standard",
    since: Date.now(),
  });
  const [manualActivity, setManualActivity] = useState<Mode | null>(null);
  // The automatic Discord view needs the voice state, so the host keeps checking it while that rule can apply.
  useDemand("discord", discordForAutoMode(settings));
  useEffect(() => {
    if (editing) return;
    if (!settings.autoMode) { if (manualActivity !== null) setManualActivity(null); return; }
    const evaluate = () => {
      const snapshot = store.get();
      const activity = detectMode(snapshot, settings);
      if (manualActivity === activity) return;
      if (manualActivity !== null) setManualActivity(null);
      setModeState(state => nextMode(state, snapshot, settings, Date.now()));
    };
    evaluate();
    const timer = hasTimeTrigger(settings.modeRules?.triggers) ? window.setInterval(evaluate, 30_000) : undefined;
    const unsubscribe = store.subscribe(evaluate);
    return () => { unsubscribe(); if (timer !== undefined) window.clearInterval(timer); };
  }, [store, settings, editing, manualActivity]);
  // The settings of the last render, so selectMode stays one function (the tour's actions keep it).
  const latestSettings = useRef(settings);
  useLayoutEffect(() => { latestSettings.current = settings; }, [settings]);
  /** Shows `value` now; the automatic change resumes when the activity detected at this moment changes. */
  const selectMode = useCallback((value: Mode) => {
    setModeState({ current: value, candidate: value, since: Date.now() });
    setManualActivity(detectMode(store.get(), latestSettings.current));
  }, [store]);
  // "Problem melden" remembers the view shown (its id), whether chosen by hand or automatically.
  const mode = modeState.current;
  useEffect(() => { addBreadcrumb("nav", "view", mode); }, [mode]);
  const now = useRef({ mode, manualActivity });
  useLayoutEffect(() => { now.current = { mode, manualActivity }; }, [mode, manualActivity]);
  /** Remembers the view shown; the answer brings it back, still picked by hand or by itself (the what's-new tour, App.tsx). */
  const keepView = useCallback(() => {
    const { mode: current, manualActivity: picked } = now.current;
    return () => { setModeState({ current, candidate: current, since: Date.now() }); setManualActivity(picked); };
  }, []);
  return { mode, selectMode, keepView };
}
