// What "Vom Handy" shows (PhoneCard.tsx). Pure, tested in phoneCard.test.tsx.

/** A part of the card: "unset": nobody has set it up; "empty": set up, but nothing came yet; "filled": it has something. */
export type PartState = "unset" | "empty" | "filled";
export type PhonePart = "notices" | "files";

/** The parts that have something, the notifications first: one alone has the whole card. Without any a sentence: "empty"
 * when nothing came yet, "unset" when no part is set up. */
export function phoneFace(notices: PartState, files: PartState): PhonePart[] | "empty" | "unset" {
  const parts: PhonePart[] = [];
  if (notices === "filled") parts.push("notices");
  if (files === "filled") parts.push("files");
  if (parts.length) return parts;
  return notices === "unset" && files === "unset" ? "unset" : "empty";
}
