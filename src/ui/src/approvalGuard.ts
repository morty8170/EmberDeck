// The approval dialog opens by itself, possibly while a finger is already on the panel. Approving buttons only work
// after a short arming time and only for a press that started on them after the dialog was there; declining, cancelling
// and "decide later" work at once.
export const approvalArmMs = 1000;
const approving = new Set(["accept", "acceptForSession", "answer"]);

export function isApproving(choice: string): boolean {
  return approving.has(choice);
}

/**
 * Whether a click on a choice counts. `pressedChoice`: the choice a pointer went down on since the dialog opened (null
 * if none); `viaPointer`: the click came from a mouse, pen or touch (keyboard clicks report no pointer).
 */
export function approvalClickAllowed(choice: string, armed: boolean, pressedChoice: string | null, viaPointer: boolean): boolean {
  if (!isApproving(choice)) return true;
  if (!armed) return false;
  return !viaPointer || pressedChoice === choice;
}
