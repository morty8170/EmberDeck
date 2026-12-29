// One photo or file on its way from this device to the PC: begin, one piece after the other, end – and what to do about
// everything that can come between (contract-upload, sections 7 and 8). An iPhone stops a page in the background and a Wi-Fi
// drops, so going on is the normal case and not the exception: whatever happened, the PC is asked how far it is, and the file
// goes on there. Nothing is asked of the person.
//
// Each round of `go` looks at how things stand and does the one next step. Three rules hold for all of it:
// - Nothing goes out unless the page is in front, the link is open and goes to the page's own address, and the session whose key
//   signs is the one in charge (`way`, `clear`). Answers to pieces carry no signature, so whoever answers in the PC's place after
//   the link broke would otherwise be handed the rest of the file.
// - After every break the PC says first how much it has (`unsure`: files.status). That is the place before or after the piece sent
//   last; anything else means that the two do not talk about the same file any more, and it starts over.
// - "Saved" is said only with the PC's proof over the whole file's checksum: people delete a photo then.
import { sha256 } from "@noble/hashes/sha2.js";
import { b64u, randomBytes, sameMac, type LinkSession } from "../protocol";
import type { FileLane, FilesCommand } from "./lane";
import { dropUpload, keepUpload } from "./openUploads";
import { feed, MAX_FILE, PIECE, pieceMac, savedProof, sentName, type Clock } from "./pieces";

/** Why a file did not arrive: "refused" (this device may not send files), "space" and "folder" (the PC takes none right now),
 * "size" (over 4 GB), "read" (this phone cannot read it), "failed" (anything else). */
export type Why = "refused" | "space" | "folder" | "size" | "read" | "failed";
export type End = { end: "saved"; name: string; folder: string | null; sha256: string } | { end: "failed"; why: Why } | { end: "cancelled" };
/** "waiting": the PC has its hands full for a moment; "link": it goes on by itself once the PC answers; "road": at home. */
export type Phase = "sending" | "saving" | "waiting" | "link" | "road";
/** `ending`: the PC was asked to give it its name and has not said what became of it, so it may be there already. */
export interface Progress { sent: number; phase: Phase; ending: boolean }
export type SendableFile = Pick<File, "name" | "size" | "type" | "slice">;

export interface FileSender {
  /** Sends the file. After it failed: once more, from where it stands on the PC. Never throws. */
  run(): Promise<End>;
  /** Ends it, and what the PC has of it goes. */
  cancel(): void;
}

/** So many times in a row nothing moved although the link stands; the pauses between are 1, 2, 4, 8 and 16 s. */
const STUMBLES = 6;
const RESTARTS = 2;
const BUSY = { times: 12, ms: 5_000 }, NOT_NOW = { times: 60, ms: 2_000 }, DROPPED = { times: 60, ms: 1_000 };
/** On the road the PC at home is looked for this often. After so many looks the transport's own pace is enough. */
const LOOKS = { times: 30, ms: 10_000 };

const failed = (why: Why): End => ({ end: "failed", why });
const CANCELLED = Symbol("cancelled by the person");
const newOnce = () => b64u(randomBytes(16));
const isId = (value: unknown): value is string => typeof value === "string" && /^[\w-]{22}$/.test(value);
const isPlace = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

type Hash = ReturnType<typeof sha256.create>;
/** A piece ready to go, with the checksum of the file up to its end. `sent`: at least once, so the PC may have it. */
interface Piece { at: number; bytes: Uint8Array<ArrayBuffer>; sum: string; until: Hash; sent: boolean }
type Reply = { said: Record<string, unknown>; word: string | null; session: LinkSession };
const isReply = (value: Reply | End | null): value is Reply => !!value && "said" in value;

