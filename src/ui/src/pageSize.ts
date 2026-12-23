// The page's size as far as it says how a device is held. Some browsers on phones and tablets shorten the page while their
// on-screen keyboard is open: an upright phone would look turned, its dashboard would be drawn anew and the field with what
// was typed would be gone. While a text field has the focus and the width stays the same, the size of before counts.
import { isTextField } from "./keyboardFocus";
import { hostRole } from "./transport";

let settled = { width: 0, height: 0 };
export function pageSize(): { width: number; height: number } {
  const { innerWidth: width, innerHeight: height } = window;
  if (hostRole() === "remote" && width === settled.width && height < settled.height && isTextField(document.activeElement as HTMLElement | null)) return settled;
  return (settled = { width, height });
}
