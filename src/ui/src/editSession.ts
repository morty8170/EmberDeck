// One editing session ("Layout anpassen" … "Fertig"): undo starts afresh when it begins, and the Start pages as they
// were then can be brought back in one step ("Verwerfen" in the dock). Autosave keeps working during the session.
import { useEffect, useMemo, useRef, useState } from "react";
import { useDeckActions, useProfile } from "./DeckContext";
import { discardSession, sessionChanged } from "./layoutEdit";
import type { Page } from "./types";

export function useEditSession(editing: boolean) {
  const profile = useProfile();
  const { replace, restartHistory } = useDeckActions();
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const [start, setStart] = useState<Page[] | null>(null);
  useEffect(() => {
    if (!editing) { setStart(null); return; }
    setStart(structuredClone(profileRef.current.layouts.standard));
    restartHistory();
    // Only the change between viewing and editing starts a session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);
  const changed = useMemo(() => sessionChanged(start, profile.layouts.standard), [start, profile.layouts.standard]);
  /** Brings the Start pages of the session start back (one undo step, so it can be undone as well). */
  const discard = () => { if (start) replace(discardSession(profileRef.current, start)); };
  return { changed, discard };
}
