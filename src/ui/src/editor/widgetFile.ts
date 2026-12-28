// "Aus Datei laden" of the widget editor. The host remembers what a file it has read could start (Services/Steps/ForeignSteps.cs)
// until it hears that the editor is done with the file. Every end goes through here and `fileDone` (DeckContext), which saves the
// profile first: what it holds of the file stays known as somebody else's, the rest is forgotten. Each file by its own number, never
// "the last one".
import type { DeckActions, Run } from "../DeckContext";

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
