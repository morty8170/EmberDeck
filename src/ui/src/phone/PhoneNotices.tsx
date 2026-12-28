// 0.36 base: the notices lane builds this card's part
// The phone's notifications on "Vom Handy" (PhoneCard.tsx). They stay on this PC: no other device ever gets one.
import type { PartState } from "./phoneFace";

/** Whether the part is set up and has something to show. */
export const usePhoneNotices = (): PartState => "empty";

/** Shown only while `usePhoneNotices` says "filled". */
export function PhoneNotices() {
  return null;
}
