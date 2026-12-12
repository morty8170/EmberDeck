// Short messages at the bottom (DeckContext toast): up to three at once, the same text only once with a counter
// ("×3"), and a message with a button (e.g. "Details" after a start Windows blocked) is not pushed out by plain ones.
// Until 0.25 there was one place, and quick follow-up errors replaced the first (often the cause) at once.

export interface ToastAction { label: string; run: () => void }
export interface ToastItem { id: number; text: string; action: ToastAction | null; count: number; until: number }

export const MAX_TOASTS = 3;
/** How long a message stays: longer with a button, so there is time to press it. */
export const toastDuration = (action: ToastAction | null) => action ? 12_000 : 7000;

export function pushToast(queue: ToastItem[], text: string, action: ToastAction | null, now: number, id: number): ToastItem[] {
  const until = now + toastDuration(action);
  const same = queue.find((item) => item.text === text);
  if (same) return queue.map((item) => item === same ? { ...item, count: item.count + 1, until: Math.max(item.until, until), action: action ?? item.action } : item);
  const next = [...queue, { id, text, action, count: 1, until }];
  while (next.length > MAX_TOASTS) {
    // The oldest message without a button goes first; only when all have one, the oldest of them.
    const plain = next.findIndex((item) => !item.action);
    next.splice(plain >= 0 ? plain : 0, 1);
  }
  return next;
}

/** Messages still to show at `now`. */
export const activeToasts = (queue: ToastItem[], now: number) => queue.filter((item) => item.until > now);
