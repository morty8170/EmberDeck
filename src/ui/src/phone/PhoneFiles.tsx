// 0.36 base: the files lane builds this card's part
// The photos and files that came from the phone, on "Vom Handy" (PhoneCard.tsx).
import type { PartState } from "./phoneFace";

/** Whether the part is set up and has something to show. */
export const usePhoneFiles = (): PartState => "empty";

/** Shown only while `usePhoneFiles` says "filled". */
export function PhoneFiles() {
  return null;
}
