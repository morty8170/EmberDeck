// The live preview in the device center is the phone page in a frame of the panel (remote.html#preview): a page of the
// panel's own origin, so it shares the panel's local storage. It must never write there. A pruned widget state, a timer
// marked as reported, a price alert marked as sent or an automatic glass choice would change the panel. The preview's
// transport (remote/previewTransport.ts) turns writes off for its page, once and for good. Modules with storage writes
// that also change behaviour check localWritesAllowed() (widgetStorage, timerAlarm, glass, price alerts); for any other
// write the storage object of that page ignores setItem, removeItem and clear.
let allowed = true;

/** False on the preview page: nothing may be written to local storage there. */
export const localWritesAllowed = () => allowed;

const blocked = Symbol("emberdeck-local-writes-blocked");
type Writer = "setItem" | "removeItem" | "clear";

/** Turns local storage writes off for this page (the preview frame). The storage's own methods skip writes to this
 * page's local storage (its prototype belongs to the page, so no other page is affected); session storage is untouched. */
export function blockLocalWrites(page: { localStorage?: Storage }) {
  allowed = false;
  let storage: Storage | undefined;
  try { storage = page.localStorage; } catch { return; /* storage unavailable: nothing to protect */ }
  if (!storage) return;
  const proto = Object.getPrototypeOf(storage) as Storage & { [blocked]?: Set<Storage> };
  if (!proto) return;
  if (proto[blocked]) { proto[blocked].add(storage); return; }
  const guarded = new Set<Storage>([storage]);
  Object.defineProperty(proto, blocked, { value: guarded });
  for (const name of ["setItem", "removeItem", "clear"] as Writer[]) {
    const original = proto[name] as (this: Storage, ...args: unknown[]) => void;
    Object.defineProperty(proto, name, {
      configurable: true, writable: true,
      value: function (this: Storage, ...args: unknown[]) { if (!guarded.has(this)) original.apply(this, args); },
    });
  }
}
