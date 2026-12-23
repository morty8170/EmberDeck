// Removing something with content takes a second tap (like deleting a page in the dock); empty things go at once.
export const confirmWindowMs = 3500;

/** A dialog that has just opened: how long its confirming button and a tap beside it do nothing yet, so the second tap of
 * a double tap on the button that opened it neither confirms nor closes it (dialogs/Dialog.tsx). */
export const confirmArmMs = 450;

/** "arm": show "Wirklich?" and wait for a second tap within confirmWindowMs; "remove": remove now. */
export function removalStep(hasContent: boolean, armed: boolean): "arm" | "remove" {
  return hasContent && !armed ? "arm" : "remove";
}
