// Widget settings take effect while you change them, like the other settings: each change is written to the profile
// after a short pause (so typing a title is one undo step, not one per letter) and at the latest when the dialog
// closes, also with Escape, the X or a tap beside it. Nothing chosen in the dialog is lost any more.
export interface DeferredWriter<T> {
  /** Remembers the newest value and writes it after `delayMs` without further changes. */
  set: (value: T) => void;
  /** Writes a waiting value now (on close, before moving or duplicating the widget). */
  flush: () => void;
}

export function deferredWriter<T>(write: (value: T) => void, delayMs = 400): DeferredWriter<T> {
  let waiting: { value: T } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    const next = waiting;
    waiting = null;
    if (next) write(next.value);
  };
  return {
    set: (value) => {
      waiting = { value };
      clearTimeout(timer);
      timer = setTimeout(flush, delayMs);
    },
    flush,
  };
}
