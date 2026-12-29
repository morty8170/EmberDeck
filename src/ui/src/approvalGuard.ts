// The approval dialog opens by itself, possibly while a finger is already on the panel. Approving buttons only work
// after a short arming time and only for a press that started on them after the dialog was there; declining, cancelling
// and "decide later" work at once.
export const approvalArmMs = 1000;
const approving = new Set(["accept", "acceptForSession", "answer"]);

export function isApproving(choice: string): boolean {
  return approving.has(choice);
}

/** The one rule for every button that must not be hit by chance (also armed.ts): not before it is armed, and not by a press that began before that.
 * `began`: it began on the button after it, before it, or null: a click without a press. That one `counts` from the keyboard, and in a window
 * the person opened also from assistive technology; in one that came by itself it may be a finger that was down before. */
export const pressCounts = (armed: boolean, began: boolean | null, counts: boolean) => armed && (began ?? counts);

/**
 * Whether a click on a choice counts. `pressedChoice`: the choice a pointer went down on since the dialog opened (null
 * if none); `viaPointer`: the click came from a mouse, pen or touch (keyboard clicks report no pointer).
 */
export function approvalClickAllowed(choice: string, armed: boolean, pressedChoice: string | null, viaPointer: boolean): boolean {
  return !isApproving(choice) || pressCounts(armed, pressedChoice === choice || null, !viaPointer);
}
