// What <html> says about the last input (inputKind.ts): data-ring while the keyboard's frame may show, data-hover while a real
// mouse is over the page. The stylesheets ask for both (inputStates.ts), so a tap leaves neither behind.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lastInputWasTouch } from "./inputKind";

const root = document.documentElement;
const ring = () => root.hasAttribute("data-ring"), hover = () => root.hasAttribute("data-hover");
const pointer = (type: "pointerdown" | "pointermove", pointerType: string) => document.body.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType }));
/** A key a person presses; the page's own (`trusted` false) are what closes a window with the phone's back. */
const key = (name: string, trusted = true) => {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true });
  Object.defineProperty(event, "isTrusted", { value: trusted });
  (document.activeElement ?? document.body).dispatchEvent(event);
};
const add = <K extends "button" | "input">(tag: K) => { const el = document.createElement(tag); document.body.append(el); return el; };

beforeEach(() => { key("Tab"); });
afterEach(() => { document.body.replaceChildren(); });

describe("the kind of the last input", () => {
  it("shows the frame until something is tapped or clicked, and again with the next key", () => {
    expect(ring()).toBe(true);
    for (const kind of ["touch", "pen", "mouse"]) for (const name of ["Tab", "ArrowDown", "Enter", "Escape", " ", "a"]) {
      pointer("pointerdown", kind);
      expect(ring(), kind).toBe(false);
      key(name);
      expect(ring(), `${kind}, then ${name}`).toBe(true);
    }
  });

  it("is not moved by keys nobody moves about the page with", () => {
    pointer("pointerdown", "touch");
    for (const name of ["Shift", "Control", "Alt", "AltGraph", "Meta", "CapsLock", "AudioVolumeUp", "AudioVolumeMute", "MediaPlayPause", "BrightnessUp", "Unidentified", "Process", "GoBack"]) key(name);
    expect(ring()).toBe(false);
    // The phone's back closes a window with an Escape of the page's own.
    key("Escape", false);
    expect(ring()).toBe(false);
  });

  it("always shows the frame of a text field, and typing into a tapped one changes nothing for what gets the focus next", () => {
    const button = add("button"), field = add("input");
    pointer("pointerdown", "touch");
    button.focus();
    expect(ring()).toBe(false);
    field.focus();
    expect(ring()).toBe(true);
    for (const name of ["M", "i", " ", "Backspace", "Enter"]) key(name);
    button.focus();
    expect(ring(), "back on the button").toBe(false);
    for (const name of ["Tab", "ArrowDown", "Escape"]) {
      pointer("pointerdown", "touch");
      field.focus();
      key(name);
      button.focus();
      expect(ring(), `left with ${name}`).toBe(true);
    }
  });

  it("takes Enter in a field that was clicked as a key of the keyboard", () => {
    const button = add("button"), field = add("input");
    pointer("pointerdown", "mouse");
    field.focus();
    key("Enter");
    button.focus();
    expect(ring()).toBe(true);
  });

  it("keeps the frame for somebody who came to the field with the keyboard", () => {
    const button = add("button"), field = add("input");
    pointer("pointerdown", "mouse");
    key("Tab");
    field.focus();
    key("a");
    key("Enter");
    button.focus();
    expect(ring()).toBe(true);
  });

  it("knows a mouse over the page only by its own movement", () => {
    pointer("pointermove", "mouse");
    expect(hover()).toBe(true);
    pointer("pointerdown", "mouse");
    expect(hover()).toBe(true);
    for (const kind of ["touch", "pen"]) {
      pointer("pointermove", "mouse");
      pointer("pointerdown", kind);
      expect(hover(), kind).toBe(false);
      pointer("pointermove", kind);
      expect(hover(), kind).toBe(false);
    }
  });

  it("still tells whether the last input was a finger", () => {
    pointer("pointerdown", "touch");
    expect(lastInputWasTouch()).toBe(true);
    pointer("pointerdown", "mouse");
    expect(lastInputWasTouch()).toBe(false);
    pointer("pointerdown", "pen");
    expect(lastInputWasTouch()).toBe(true);
    key("a");
    expect(lastInputWasTouch()).toBe(false);
  });
});
