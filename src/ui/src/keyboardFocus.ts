// On the full-screen panel EmberDeck does not take the keyboard focus from the program in front (a game, an editor):
// taps and clicks reach the interface without activating its window. Only while a text field or a dialog is focused
// does the interface need the keyboard; it reports that to the host ("window.keyboard"), which then makes the deck a
// normal window and afterwards gives the focus back.

const textInputTypes = new Set(["", "text", "search", "email", "url", "tel", "password", "number", "date", "time", "datetime-local", "month", "week"]);
const dialogSelector = '[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open]';

/** The parts of a focused element that matter here (an Element in the page; a plain object in tests). */
export interface FocusTarget {
  tagName: string;
  closest(selector: string): unknown;
  type?: string;
  readOnly?: boolean;
  disabled?: boolean;
  isContentEditable?: boolean;
  ownerDocument?: { body: unknown } | null;
}

/** An editable text field: a phone or tablet shows its on-screen keyboard while it has the focus. */
export function isTextField(element: FocusTarget | null | undefined): boolean {
  if (!element) return false;
  const tag = element.tagName.toUpperCase();
  if (tag === "TEXTAREA") return !element.readOnly && !element.disabled;
  if (tag === "INPUT") return textInputTypes.has((element.type ?? "").toLowerCase()) && !element.readOnly && !element.disabled;
  return element.isContentEditable === true;
}

/** Whether the focused element needs the keyboard: an editable text field, or anything inside an open dialog. */
export function needsKeyboard(element: FocusTarget | null | undefined): boolean {
  if (!element || element === element.ownerDocument?.body) return false;
  return !!element.closest(dialogSelector) || isTextField(element);
}

interface FocusDocument {
  readonly activeElement: unknown;
  addEventListener(type: string, listener: () => void, capture: boolean): void;
  removeEventListener(type: string, listener: () => void, capture: boolean): void;
}

/** Follows the focus and calls `report` only when the need changes. Focus moving from one field to the next passes
 * through the page body for a moment; the check waits for the move to finish so the deck does not flicker. */
export function watchKeyboardFocus(report: (needed: boolean) => void, doc: FocusDocument = document): () => void {
  let last = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const check = () => {
    timer = undefined;
    const needed = needsKeyboard(doc.activeElement as FocusTarget | null);
    if (needed === last) return;
    last = needed;
    report(needed);
  };
  const schedule = () => { if (timer === undefined) timer = setTimeout(check, 30); };
  doc.addEventListener("focusin", schedule, true);
  doc.addEventListener("focusout", schedule, true);
  return () => {
    doc.removeEventListener("focusin", schedule, true);
    doc.removeEventListener("focusout", schedule, true);
    if (timer !== undefined) clearTimeout(timer);
  };
}
