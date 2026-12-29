// "Aus Datei laden" of the widget editor. The host remembers what a file it has read could start (Services/Steps/ForeignSteps.cs)
// until it hears that the editor is done with the file. Every end goes through here and `fileDone` (DeckContext), which saves the
// profile first: what it holds of the file stays known as somebody else's, the rest is forgotten. Each file by its own number, never
// "the last one".
import { ownWork, markForeign, type Own } from "../actions/asking";
import type { CustomWidget } from "../custom";
import type { DeckActions, Run } from "../DeckContext";
import { newId } from "../ids";
import { markImportedCustom } from "../importMarks";
import { followNames, shareableShortcuts, type Homes } from "../profileShare";
import type { Shortcut } from "../types";
import { shareableTemplate, type WidgetImport } from "../widgetShare";

const does = (custom: CustomWidget) => new Set(custom.blocks.flatMap(({ action, longAction }) => [action, longAction].flatMap((one) => (one?.kind === "shortcut" ? [one.id] : []))));
/** What "Als Datei sichern" writes: the widget, and the shortcuts its buttons start. `homes`: what the devices in Home Assistant are called. */
export function fileOf(name: string, custom: CustomWidget, shortcuts: readonly Shortcut[], homes?: Homes): { data: object; shortened: number; emptied: boolean } | { error: string } {
  const file = shareableTemplate(name, custom);
  if ("error" in file) return file;
  const ids = does(custom), used = shortcuts.filter(({ id }) => ids.has(id)), along = shareableShortcuts(used, homes);
  followNames(file.data.custom, used, along.shortcuts);
  return { ...file, data: { ...file.data, ...(along.shortcuts.length ? { shortcuts: along.shortcuts } : {}) }, emptied: along.emptied };
}
/** A widget of a file as it is taken over: everything in it has the marks of a file unless the person has the same already (`own`), and
 * what its buttons do gets ids nothing here has yet. */
export function takenOver({ custom, shortcuts }: Pick<WidgetImport, "custom" | "shortcuts">, own: Own = ownWork([])): { custom: CustomWidget; entries: Shortcut[] } {
  const next = structuredClone(custom), ids = new Map(shortcuts.map(({ id }) => [id, newId()]));
  markImportedCustom(next, own);
  for (const block of next.blocks) for (const key of ["action", "longAction"] as const) { const action = block[key], id = action?.kind === "shortcut" ? ids.get(action.id) : undefined; if (id) block[key] = { kind: "shortcut", id }; }
  return { custom: next, entries: shortcuts.map((one) => { const { group: _group, ...entry } = structuredClone(one); markForeign(entry, own); return { ...entry, id: ids.get(one.id)!, own: true as const }; }) };
}

export interface WidgetFile {
  data: unknown;
  /** Done with this file: its widget is in the profile, or it was cancelled, refused by a check, or the editor went meanwhile. Once is
   * enough. */
  done: () => void;
}

/** Null when the person chose no file. */
export async function readWidgetFile(run: Run, fileDone: DeckActions["fileDone"]): Promise<WidgetFile | null> {
  const read = await run("json.import", { kind: "widget" });
  if (!read) return null;
  let open = true;
  return { data: read.data, done: () => { if (open) fileDone(read.file); open = false; } };
}
