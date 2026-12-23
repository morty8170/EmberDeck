// One editing session ("Layout anpassen" … "Fertig"): undo starts afresh when it begins, and the target's pages as they
// were then can be brought back in one step ("Verwerfen" in the dock). Autosave keeps working during the session. The
// target is the panel's Start pages or a device's own pages (layoutTarget.ts).
import { useEffect, useMemo, useRef, useState } from "react";
import { useDeckActions, useHistory } from "./DeckContext";
import { discardSession, sessionChanged } from "./layoutEdit";
import type { LayoutTarget } from "./layoutTarget";
import type { Page } from "./types";

export function useEditSession(editing: boolean, target: LayoutTarget) {
  const { restartHistory } = useDeckActions(), { taken } = useHistory();
  const targetRef = useRef(target);
  targetRef.current = target;
  const [start, setStart] = useState<Page[] | null>(null);
  useEffect(() => {
    if (!editing) { setStart(null); return; }
    setStart(structuredClone(targetRef.current.pages));
    restartHistory();
    // Only the change between viewing and editing starts a session, and another whole profile (a backup restored in the
    // settings above the editor): "Verwerfen" would put the pages of the one before into it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, taken]);
  const changed = useMemo(() => sessionChanged(start, target.pages), [start, target.pages]);
  /** Brings the target's pages of the session start back (one undo step, so it can be undone as well). */
  const discard = () => { if (start) discardSession(targetRef.current, start); };
  return { changed, discard };
}
