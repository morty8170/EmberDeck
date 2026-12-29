// What "Vom Handy" shows (PhoneCard.tsx). Pure, tested in phoneCard.test.tsx.
import type { FileKind, FolderWord, PhoneFiles, PhoneNotices, PhoneWay } from "./phoneState";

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
/** Why nothing can come: what the first of the wanted parts says. The app is named only when nothing else is in the way. */
export const wayOf = (...ways: (PhoneWay | undefined | false)[]): PhoneWay => {
  const closed = ways.filter((way): way is PhoneWay => !!way && way !== "ready");
  return closed.find((way) => way !== "app") ?? closed[0] ?? "ready";
};

/* ---------------- what is coming in ---------------- */

/** Files that came one after the other: each with its kind, and whether it is there already. `since`: when the newest one before
 * them came. */
export interface Burst { since: number; files: ReadonlyMap<string, { kind: FileKind; there: boolean }> }
/** How long the line still speaks of them after the last one: a phone sends the next one a moment later. */
export const BURST_MS = 2000;

/** The burst with what the host says now; the same object when nothing changed. A file that is neither on its way nor in the list
 * was called off (the host never leaves a finished one out, RemoteFilesView.cs). */
export function nextBurst(before: Burst | null, { running, list }: Pick<PhoneFiles, "running" | "list">): Burst | null {
  if (!before && !running.length) return null;
  const since = before?.since ?? Math.max(0, ...list.map(({ at }) => Date.parse(at) || 0)), files = new Map(before?.files);
  const now = new Set(running.map(({ id }) => id)), listed = new Set(list.map(({ id }) => id));
  for (const { id, kind } of running) if (!files.has(id)) files.set(id, { kind, there: false });
  for (const { id, kind, at } of list) if (files.has(id) || Date.parse(at) > since) files.set(id, { kind, there: true });
  for (const [id, { there }] of files) if (!there && !now.has(id) && !listed.has(id)) files.delete(id);
  if (!files.size) return null;
  const same = before && files.size === before.files.size && [...files].every(([id, { there }]) => before.files.get(id)?.there === there);
  return same ? before : { since, files };
}
