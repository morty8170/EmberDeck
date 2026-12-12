// "Newest wins" for sliders that control something outside the deck (Discord volumes): while the finger moves, at most
// one value per interval is sent, and the value where the finger stops is always sent last.
export type Throttled<T> = ((value: T) => void) & { cancel: () => void };

export function throttleLatest<T>(send: (value: T) => void, interval = 200): Throttled<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: { value: T } | undefined;
  let last = Number.NEGATIVE_INFINITY;
  const flush = () => {
    timer = undefined;
    if (!pending) return;
    const { value } = pending;
    pending = undefined;
    last = Date.now();
    send(value);
  };
  const push = ((value: T) => {
    pending = { value };
    if (timer !== undefined) return;
    timer = setTimeout(flush, Math.max(0, last + interval - Date.now()));
  }) as Throttled<T>;
  push.cancel = () => { if (timer !== undefined) clearTimeout(timer); timer = undefined; pending = undefined; };
  return push;
}