export function sendFile(file: SendableFile, lane: FileLane, tell: (progress: Progress) => void, clock?: Partial<Clock>): FileSender {
  // ---- how far it is; kept when it fails, so that it can go on ----
  let once = newOnce(), upload: string | null = null, bound: LinkSession | null = null, unsure = false;
  let attempt = 0, pos = 0, hash: Hash = sha256.create(), piece: Piece | null = null;
  let ahead: { at: number; ready: Promise<Piece | null> } | null = null;
  // ---- counts of one run ----
  let restarts = 0, stumbles = 0, busy = 0, notNow = 0, drops = 0, macs = 0, proofs = 0;
  /** The PC was asked how far it is and nothing has moved since. */
  let asked = false;
  /** Away from home with this upload: the PC may have forgotten it meanwhile, which is nobody's fault. */
  let wasAway = false;
  let ending = false, endingBefore = false;
  let stop = new AbortController(), beginning: ReturnType<FileLane["ask"]> | null = null;

  let told: Progress | null = null;
  const say = (phase: Phase) => {
    if (told?.phase === phase && told.sent === pos && told.ending === ending) return;
    told = { sent: pos, phase, ending };
    tell(told);
  };

  /** Back to the start of the file, without an upload. */
  function reset() {
    if (upload) dropUpload(upload);
    once = newOnce(); upload = bound = null; unsure = asked = wasAway = ending = false;
    attempt = pos = 0; hash = sha256.create(); piece = ahead = null;
  }
  /** The PC is told that nothing more comes (it may not hear it: it forgets the upload by itself after an hour). */
  function drop() {
    if (upload) void lane.ask("files.cancel", { upload });
    reset();
  }
  function startOver(counts = true): End | null {
    reset();
    return counts && ++restarts > RESTARTS ? failed("failed") : null;
  }

  // ---- waiting; every wait ends at once when the person cancels ----
  /** Waits until `start` calls back; what `start` returns cleans up behind it. */
  const wait = <T>(start: (done: (value: T) => void, fail: (error: unknown) => void) => () => void) => new Promise<T>((resolve, reject) => {
    const { signal } = stop;
    if (signal.aborted) { reject(CANCELLED); return; }
    const end = (then: () => void) => { signal.removeEventListener("abort", cancelled); clean(); then(); };
    const cancelled = () => end(() => reject(CANCELLED));
    signal.addEventListener("abort", cancelled);
    const clean = start((value) => end(() => resolve(value)), (error) => end(() => reject(error)));
  });
  const pause = (ms: number) => wait<void>((done) => { const timer = setTimeout(done, ms); return () => clearTimeout(timer); });
  const result = <T>(promise: Promise<T>) => wait<T>((done, fail) => { promise.then(done, fail); return () => undefined; });
  /** The next change of the link or of the page's place in front, `ms` at most. */
  const change = (ms?: number) => wait<void>((done) => {
    const changed = () => done();
    const off = lane.onChange(changed), timer = ms === undefined ? undefined : setTimeout(changed, ms);
    globalThis.document?.addEventListener("visibilitychange", changed);
    return () => { off(); clearTimeout(timer); globalThis.document?.removeEventListener("visibilitychange", changed); };
  });

  const inFront = () => globalThis.document?.visibilityState !== "hidden";
  const standing = (session: LinkSession | null) => lane.open() && lane.session() === session;
  /** A piece may go out right now, signed for the session in charge. */
  const clear = () => inFront() && !lane.onRoad() && standing(bound);

  /** Until something may go out. */
  async function way() {
    let looks = 0, looked = -Infinity;
    while (!inFront() || !lane.open() || lane.onRoad()) {
      const road = lane.open() && lane.onRoad();
      if (upload) { unsure = true; wasAway ||= road; }
      say(road ? "road" : "link");
      if (!road || !inFront() || looks >= LOOKS.times) { await change(); continue; }
      const due = looked + LOOKS.ms - Date.now();
      if (due <= 0) { looks++; looked = Date.now(); lane.lookHome(); }
      await change(due > 0 ? due : LOOKS.ms);
    }
    if (upload && lane.session() !== bound) unsure = true;
  }

  /** Nothing moved although the link stands. */
  async function stumble(): Promise<End | null> {
    unsure = true;
    if (++stumbles >= STUMBLES) return failed("failed");
    say("link");
    await pause(1_000 * 2 ** (stumbles - 1));
    return null;
  }
  /** It brought nothing: a broken link is waited for (`way`), one that stands counts as a stumble. */
  function again(session: LinkSession | null): Promise<End | null> | null {
    unsure = true;
    return standing(session) ? stumble() : null;
  }

  /** One command: the PC's answer, how the file ended, or null when there was none (the next round goes on). */
  async function ask(method: FilesCommand, args: Record<string, unknown>): Promise<Reply | End | null> {
    const session = lane.session(), question = lane.ask(method, args);
    if (method === "files.begin") beginning = question;
    const answer = await result(question).finally(() => { beginning = null; });
    if (answer.outcome === "refused") return failed("refused");
    if (answer.outcome === "lost") return again(session);
    if (answer.outcome === "dropped") {
      // The PC had too many commands at once and has not looked at this one: the same again in a moment, nothing is broken.
      if (method === "files.end") ending = endingBefore;
      if (++drops > DROPPED.times) return failed("failed");
      say("waiting");
      await pause(DROPPED.ms);
      return null;
    }
    drops = 0;
    if (!answer.result || typeof answer.result !== "object") return failed("failed");
    const said = answer.result as Record<string, unknown>, word = said.error == null ? null : String(said.error);
    // The link moved while the answer was on its way, or it goes there now.
    if (word === "road") return lane.onRoad() ? null : stumble();
    return { said, word, session: answer.session };
  }

  /** How far the PC says it is: true, the piece sent last is there; false, it is not; null, neither can be. */
  function take(next: number): boolean | null {
    if (piece?.sent && next === pos + piece.bytes.length) {
      pos = next; hash = piece.until; piece = null;
      stumbles = 0; asked = false;
      return true;
    }
    return next === pos ? false : null;
  }
  /** The PC and this page do not mean the same file any more. */
  function wrong() { drop(); return startOver(); }

  async function begin(): Promise<End | null> {
    const reply = await ask("files.begin", { name: sentName(file.name), size: file.size, ...(file.type && file.type.length <= 100 ? { type: file.type } : {}), once });
    if (!isReply(reply)) return reply;
    if (reply.word === "size" || reply.word === "space" || reply.word === "folder") return failed(reply.word);
    if (reply.word === "busy") {
      if (++busy > BUSY.times) return failed("failed");
      say("waiting");
      await pause(BUSY.ms);
      return null;
    }
    const { upload: id, piece: size, next } = reply.said;
    if (reply.word || !isId(id) || size !== PIECE || !isPlace(next)) return failed("failed");
    upload = id; bound = reply.session; unsure = false;
    keepUpload(id);
    if (next !== 0) return wrong();
    say("sending");
    return null;
  }

  async function status(): Promise<End | null> {
    const reply = await ask("files.status", { upload });
    if (!isReply(reply)) return reply;
    if (reply.word === "unknown") return startOver(!wasAway);
    if (reply.word || !isPlace(reply.said.next)) return failed("failed");
    bound = reply.session; unsure = wasAway = false; asked = true;
    if (take(reply.said.next) === null) return wrong();
    say("sending");
    return null;
  }

  /** The piece at `at` and the checksum so far; null when this phone cannot read it. */
  async function read(at: number, before: Hash): Promise<Piece | null> {
    const length = Math.min(PIECE, file.size - at);
    let bytes: Uint8Array<ArrayBuffer>;
    try { bytes = new Uint8Array(await file.slice(at, at + length).arrayBuffer()); } catch { return null; } // deleted, changed, or still in a cloud
    if (bytes.length !== length) return null;
    const own = sha256.create(), until = before.clone();
    await feed(bytes, [own, until], clock);
    return { at, bytes, sum: b64u(own.digest()), until, sent: false };
  }

  async function sendPiece(): Promise<End | null> {
    piece ??= await result(ahead?.at === pos ? ahead.ready : read(pos, hash));
    if (!piece) { drop(); return failed("read"); }
    // (Reading took a moment.)
    if (!clear()) return null;
    const session = bound!, { bytes, sum, until } = piece, offset = pos, after = pos + bytes.length;
    attempt++;
    piece.sent = true;
    if (after < file.size && ahead?.at !== after) ahead = { at: after, ready: read(after, until) };

    const cut = new AbortController(), off = lane.onChange(() => { if (lane.session() !== session) cut.abort(); });
    let answer;
    try {
      answer = await result(lane.post({ "X-ED-Upload": upload!, "X-ED-Offset": String(offset), "X-ED-Try": String(attempt), "X-ED-Sum": sum,
        "X-ED-Mac": pieceMac(session.uploadKey(upload!), offset, attempt, sum) }, bytes, cut.signal));
    } catch (error) { cut.abort(); throw error; } finally { off(); }

    if (answer.word !== "mac") macs = 0;
    if (answer.word !== "notNow") notNow = 0;
    switch (answer.word) {
      case "stored": case "offset": {
        const went = take(answer.next);
        if (went === null) return wrong();
        if (went) { say("sending"); return null; }
        return again(session);
      }
      case "lost": return again(session);
      // Bound to a session that has ended: asked once at once, then without hurry.
      case "session": if (asked) return again(session); unsure = true; return null;
      case "mac": if (++macs > 1) { drop(); return failed("failed"); } unsure = true; return null;
      case "notNow":
        if (++notNow >= NOT_NOW.times) return failed("failed");
        say("link");
        await pause(NOT_NOW.ms);
        return null;
      case "unknown": case "write": return startOver();
      case "rights": reset(); return failed("refused");
      case "space": reset(); return failed("space");
      case "header": case "length": drop(); return failed("failed");
      case "failed": return failed("failed");
    }
  }

  async function finish(): Promise<End | null> {
    endingBefore = ending;
    ending = true;
    say("saving");
    const sum = b64u(hash.clone().digest());
    // (Taken before asking: the link may end with this answer, and its key with it.)
    const key = lane.session()?.uploadKey(upload!), reply = await ask("files.end", { upload, sha256: sum });
    if (!isReply(reply)) return reply;
    if (reply.word) ending = false;
    switch (reply.word) {
      case null: break;
      case "unknown": case "sum": case "write": return startOver();
      case "space": case "folder": reset(); return failed(reply.word);
      case "incomplete": return wrong();
      default: return failed("failed");
    }
    const { name, folder, proof } = reply.said;
    if (typeof name !== "string" || (folder !== null && typeof folder !== "string")) return failed("failed");
    if (!key || !sameMac(proof, savedProof(key, sum, name))) {
      if (++proofs > 1) return failed("failed");
      unsure = true;
      return null;
    }
    reset();
    return { end: "saved", name, folder, sha256: sum };
  }

  async function go(): Promise<End> {
    if (file.size > MAX_FILE) return failed("size");
    // A picture without a byte is one its cloud has not given to the phone: "saved" would cost the person the photo.
    if (!file.size && /^(image|video)\//.test(file.type)) return failed("read");
    say("sending");
    for (;;) {
      await way();
      const end = await (!upload ? begin() : unsure ? status() : pos < file.size ? sendPiece() : finish());
      if (end) return end;
    }
  }

  return {
    async run() {
      stop = new AbortController();
      restarts = stumbles = busy = notNow = drops = macs = proofs = 0;
      if (upload) unsure = true;
      try { return await go(); }
      catch (error) {
        if (error === CANCELLED) return { end: "cancelled" };
        // A fault of this page: the file was not sent, and the person reads that instead of waiting for ever.
        if (typeof reportError === "function") reportError(error);
        return failed("failed");
      }
    },
    cancel() {
      stop.abort();
      // The PC may be making the upload right now: it goes as soon as its name is known.
      if (!upload) void beginning?.then((answer) => {
        const id = answer.outcome === "answered" ? (answer.result as { upload?: unknown } | null)?.upload : null;
        if (isId(id)) void lane.ask("files.cancel", { upload: id });
      });
      drop();
    },
  };
}
