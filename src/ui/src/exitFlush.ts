// Closing EmberDeck (the quit button, the tray icon, an update, Windows signing out) must not lose what was typed a
// moment ago. The host asks first with the event "flush" and waits at most 1.5 s for the answer "profile.flushed"
// (CloseFlush in the host). Widgets that wait a moment before they write (notes, lists, widget settings) write at once
// on flushEvent; DeckContext then saves the profile without its 450 ms autosave delay and answers.
import { useEffect, useRef } from "react";

/** Window event: write now what waits in a short delay. DeckContext dispatches it synchronously before the last save. */
export const flushEvent = "emberdeck:flush";

/** Runs `flush` when EmberDeck is about to close (the newest function given, while the component is shown). */
export function useFlushOnExit(flush: () => void) {
  const latest = useRef(flush);
  latest.current = flush;
  useEffect(() => {
    const run = () => latest.current();
    window.addEventListener(flushEvent, run);
    return () => window.removeEventListener(flushEvent, run);
  }, []);
}
