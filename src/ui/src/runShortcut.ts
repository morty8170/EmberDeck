import type { Run } from "./DeckContext";
import type { Shortcut } from "./types";

/** A tap on a shortcut at the PC, on its tile or a button of a built widget: one way for everything, a Windows page too, so the host
 * asks where it has to (Services/Steps/StepRunner.cs). */
export const runShortcut = (run: Run, shortcut: Shortcut) => run("shortcut.run", shortcut);
