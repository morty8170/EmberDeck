// What "Vom Handy" shows (PhoneCard.tsx). Pure, tested in phoneCard.test.tsx.
import type { FolderWord, PhoneFiles, PhoneNotices, PhoneWay } from "./phoneState";

/** A part of the card: "loading": the host has not said anything yet; "unset": no phone may send it; "empty": one may, but nothing
 * came yet; "filled": it has something to show. */
export type PartState = "loading" | "unset" | "empty" | "filled";
export type PhonePart = "notices" | "files";

/** The parts that have something, the notifications first: one alone has the whole card. Without any a sentence: "empty" when nothing
 * came yet, "unset" when no part can get anything. Null: the person does not want that part on this card. */
export function phoneFace(notices: PartState | null, files: PartState | null): PhonePart[] | Exclude<PartState, "filled"> {
  const parts: PhonePart[] = [];
  if (notices === "filled") parts.push("notices");
  if (files === "filled") parts.push("files");
  if (parts.length) return parts;
  const states = [notices, files].filter((state) => state !== null);
  return states.includes("empty") ? "empty" : states.includes("loading") ? "loading" : "unset";
}

export const noticesState = (phone: PhoneNotices | undefined): PartState => !phone ? "loading" : phone.count > 0 ? "filled" : phone.way === "ready" ? "empty" : "unset";
/** The folder takes nothing: the card says so, for files would stay away without a word. ("unknown" is over in a moment.) */
export const folderTrouble = ({ folder, way }: { folder: FolderWord; way: PhoneWay }) => way === "ready" && folder !== "fine" && folder !== "unknown";
export const filesState = (files: PhoneFiles | undefined): PartState => !files ? "loading" : files.count || files.running.length || folderTrouble(files) ? "filled" : files.way === "ready" ? "empty" : "unset";
/** Why nothing can come: what the first of the wanted parts says. */
export const wayOf = (...ways: (PhoneWay | undefined | false)[]): PhoneWay => ways.find((way): way is PhoneWay => !!way && way !== "ready") ?? "ready";
