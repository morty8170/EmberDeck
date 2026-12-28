// The photos and files picked on this device, on their way to the PC one after the other (sendFile.ts), and what the page shows of
// them. It lives beside React: the sheet can be closed while it goes on. One file that fails does not stop the others, unless it
// would go the same way with all of them (no right, no room, no folder).
import type { FileLane } from "./lane";
import { dropUpload, openUploads } from "./openUploads";
import type { Clock } from "./pieces";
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
  why: Why | null;
  /** The name it got on the PC, and its folder there (null: the top of a drive). */
  savedAs: string | null;
  folder: string | null;
}
export interface Sending {
  rows: readonly Row[];
  /** Something is on its way or waits for its turn. */
  busy: boolean;
  /** The page was loaded anew while files were on their way: they have to be picked again. */
  reloaded: boolean;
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
  /** Nobody looks at the list any more: gone, once everything in it is over. */
  tidy(): void;
  /** What an earlier load of the page left open on the PC goes (openUploads.ts). */
  recover(): void;
}

/** Everything but the usual sending is said only when it lasts this long: a short break needs no word. */
export const SHOW_PAUSE_MS = 1_500;
/** Progress reaches the page this often at most; what begins or ends, at once. */
const TELL_MS = 150;
const stopsAll: ReadonlySet<Why> = new Set<Why>(["refused", "space", "folder"]);

interface Job { row: Row; sender: FileSender; now: Progress; later?: ReturnType<typeof setTimeout> }

export function sendQueue(lane: FileLane, clock?: Partial<Clock>): SendQueue {
  let jobs: Job[] = [], lastId = 0, running = false, reloaded = false;
  let state: Sending = { rows: [], busy: false, reloaded };
  const listeners = new Set<() => void>();
  let telling: ReturnType<typeof setTimeout> | undefined;

  const busy = () => jobs.some(({ row }) => row.state === "queued" || row.state === "active");
  function tell() {
    clearTimeout(telling);
    telling = undefined;
    state = { rows: jobs.map((job) => job.row), busy: busy(), reloaded };
    for (const listener of [...listeners]) listener();
  }
  const tellSoon = () => { telling ??= setTimeout(tell, TELL_MS); };

  function progress(job: Job, now: Progress) {
    job.now = now;
    if (job.row.state !== "active") return;
    const show = (phase: Phase) => { clearTimeout(job.later); job.later = undefined; const other = phase !== job.row.phase; job.row = { ...job.row, sent: job.now.sent, phase }; if (other) tell(); else tellSoon(); };
    if (now.phase === "sending" || job.row.phase !== "sending") show(now.phase);
    else { job.row = { ...job.row, sent: now.sent }; tellSoon(); job.later ??= setTimeout(() => show(job.now.phase), SHOW_PAUSE_MS); }
  }
  function settle(job: Job, change: Partial<Row>) {
    clearTimeout(job.later);
    job.later = undefined;
    job.row = { ...job.row, phase: "sending", ...change };
  }

  async function run() {
    if (running) return;
    running = true;
    for (let job; (job = jobs.find(({ row }) => row.state === "queued"));) {
      settle(job, { state: "active", why: null });
      tell();
      const end = await job.sender.run();
      // Cancelled meanwhile, and perhaps already wanted once more.
      if (job.row.state !== "active" || end.end === "cancelled") continue;
      if (end.end === "saved") settle(job, { state: "saved", sent: job.row.size, savedAs: end.name, folder: end.folder });
      else {
        const { why } = end;
        settle(job, { state: "failed", why });
        if (stopsAll.has(why)) for (const other of jobs) if (other.row.state === "queued") settle(other, { state: "failed", why });
      }
    }
    running = false;
    tell();
  }

  function cancel(job: Job) {
    if (job.row.state === "saved" || job.row.state === "cancelled") return;
    settle(job, { state: "cancelled", why: null });
    job.sender.cancel();
  }

  function tidy() {
    if (busy() || !jobs.length) return;
    // What failed may still stand half on the PC.
    for (const { row, sender } of jobs) if (row.state === "failed") sender.cancel();
    jobs = [];
    tell();
  }

  return {
    get: () => state,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    add(files) {
      const picked = [...files];
      if (!picked.length) return;
      tidy();
      reloaded = false;
      for (const file of picked) {
        const job: Job = {
          row: { id: ++lastId, name: file.name, size: file.size, type: file.type, state: "queued", sent: 0, phase: "sending", why: null, savedAs: null, folder: null },
          now: { sent: 0, phase: "sending" }, sender: sendFile(file, lane, (now) => progress(job, now), clock),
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
    recover() {
      const left = openUploads();
      if (!left.length) return;
      reloaded = true;
      tell();
      let asking = false;
      const go = async () => {
        if (asking) return;
        asking = true;
        // (Lost: the next change of the link tries again.)
        while (left.length && lane.open() && (await lane.ask("files.cancel", { upload: left[0] })).outcome !== "lost") dropUpload(left.shift()!);
        asking = false;
        if (!left.length) off();
      };
      const off = lane.onChange(() => void go());
      void go();
    },
  };
}
