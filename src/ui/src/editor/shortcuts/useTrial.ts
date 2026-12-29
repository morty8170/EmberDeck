// "Ausprobieren": the button really does it, once, and every step says how it ended. A step that would end the Windows session is left
// out, so trying never turns the PC off.
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { subscribe } from "../../bridge";
import type { StepOutcome } from "../../commands";
import { useDeckActions } from "../../DeckContext";
import type { Shortcut } from "../../types";
import { endsSession, stepsOf, withSteps } from "./steps";

export type Outcome = Pick<StepOutcome, "state" | "error">;
export interface Trial { /** How each step stands, by its place in the whole shortcut; missing: not tried. */ states: ReadonlyMap<number, Outcome>; running: boolean; start: (from?: number) => void; stop: () => void }

export function useTrial(shortcut: Shortcut): Trial {
  const { run } = useDeckActions(), steps = stepsOf(shortcut), key = JSON.stringify(steps);
  const [tried, setTried] = useState<{ key: string; states: ReadonlyMap<number, Outcome>; running: boolean }>({ key, states: new Map(), running: false });
  /** What of the shortcut runs now: place in the run -> place in the shortcut. */
  const places = useRef<readonly number[] | null>(null), there = useRef(true);
  useEffect(() => { there.current = true; return () => { there.current = false; }; }, []);
  const heard = useEffectEvent(({ id, index, state }: { id: string | null; index: number; state: StepOutcome["state"] }) => {
    const at = id === shortcut.id ? places.current?.[index] : undefined;
    if (at !== undefined) setTried((old) => ({ ...old, states: new Map(old.states).set(at, { state }) }));
  });
  useEffect(() => subscribe("step", (event) => heard(event)), []);
  // Something else to do: what was tried says nothing about it.
  const now = tried.key === key || tried.running ? tried : { states: new Map<number, Outcome>(), running: false };
  const start = (from = 0) => {
    if (places.current) return;
    const own = steps.map((step, i) => ({ step, i })).filter(({ step, i }) => i >= from && !endsSession(step));
    if (!own.length) return;
    places.current = own.map(({ i }) => i);
    setTried({ key, running: true, states: new Map([...now.states].filter(([i]) => i < from)) });
    void run("shortcut.try", withSteps(shortcut, own.map(({ step }) => step))).then((answer) => {
      const at = places.current!;
      places.current = null;
      if (!there.current) return;
      setTried((old) => {
        const states = new Map(old.states);
        // No answer at all (EmberDeck says why): nothing goes on turning.
        for (const i of at) if (states.get(i)?.state === "running") states.delete(i);
        for (const { index, state, error } of Array.isArray(answer) ? answer : []) if (at[index] !== undefined) states.set(at[index]!, { state, error });
        return { key, running: false, states };
      });
    });
  };
  return { states: now.states, running: now.running, start, stop: () => { void run("shortcut.cancel", { id: shortcut.id }); } };
}
