// What can be done in the layout editor, in three short lines: they show when it opens and go with the first press or key, or
// by themselves. They lie over the page above the bar and take no press, so nothing has to be closed. Comes with the
// editor's tools (CardTools.tsx).
import "./locales/en-grid-drop";
import { useEffect, useState } from "react";
import { Move, MoveDiagonal2, Pointer } from "lucide-react";
import { t } from "./i18n";

/** Long enough to read all three calmly. */
export const HINT_MS = 14_000;
const FADE_MS = 200;

export function EditHint() {
  const [state, setState] = useState<"on" | "going" | "gone">("on");
  useEffect(() => {
    if (state === "gone") return;
    const timer = window.setTimeout(() => setState(state === "on" ? "going" : "gone"), state === "on" ? HINT_MS : FADE_MS);
    const over = new AbortController(), first = { capture: true, signal: over.signal };
    for (const type of ["pointerdown", "keydown"] as const) window.addEventListener(type, () => setState((now) => now === "on" ? "going" : now), first);
    return () => { window.clearTimeout(timer); over.abort(); };
  }, [state]);
  if (state === "gone") return null;
  return <div className="edit-hint" role="status" data-going={state === "going" || undefined}>
    <span><Move size={18} aria-hidden="true" />{t("Ziehen: verschieben oder tauschen")}</span>
    <span><MoveDiagonal2 size={18} aria-hidden="true" />{t("Ecke: Größe ändern")}</span>
    <span><Pointer size={18} aria-hidden="true" />{t("Antippen: einstellen oder entfernen")}</span>
  </div>;
}
