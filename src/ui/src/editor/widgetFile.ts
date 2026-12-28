// "Aus Datei laden" of the widget editor. The host remembers what a file it has read could start (Services/Steps/ForeignSteps.cs)
// until a saved profile holds it, or until it hears that nothing of the file was taken over. Every way from reading to one of the
// two goes through here, so each file is let go by its own number, never "the last one".
import type { Run } from "../DeckContext";

export interface WidgetFile {
  data: unknown;
  /** Nothing of this file is taken over: cancelled, refused by a check, or the editor went meanwhile. Once is enough. */
  dismiss: () => void;
}

/** Null when the person chose no file. */
export async function readWidgetFile(run: Run): Promise<WidgetFile | null> {
  const read = await run("json.import", { kind: "widget" });
  if (!read) return null;
  let open = true;
  return { data: read.data, dismiss: () => { if (open) void run("import.dismiss", { file: read.file }); open = false; } };
}
