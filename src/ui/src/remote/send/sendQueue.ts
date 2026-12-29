// The photos and files picked on this device, on their way to the PC one after the other (sendFile.ts), and what the page shows of
// them. It lives beside React: the sheet can be closed while it goes on. One file that fails does not stop the others, unless it
// would go the same way with all of them (no right, no room, no folder).
import type { FileLane } from "./lane";
import { dropUpload, isLeft, keepCount, kept, mark } from "./openUploads";
import { sumOf, type Clock } from "./pieces";
import { sendFile, type FileSender, type Phase, type Progress, type Why } from "./sendFile";

export interface Row {
  id: number;
  name: string;
  size: number;
  type: string;
  state: "queued" | "active" | "saved" | "failed" | "cancelled";
  /** Bytes the PC has, a moment old. */
  sent: number;
  phase: Phase;
  /** The PC may have it already: too late to take it back. */
  ending: boolean;
  why: Why | null;
  /** The name it got on the PC, and its folder there (null: the top of a drive). */
  savedAs: string | null;
  folder: string | null;
  /** It was there before this load of the page and did not have to be sent. */
  before: boolean;
}
export interface Sending {
  rows: readonly Row[];
  /** Something is on its way or waits for its turn. */
  busy: boolean;
  /** Something of it can still be cancelled. */
  stoppable: boolean;
  /** The page was loaded anew while files were on their way: how many there were and how many arrived. The rest has to be
   * picked again. Until the person has done so, or is done with it. */
  reloaded: { total: number; saved: number } | null;
}
export interface SendQueue {
  /** The same object until something changes. */
  get(): Sending;
  subscribe(listener: () => void): () => void;
  add(files: Iterable<File>): void;
  cancel(id: number): void;
  cancelAll(): void;
  /** Once more: one that did not arrive, or without an id all of them (not one the PC never takes). */
  again(id?: number): void;
  /** Nobody looks at the list any more: gone, once everything in it has arrived or was taken out. What did not arrive stays. */
  tidy(): void;
  /** The person is done with the list, whatever is in it (not while something is on its way). */
  clear(): void;
  /** Once, at the start: what an earlier load of the page left behind (openUploads.ts). */
  recover(): void;
}

/** Everything but the usual sending is said only when it lasts this long: a short break needs no word. */
export const SHOW_PAUSE_MS = 1_500;
/** Progress reaches the page this often at most; what begins or ends, at once. */
const TELL_MS = 150;
const stopsAll: ReadonlySet<Why> = new Set<Why>(["refused", "space", "folder"]);

interface Job { row: Row; file: File; sender: FileSender; now: Progress; later?: ReturnType<typeof setTimeout> }

