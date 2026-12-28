// What this page would have to know about photos and files on their way if it were loaded anew: the chosen files are gone then,
// and the person hears how many arrived and that the rest has to be picked again, and the PC that nothing more comes for what is
// open there. Kept for as long as this tab lives, and only numbers: ids of uploads, how many files, how many of them arrived, and
// for those their size with a short piece of their checksum, so that they are left out when all is picked again. Never a name.
const KEY = "emberdeck.remote.send";

export interface Left {
  /** Uploads still open on the PC. */
  uploads: string[];
  /** Files the person wants on the PC, and how many of them are there. */
  total: number;
  saved: number;
  /** What is there (`mark`). */
  sums: string[];
}
/** A file as it is recognised: its size and 72 bits of its checksum. */
export const mark = (size: number, sha256: string) => `${size}.${sha256.slice(0, 12)}`;

const count = (value: unknown) => (Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : 0);
const texts = (value: unknown, form: RegExp) => (Array.isArray(value) ? value.filter((text): text is string => typeof text === "string" && form.test(text)) : []);
/** What is kept; all of it empty without storage, or when it is not ours. */
export function kept(): Left {
  let raw = null as Partial<Record<keyof Left, unknown>> | null;
  try { raw = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Partial<Record<keyof Left, unknown>> | null; } catch { /* no storage, or not ours */ }
  const total = count(raw?.total);
  return { uploads: texts(raw?.uploads, /^[\w-]{22}$/), total, saved: Math.min(total, count(raw?.saved)), sums: texts(raw?.sums, /^\d+\.[\w-]{12}$/) };
}
/** There is something to say or to do after this load of the page. */
export const isLeft = ({ uploads, total, saved }: Left) => uploads.length > 0 || total > saved;

function write(change: Partial<Left>) {
  const next = { ...kept(), ...change };
  try { if (isLeft(next)) sessionStorage.setItem(KEY, JSON.stringify(next)); else sessionStorage.removeItem(KEY); }
  catch { /* no storage: nothing can be said after a reload, and the PC forgets the uploads by itself */ }
}
export const keepUpload = (id: string) => write({ uploads: [...kept().uploads.filter((other) => other !== id), id] });
export const dropUpload = (id: string) => write({ uploads: kept().uploads.filter((other) => other !== id) });
export const keepCount = (total: number, saved: number, sums: string[]) => write({ total, saved, sums });
