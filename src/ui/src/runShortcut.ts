import type { Run } from "./DeckContext";
import type { Shortcut } from "./types";

/** A tap on a shortcut at the PC, on its tile or a button of a built widget: a Windows page opens, anything else runs in the
 * host with its questions. One with steps is a chain whatever its own kind says, as for the host and on a device. */
export const runShortcut = (run: Run, shortcut: Shortcut) =>
  shortcut.type === "system" && !shortcut.steps ? run("system.open", { name: shortcut.target }) : run("shortcut.run", shortcut);
