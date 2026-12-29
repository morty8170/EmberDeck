// The icon of the program or game a button starts. The button is there at once, its icon a moment later: Windows reads them one after
// the other. It is no step of the history, and it does not take the place of a symbol or picture the person has chosen meanwhile.
import { useCallback } from "react";
import type { StepFields } from "../../actions/stepCheck";
import { useDeckActions } from "../../DeckContext";
import { pictureId, pictureOf } from "./ProgramPicture";
import { main, signOf, stepsOf, type Known } from "./steps";

/** `again`: also in place of the picture it has (its usual one is wanted back). */
export function usePaint(known: Known): (id: string, step: StepFields, again?: boolean) => void {
  const { run, update } = useDeckActions();
  return useCallback((id, step, again) => {
    const from = pictureId(step, known.programs);
    if (from === undefined) return;
    void pictureOf(run, from).then((icon) => {
      if (!icon) return;
      update((p) => {
        const one = p.shortcuts.find((shortcut) => shortcut.id === id), now = one && main(stepsOf(one));
        if (one && now!.type === step.type && now!.target === step.target && one.sign === signOf(step, known) && (again || !one.icon)) one.icon = icon;
      }, { history: false });
    });
  }, [run, update, known]);
}
