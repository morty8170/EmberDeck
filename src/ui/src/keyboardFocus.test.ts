import { afterEach, describe, expect, it, vi } from "vitest";
import { needsKeyboard, watchKeyboardFocus, type FocusTarget } from "./keyboardFocus";

const body = {};
const element = (tagName: string, extra: Partial<FocusTarget> = {}, inDialog = false): FocusTarget =>
  ({ tagName, closest: () => (inDialog ? {} : null), ownerDocument: { body }, ...extra });

describe("keyboard focus on the panel", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("needs the keyboard only for editable text fields and inside dialogs", () => {
    expect(needsKeyboard(element("INPUT", { type: "text" }))).toBe(true);
    expect(needsKeyboard(element("input", { type: "search" }))).toBe(true);
    expect(needsKeyboard(element("TEXTAREA"))).toBe(true);
    expect(needsKeyboard(element("DIV", { isContentEditable: true }))).toBe(true);
    // Buttons, sliders, checkboxes and read-only fields work by tap; the game keeps the keyboard.
    expect(needsKeyboard(element("BUTTON"))).toBe(false);
    expect(needsKeyboard(element("INPUT", { type: "range" }))).toBe(false);
    expect(needsKeyboard(element("INPUT", { type: "checkbox" }))).toBe(false);
    expect(needsKeyboard(element("INPUT", { type: "text", readOnly: true }))).toBe(false);
    expect(needsKeyboard(element("TEXTAREA", { disabled: true }))).toBe(false);
    // Anything focused inside an open dialog (approval, settings) may use the keyboard.
    expect(needsKeyboard(element("BUTTON", {}, true))).toBe(true);
    expect(needsKeyboard(null)).toBe(false);
    expect(needsKeyboard({ tagName: "BODY", closest: () => null, ownerDocument: { body } } as FocusTarget)).toBe(false);
  });

  it("reports only changes, after the focus has settled", () => {
    vi.useFakeTimers();
    const listeners = new Map<string, () => void>();
    const doc = {
      activeElement: null as FocusTarget | null,
      addEventListener: (type: string, listener: () => void) => { listeners.set(type, listener); },
      removeEventListener: (type: string) => { listeners.delete(type); },
    };
    const reports: boolean[] = [];
    const stop = watchKeyboardFocus((needed) => reports.push(needed), doc);
    const move = (to: FocusTarget | null) => { listeners.get("focusout")?.(); doc.activeElement = to; listeners.get("focusin")?.(); };

    move(element("INPUT", { type: "text" }));
    vi.advanceTimersByTime(50);
    expect(reports).toEqual([true]);
    // From one field to the next (through the body for a moment): no report, no flicker.
    doc.activeElement = { tagName: "BODY", closest: () => null, ownerDocument: { body } } as FocusTarget;
    listeners.get("focusout")?.();
    doc.activeElement = element("TEXTAREA");
    listeners.get("focusin")?.();
    vi.advanceTimersByTime(50);
    expect(reports).toEqual([true]);
    move(element("BUTTON"));
    vi.advanceTimersByTime(50);
    expect(reports).toEqual([true, false]);
    stop();
    expect(listeners.size).toBe(0);
  });
});
