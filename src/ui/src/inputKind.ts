// The kind of input used last: touch (or pen), mouse or keyboard. A search field that would take the focus when its
// window opens leaves that out after a touch: on the panel the focus would pull the keyboard to EmberDeck (and may
// raise the Windows touch keyboard) although nobody is about to type.
type InputKind = "touch" | "mouse" | "keyboard";
let last: InputKind = "mouse";

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (event) => { last = event.pointerType === "touch" || event.pointerType === "pen" ? "touch" : "mouse"; }, { capture: true, passive: true });
  window.addEventListener("keydown", () => { last = "keyboard"; }, { capture: true, passive: true });
}

export const lastInputWasTouch = () => last === "touch";