export function sendQueue(lane: FileLane, clock?: Partial<Clock>): SendQueue {
  let jobs: Job[] = [], lastId = 0, running = false, reloaded: Sending["reloaded"] = null;
  let state: Sending = { rows: [], busy: false, stoppable: false, reloaded };
  /** What has arrived (openUploads.ts mark), and what of it an earlier load of the page sent. */
  let sums: string[] = [], known: ReadonlySet<string> = new Set();
  const listeners = new Set<() => void>();
  let telling: ReturnType<typeof setTimeout> | undefined;

  const busy = () => jobs.some(({ row }) => row.state === "queued" || row.state === "active");
  /** How many the person wants on the PC, and how many of them are there. */
  const numbers = () => {
    const wanted = jobs.filter(({ row }) => row.state !== "cancelled");
    return reloaded ?? { total: wanted.length, saved: wanted.filter(({ row }) => row.state === "saved").length };
  };
  /** Kept for the case that the page is loaded anew. */
  let noted = "";
  function note() {
    const { total, saved } = numbers(), text = `${total} ${saved} ${sums.length}`;
    if (text === noted) return;
    noted = text;
    keepCount(total, saved, total > saved ? sums : []);
  }
  function tell() {
    clearTimeout(telling);
    telling = undefined;
    note();
    state = { rows: jobs.map((job) => job.row), busy: busy(), stoppable: jobs.some(({ row }) => row.state === "queued" || (row.state === "active" && !row.ending)), reloaded };
    for (const listener of [...listeners]) listener();
  }
  const tellSoon = () => { telling ??= setTimeout(tell, TELL_MS); };

  function progress(job: Job, now: Progress) {
    job.now = now;
    if (job.row.state !== "active") return;
    const show = (phase: Phase) => { clearTimeout(job.later); job.later = undefined; const other = phase !== job.row.phase; job.row = { ...job.row, sent: job.now.sent, phase, ending: job.now.ending }; if (other) tell(); else tellSoon(); };
    if (now.phase === "sending" || job.row.phase !== "sending") show(now.phase);
    else { job.row = { ...job.row, sent: now.sent }; tellSoon(); job.later ??= setTimeout(() => show(job.now.phase), SHOW_PAUSE_MS); }
  }
  function settle(job: Job, change: Partial<Row>) {
    clearTimeout(job.later);
    job.later = undefined;
    job.row = { ...job.row, phase: "sending", ending: false, ...change };
  }

  async function run() {
    if (running) return;
    running = true;
    for (let job; (job = jobs.find(({ row }) => row.state === "queued"));) {
      settle(job, { state: "active", why: null });
      tell();
      if (await arrivedBefore(job)) {
        if (job.row.state === "active") settle(job, { state: "saved", sent: job.row.size, before: true });
        continue;
      }
      if (job.row.state !== "active") continue;
      const end = await job.sender.run();
      // Cancelled meanwhile, and perhaps already wanted once more.
      if (job.row.state !== "active" || end.end === "cancelled") continue;
      if (end.end === "saved") {
        sums.push(mark(job.row.size, end.sha256));
        settle(job, { state: "saved", sent: job.row.size, savedAs: end.name, folder: end.folder });
      }
      else {
        const { why } = end;
        settle(job, { state: "failed", why });
        if (stopsAll.has(why)) for (const other of jobs) if (other.row.state === "queued") settle(other, { state: "failed", why });
      }
    }
    running = false;
    tell();
  }

  /** Picked again after the page was loaded anew, and it is on the PC already. (Only the content tells: a phone gives a photo
   * another name and time when it is picked again. Read is only what has the size of one that arrived.) */
  async function arrivedBefore({ file, row: { size } }: Job): Promise<boolean> {
    if (![...known].some((one) => one.startsWith(`${size}.`))) return false;
    const sum = await sumOf(file, clock);
    return sum !== null && known.has(mark(size, sum));
  }

  function cancel(job: Job) {
    if (job.row.state === "saved" || job.row.state === "cancelled") return;
    // Too late, and the row says so: "cancelled" could be untrue.
    if (job.row.state === "active" && job.now.ending) {
      clearTimeout(job.later);
      job.later = undefined;
      job.row = { ...job.row, phase: job.now.phase, ending: true };
      return;
    }
    settle(job, { state: "cancelled", why: null });
    job.sender.cancel();
  }

  /** All of it goes, also what is on its way (the PC hears it, as far as it can). */
  function empty() {
    for (const job of jobs) if (job.row.state !== "saved" && job.row.state !== "cancelled") { settle(job, { state: "cancelled", why: null }); job.sender.cancel(); }
    jobs = [];
    reloaded = null;
    sums = [];
    known = new Set();
  }
  function clear() {
    if (busy()) return;
    empty();
    tell();
  }
  function tidy() {
    if (jobs.length && !jobs.some(({ row }) => row.state === "failed")) clear();
  }

  // Not paired any more: nothing may go to the PC that is paired next. When it was not the person who ended it, the numbers stay
  // (without the checksums: they tell what is on that PC).
  lane.onForgotten((byPerson) => {
    const left = numbers();
    empty();
    for (const id of kept().uploads) dropUpload(id);
    if (!byPerson && left.total > left.saved) reloaded = left;
    tell();
  });

  return {
    get: () => state,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    add(files) {
      const picked = [...files];
      if (!picked.length) return;
      if (!busy()) {
        jobs = jobs.filter(({ row }) => row.state === "failed");
        // A list that is over: what is picked now is meant to be sent, whatever has arrived before.
        if (!jobs.length && !reloaded) { sums = []; known = new Set(); }
      }
      // What did not arrive waits for the person; picked once more, it begins anew.
      jobs = jobs.filter(({ row, sender }) => {
        const anew = row.state === "failed" && picked.some((file) => file.name === row.name && file.size === row.size);
        if (anew) sender.cancel();
        return !anew;
      });
      reloaded = null;
      for (const file of picked) {
        const job: Job = {
          row: { id: ++lastId, name: file.name, size: file.size, type: file.type, state: "queued", sent: 0, phase: "sending", ending: false, why: null, savedAs: null, folder: null, before: false },
          file, now: { sent: 0, phase: "sending", ending: false }, sender: sendFile(file, lane, (now) => progress(job, now), clock),
        };
        jobs.push(job);
      }
      tell();
      void run();
    },
    cancel(id) {
      const job = jobs.find(({ row }) => row.id === id);
      if (job) { cancel(job); tell(); }
    },
    cancelAll() {
      for (const job of jobs) if (job.row.state === "queued" || job.row.state === "active") cancel(job);
      tell();
    },
    again(id) {
      for (const job of jobs) {
        const { row } = job;
        if (row.why !== "size" && (id === undefined ? row.state === "failed" : row.id === id && (row.state === "failed" || row.state === "cancelled"))) settle(job, { state: "queued", why: null });
      }
      tell();
      void run();
    },
    tidy,
    clear,
    recover() {
      const before = kept(), left = before.uploads;
      if (!isLeft(before)) return;
      if (before.total > before.saved) reloaded = { total: before.total, saved: before.saved };
      sums = before.sums;
      known = new Set(sums);
      tell();
      if (!left.length) return;
      let asking = false;
      const go = async () => {
        if (asking) return;
        asking = true;
        // (Lost: the next change of the link tries again.)
        while (left.length && lane.open()) {
          const { outcome } = await lane.ask("files.cancel", { upload: left[0] });
          if (outcome === "lost") break;
          // (Too many commands at once: the same again in a moment.)
          if (outcome === "dropped") await new Promise((resolve) => { setTimeout(resolve, 1_000); });
          else dropUpload(left.shift()!);
        }
        asking = false;
        if (!left.length) off();
      };
      const off = lane.onChange(() => void go());
      void go();
    },
  };
}
