// The ids of uploads that are open on the PC, kept for as long as this tab lives: when the page is loaded anew the chosen files
// are gone, and the PC then hears that nothing more comes instead of holding their room for an hour. Ids only, never a name.
const KEY = "emberdeck.remote.send";

/** What an earlier load of this page left open. */
export function openUploads(): string[] {
  try {
    const kept: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === "string" && /^[\w-]{22}$/.test(id)) : [];
  } catch { return []; } // no storage, or not ours
}
function write(ids: string[]) {
  try { if (ids.length) sessionStorage.setItem(KEY, JSON.stringify(ids)); else sessionStorage.removeItem(KEY); }
  catch { /* no storage: the PC forgets them by itself */ }
}
export const keepUpload = (id: string) => write([...openUploads().filter((other) => other !== id), id]);
export const dropUpload = (id: string) => write(openUploads().filter((other) => other !== id));
