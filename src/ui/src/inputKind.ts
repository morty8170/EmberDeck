// The kind of input used last: touch (or pen), mouse or keyboard. A search field that would take the focus when its
// window opens leaves that out after a touch: on the panel the focus would pull the keyboard to EmberDeck (and may
// raise the Windows touch keyboard) although nobody is about to type.
//
// It also decides, for the whole interface, whether a focus frame or a hover look may show. The browser alone leaves both
// behind after a tap: :hover stays at the last touch (on a PC with a mouse the page even counts as one that hovers), and
// :focus-visible matches what gets the focus back when a window closes, once any key was pressed, a letter on the on-screen
// keyboard or a volume key included. So <html> carries
//   data-ring   while the keyboard moves about the page, and while a text field has the focus,
//   data-hover  while a mouse that really moves is over the page,
// and the build ties every :focus-visible and :hover of the stylesheets to them (inputStates.ts).
import { isTextField } from "./keyboardFocus";

type InputKind = "touch" | "mouse" | "keyboard";
let last: InputKind = "mouse";
/** The keyboard moves about the page (true until something is tapped or clicked). */
let moving = true;
/** The last pointer was a finger or a pen: keys in a text field may come from an on-screen keyboard. */
let finger = false;
let mouseOver = false;

/** Keys nobody moves about the page with: modifiers, sound, brightness, an on-screen keyboard's unnamed keys, a phone's own. */
const quiet = /^(?:Shift|Control|Alt|AltGraph|Meta|Fn|FnLock|CapsLock|NumLock|ScrollLock|Unidentified|Process|Dead|GoBack|GoHome|Power|Sleep|WakeUp|(?:Audio|Media|Brightness|Browser|Launch)\w*)$/;
/** Keys that write into a field. */
const writes = (key: string) => key.length === 1 || key === "Enter" || key === "Backspace" || key === "Delete";
const inTextField = () => isTextField(document.activeElement as HTMLElement | null);

const showRing = () => { document.documentElement.toggleAttribute("data-ring", moving || inTextField()); };
const hovers = (mouse: boolean) => { if (mouse !== mouseOver) document.documentElement.toggleAttribute("data-hover", mouseOver = mouse); };

if (typeof window !== "undefined") {
  const on = { capture: true, passive: true };
  window.addEventListener("pointerdown", (event) => {
    finger = event.pointerType === "touch" || event.pointerType === "pen";
    last = finger ? "touch" : "mouse";
    moving = false;
    showRing();
    hovers(!finger);
  }, on);
  window.addEventListener("pointermove", (event) => { hovers(event.pointerType === "mouse"); }, on);
  window.addEventListener("keydown", (event) => {
    last = "keyboard";
    // The page's own Escape (the phone's back closes a window with it) is no key somebody pressed.
    if (!event.isTrusted || quiet.test(event.key) || (finger && writes(event.key) && inTextField())) return;
    moving = true;
    showRing();
  }, on);
  window.addEventListener("focusin", showRing, on);
  showRing();
}

export const lastInputWasTouch = () => last === "touch";
