// Lazy parts of the shared interface that a phone or tablet never loads: the PC's setup, its settings window with its
// "Handy & Tablet", "Problem melden", "Sicherheit & Kompatibilität" and "Hilfe & Info" sections, the device centre and
// the pairing dialog, the widget library, the editor of the device centre's preview (remoteMain.tsx) and the release
// notes. The phone page's start budget leaves
// their files out (bundleBudget.ts, notOnPhoneParts: the same module paths), so their loaders refuse on a phone: if the
// device ever tried to load one, it would fail loudly here instead of the budget hiding code a phone runs.
import { hostRole } from "./transport";

/** Wraps the loader of `module` (its path below src, exactly as listed in bundleBudget.ts notOnPhoneParts): on a phone or
 * tablet (role "remote", set by remoteMain.tsx from remote/pageRole.ts) it refuses with an error naming the part; on the
 * panel and in the preview it loads. */
export function notOnPhone<T>(module: string, load: () => Promise<T>): () => Promise<T> {
  return () => hostRole() === "remote"
    ? Promise.reject(new Error(`"${module}" is not part of the phone page and never loads on a phone (bundleBudget.ts, notOnPhoneParts).`))
    : load();
}
