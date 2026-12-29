// One file from the phone to the PC, step by step as contract-upload says (sections 3, 7 and 8): every word of the PC, a lost
// link at every moment, the road in the middle, a page that sleeps. The PC (testPc.ts) checks every piece itself, so "arrived"
// here always means: the same bytes, once.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendFile, type End, type FileSender, type Progress } from "./sendFile";
import { MAX_FILE, PIECE } from "./pieces";
import { TestPc, testFile, type Seen, type Twist } from "./testPc";

let pc: TestPc, visibility: "visible" | "hidden", shown: Set<() => void>;
const turn = (to: "visible" | "hidden") => { visibility = to; for (const fn of [...shown]) fn(); };
const later = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  visibility = "visible";
  shown = new Set();
  vi.useFakeTimers();
  vi.stubGlobal("document", { get visibilityState() { return visibility; }, addEventListener: (_: string, fn: () => void) => { shown.add(fn); }, removeEventListener: (_: string, fn: () => void) => { shown.delete(fn); } });
  pc = new TestPc();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

type TestFile = ReturnType<typeof testFile>;
interface Run { file: TestFile; sender: FileSender; end: () => End | null; phases: string[]; progress: Progress[]; again: () => void }
/** Starts sending; nothing has run yet when this returns. */
function start(file = testFile(2 * PIECE + 1000)): Run {
  let end: End | null = null;
  const progress: Progress[] = [];
  const sender = sendFile(file, pc, (now) => progress.push(now), { turn: async () => undefined });
  const run = () => { end = null; void sender.run().then((e) => { end = e; }); };
  run();
  return { file, sender, end: () => end, progress, again: run, get phases() { return progress.map((p) => p.phase).filter((phase, i, all) => phase !== all[i - 1]); } };
}
const saved = (name = "IMG_0001.jpg", folder: string | null = "EmberDeck") => ({ end: "saved", name, folder, sha256: expect.stringMatching(/^[\w-]{43}$/) as string });
const failed = (why = "failed") => ({ end: "failed", why });
/** The PC has the file, whole and once. */
function arrived(file: TestFile, copies = 1) {
  expect(pc.saved).toHaveLength(copies);
  expect(pc.saved.at(-1)!.bytes).toEqual(file.bytes);
}
/** Bends the n-th request of a kind (from 1). */
const bend = (what: Seen["what"], nth: number | ((n: number) => boolean), twist: Twist) => {
  pc.twist = (seen, count) => (seen.what === what && (typeof nth === "number" ? count === nth : nth(count)) ? twist : undefined);
};

describe("a command the PC had no room for", () => {
  it.each([["files.begin", "begin begin 0#1 end"], ["files.end", "begin 0#1 end end"]] as const)("%s: the same again after a second, and nobody calls it a broken link", async (what, story) => {
    bend(what, 1, "dropped");
    const run = start(testFile(10));
    await later(900);
    expect(run.end()).toBeNull();
    await later(200);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe(story);
    expect(run.phases).not.toContain("link");
    const [first, second] = pc.asked(what);
    expect(second.args).toEqual(first.args);
  });
  it("as often as it takes, for a minute; it is no stumble", async () => {
    bend("files.begin", (n) => n <= 50, "dropped");
    const run = start(testFile(10));
    await later(50_500);
    expect(run.end()).toEqual(saved());
    bend("files.begin", () => true, "dropped");
    const never = start(testFile(11));
    await later(70_000);
    expect(never.end()).toEqual(failed());
  });
  it("counts them one after the other: what went through in between starts the count anew", async () => {
    pc.twist = (seen, count) => ((seen.what === "files.begin" || seen.what === "files.end") && count <= 40 ? "dropped" : undefined);
    const run = start(testFile(10));
    await later(81_000);
    expect(run.end()).toEqual(saved());
  });
  it("can still be cancelled while the end was not taken: the PC has not begun with it", async () => {
    bend("files.end", () => true, "dropped");
    const run = start(testFile(10));
    await later(2_500);
    expect(run.progress.at(-1)!.ending).toBe(false);
  });
});

describe("a file that arrives", () => {
  it("goes piece after piece and counts only with the PC's proof", async () => {
    const run = start();
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 1#2 2#3 end");
    arrived(run.file);
    expect(pc.asked("files.begin")[0].args).toEqual({ name: "IMG_0001.jpg", size: 2 * PIECE + 1000, type: "image/jpeg", once: expect.stringMatching(/^[\w-]{22}$/) });
    const sent = run.progress.map((p) => p.sent);
    expect(sent.at(-1)).toBe(run.file.size);
    expect([...sent].sort((a, b) => a - b)).toEqual(sent);
    expect(run.phases).toEqual(["sending", "saving"]);
  });

  it.each([[0, "begin end"], [1, "begin 0#1 end"], [PIECE, "begin 0#1 end"], [2 * PIECE, "begin 0#1 1#2 end"]])("of %i bytes", async (size, story) => {
    const run = start(testFile(size, { name: "notes.txt", type: "text/plain" }));
    await later(0);
    expect(run.end()).toEqual(saved("notes.txt"));
    expect(pc.story).toBe(story);
    arrived(run.file);
  });

  it("keeps the name to what the PC may read, and leaves out a type it would not take", async () => {
    const run = start(testFile(1, { name: "x".repeat(1100) + "\uD83D.jpg", type: "a/" + "b".repeat(100) }));
    await later(0);
    const { name, ...rest } = pc.asked("files.begin")[0].args as { name: string };
    expect(name).toBe("x".repeat(1019) + "\uFFFD.jpg");
    expect(rest).not.toHaveProperty("type");
    expect(run.end()).toMatchObject({ end: "saved" });
    pc = new TestPc();
    start(testFile(1, { type: "" }));
    await later(0);
    expect(pc.asked("files.begin")[0].args).not.toHaveProperty("type");
  });

  it("may lie at the top of a drive, whose folder has no name", async () => {
    pc.folder = null;
    const run = start(testFile(5));
    await later(0);
    expect(run.end()).toEqual(saved("IMG_0001.jpg", null));
  });

  it("reads the next piece while the PC still takes the one before", async () => {
    pc.hold = true;
    const run = start();
    await later(0);
    expect(pc.story).toBe("begin 0#1");
    expect(run.file.reads).toEqual([0, 1]);
    pc.held.shift()!();
    await later(0);
    expect(run.file.reads).toEqual([0, 1, 2]);
  });
});

describe("a file that cannot be sent at all", () => {
  it("is larger than the PC takes: nothing is asked", async () => {
    const run = start({ ...testFile(0), size: MAX_FILE + 1 });
    await later(0);
    expect(run.end()).toEqual(failed("size"));
    expect(pc.story).toBe("");
  });
  it("is a picture without a single byte (its cloud has not given it to the phone): never called saved", async () => {
    const run = start(testFile(0));
    await later(0);
    expect(run.end()).toEqual(failed("read"));
    expect(pc.story).toBe("");
  });
  it("cannot be read on the phone: the PC hears that nothing more comes", async () => {
    const file = testFile(2 * PIECE);
    const run = start({ ...file, slice: (from = 0, to = 0) => (from ? { arrayBuffer: () => Promise.reject(new DOMException("gone", "NotReadableError")) } as Blob : file.slice(from, to)) });
    await later(0);
    expect(run.end()).toEqual(failed("read"));
    expect(pc.story).toBe("begin 0#1 cancel");
    expect(pc.saved).toEqual([]);
  });
  it("has become shorter on the phone since it was picked", async () => {
    const file = testFile(2 * PIECE);
    const run = start({ ...file, slice: (from = 0) => ({ arrayBuffer: async () => file.bytes.slice(from, from + 100).buffer }) as Blob });
    await later(0);
    expect(run.end()).toEqual(failed("read"));
    expect(pc.story).toBe("begin cancel");
  });
});

describe("what the PC says at the beginning", () => {
  it.each(["size", "space", "folder"])("%s: the file is not sent", async (word) => {
    bend("files.begin", 1, { result: { error: word } });
    const run = start();
    await later(0);
    expect(run.end()).toEqual(failed(word));
    expect(pc.story).toBe("begin");
  });
  it("a refusal: this device may not send files", async () => {
    bend("files.begin", 1, { refused: true });
    const run = start();
    await later(0);
    expect(run.end()).toEqual(failed("refused"));
  });
  it("busy: again every 5 s with the same word, twelve times at most", async () => {
    bend("files.begin", (n) => n <= 3, { result: { error: "busy" } });
    const run = start(testFile(10));
    await later(4_999);
    expect(pc.story).toBe("begin");
    await later(10_001);
    expect(run.end()).toEqual(saved());
    expect(new Set(pc.asked("files.begin").map((s) => s.args!.once)).size).toBe(1);

    pc = new TestPc();
    bend("files.begin", () => true, { result: { error: "busy" } });
    const never = start(testFile(10));
    await later(59_000);
    expect(never.end()).toBeNull();
    await later(1_000);
    expect(never.end()).toEqual(failed());
    expect(pc.asked("files.begin")).toHaveLength(13);
  });
  it.each([
    ["no upload", { piece: PIECE, next: 0 }], ["another size of the pieces", { upload: "QEFCQ0RFRkdISUpLTE1OTw", piece: 1024, next: 0 }],
    ["an upload that is no id", { upload: "x\ny", piece: PIECE, next: 0 }], ["nothing", null], ["a word nobody knows", { error: "banana" }],
  ])("%s: not usable, so it failed", async (_, result) => {
    bend("files.begin", 1, { result });
    const run = start();
    await later(0);
    expect(run.end()).toEqual(failed());
    expect(pc.asked("piece")).toHaveLength(0);
  });
  it("the answer is lost with the link: the same word again makes no second upload", async () => {
    pc.twist = (seen, count) => { if (seen.what !== "files.begin" || count > 1) return undefined; queueMicrotask(() => pc.goAway()); return "lostAfter"; };
    const run = start(testFile(10));
    await later(60_000);
    expect(run.phases).toEqual(["sending", "link"]);
    pc.signIn();
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.uploads.size).toBe(1);
    expect(pc.story).toBe("begin begin 0#1 end");
  });
  it("the answer is lost although the link stands: again after 1, 2, 4, 8 and 16 s, then it failed", async () => {
    bend("files.begin", () => true, "lost");
    const run = start(testFile(10));
    await later(31_000);
    expect(pc.asked("files.begin").map((s, _, all) => s.at - all[0].at)).toEqual([0, 1_000, 3_000, 7_000, 15_000, 31_000]);
    expect(run.end()).toEqual(failed());
  });
});

describe("what the PC says to a piece", () => {
  it.each(["header", "length"] as const)("%s: a mistake of ours, the upload goes", async (word) => {
    bend("piece", 2, { piece: { word } });
    const run = start();
    await later(0);
    expect(run.end()).toEqual(failed());
    expect(pc.story).toBe("begin 0#1 1#2 cancel");
    // "Noch mal" begins anew.
    pc.twist = () => undefined;
    run.again();
    await later(0);
    expect(run.end()).toEqual(saved());
    arrived(run.file);
  });
  it.each([["rights", "refused"], ["space", "space"]] as const)("%s: over for this file, and the others need not try", async (word, why) => {
    bend("piece", 2, { piece: { word } });
    const run = start();
    await later(0);
    expect(run.end()).toEqual(failed(why));
    expect(pc.story).toBe("begin 0#1 1#2");
  });
  it.each(["unknown", "write"] as const)("%s: starts over with a new word, twice at most", async (word) => {
    pc.twist = (seen, count) => { if (seen.what !== "piece" || count !== 2) return undefined; pc.uploads.clear(); return { piece: { word } }; };
    const run = start();
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 1#2 begin 0#1 1#2 2#3 end");
    expect(new Set(pc.asked("files.begin").map((s) => s.args!.once)).size).toBe(2);
    arrived(run.file);

    pc = new TestPc();
    bend("piece", () => true, { piece: { word } });
    const never = start();
    await later(0);
    expect(never.end()).toEqual(failed());
    expect(pc.asked("files.begin")).toHaveLength(3);
  });
  it("session: binds the upload to the session in charge, then the same piece with a higher number", async () => {
    bend("piece", 2, { piece: { word: "session" } });
    const run = start();
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 1#2 status 1#3 2#4 end");
    arrived(run.file);
  });
  it("session again right after that: no hurry any more, and not for ever", async () => {
    bend("piece", (n) => n >= 2, { piece: { word: "session" } });
    const run = start();
    await later(0);
    expect(pc.story).toBe("begin 0#1 1#2 status 1#3");
    await later(1_000);
    expect(pc.story).toBe("begin 0#1 1#2 status 1#3 status 1#4");
    await later(60_000);
    expect(run.end()).toEqual(failed());
    expect(pc.asked("piece")).toHaveLength(8);
  });
  it("mac: once more after asking where we are; a second time in a row it failed", async () => {
    bend("piece", 2, { piece: { word: "mac" } });
    const run = start();
    await later(5_000);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 1#2 status 1#3 2#4 end");

    pc = new TestPc();
    bend("piece", (n) => n >= 2, { piece: { word: "mac" } });
    const never = start();
    await later(5_000);
    expect(never.end()).toEqual(failed());
    expect(pc.story).toBe("begin 0#1 1#2 status 1#3 cancel");
  });
  it("offset with the place after this piece: the PC has it already", async () => {
    // The first answer is lost, the PC kept the piece.
    bend("piece", 2, "lostAfter");
    const run = start();
    await later(1_000);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 1#2 status 2#3 end");
    arrived(run.file);

    pc = new TestPc();
    pc.twist = (seen, count) => { if (seen.what !== "piece" || count !== 2) return undefined; queueMicrotask(() => undefined); return { piece: { word: "offset", next: 2 * PIECE } }; };
    const told = start();
    await later(0);
    // (The PC of this test never got the piece: it says so at the next one, and the file starts over.)
    expect(pc.story.startsWith("begin 0#1 1#2 2#3 cancel begin 0#1")).toBe(true);
    expect(told.end()).toEqual(saved());
    arrived(told.file);
  });
  it("offset with the same place: again, but slower each time", async () => {
    bend("piece", (n) => n === 2 || n === 3, { piece: { word: "offset", next: PIECE } });
    const run = start();
    await later(999);
    expect(pc.story).toBe("begin 0#1 1#2");
    await later(1);
    expect(pc.story).toBe("begin 0#1 1#2 status 1#3");
    await later(2_000);
    expect(run.end()).toEqual(saved());
    arrived(run.file);
  });
  it("offset with any other place: the upload goes and the file starts over", async () => {
    bend("piece", 2, { piece: { word: "offset", next: 7 } });
    const run = start();
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 1#2 cancel begin 0#1 1#2 2#3 end");
    arrived(run.file);
  });
  it("not now: the same piece every 2 s, sixty times, and no stumble", async () => {
    bend("piece", (n) => n >= 2 && n <= 30, { piece: { word: "notNow" } });
    const run = start();
    await later(57_999);
    expect(run.end()).toBeNull();
    expect(pc.asked("files.status")).toHaveLength(0);
    await later(1);
    expect(run.end()).toEqual(saved());
    arrived(run.file);

    pc = new TestPc();
    bend("piece", () => true, { piece: { word: "notNow" } });
    const never = start();
    await later(117_999);
    expect(never.end()).toBeNull();
    await later(1);
    expect(never.end()).toEqual(failed());
    expect(pc.asked("piece")).toHaveLength(60);
  });
  it("failed: stops there, and \"Noch mal\" goes on at that place", async () => {
    bend("piece", 2, { piece: { word: "failed" } });
    const run = start();
    await later(0);
    expect(run.end()).toEqual(failed());
    expect(pc.story).toBe("begin 0#1 1#2");
    run.again();
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 1#2 status 1#3 2#4 end");
    arrived(run.file);
  });
  it("nothing although the link stands: 1, 2, 4, 8, 16 s, the sixth time it failed; progress starts the count anew", async () => {
    bend("piece", (n) => n >= 2 && n <= 7, "lost");
    const run = start();
    await later(30_999);
    expect(run.end()).toBeNull();
    await later(1);
    expect(run.end()).toEqual(failed());
    expect(pc.asked("piece").slice(1).map((s, _, all) => s.at - all[0].at)).toEqual([0, 1_000, 3_000, 7_000, 15_000, 31_000]);
    // "Noch mal": asks where it stands and goes on there.
    run.again();
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.asked("files.begin")).toHaveLength(1);
    arrived(run.file);

    pc = new TestPc();
    // Five misses, one piece, five misses: never six in a row.
    bend("piece", (n) => n !== 6 && n <= 11, "lost");
    const patient = start();
    await later(63_000);
    expect(patient.end()).toEqual(saved());
    arrived(patient.file);
  });
});

describe("the link goes down in the middle", () => {
  it("waits however long it takes, asks where the file stands and goes on; the piece whose answer was lost counts", async () => {
    pc.hold = true;
    const run = start();
    await later(0);
    pc.held.shift()!();
    await later(0);
    expect(pc.story).toBe("begin 0#1 1#2");
    // The PC has piece 1, but its answer never arrives.
    pc.goAway();
    await later(3_600_000);
    expect(run.phases).toEqual(["sending", "link"]);
    expect(pc.story).toBe("begin 0#1 1#2");
    pc.hold = false;
    pc.signIn();
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 1#2 status 2#3 end");
    expect(run.phases).toEqual(["sending", "link", "sending", "saving"]);
    arrived(run.file);
  });
  it("sends the piece again when the PC did not get it, with a higher number and the new session's key", async () => {
    pc.twist = (seen, count) => { if (seen.what !== "piece" || count !== 2) return undefined; queueMicrotask(() => pc.goAway()); return "lost"; };
    const run = start();
    await later(100);
    const before = pc.asked("piece").at(-1)!.args!;
    pc.signIn();
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 1#2 status 1#3 2#4 end");
    expect(pc.asked("piece")[2].args!["X-ED-Mac"]).not.toBe(before["X-ED-Mac"]);
    arrived(run.file);
  });
  it("hands nothing to whoever answers in the PC's place: after the break only a question goes out until the PC has answered it", async () => {
    pc.hold = true;
    const run = start();
    await later(0);
    // Another session is in charge at once, as after a switch between socket and HTTP.
    pc.signIn();
    await later(0);
    expect(pc.aborted).toBe(1);
    expect(pc.story).toBe("begin 0#1 status 1#2");
    pc.hold = false;
    for (const answer of pc.held.splice(0)) answer();
    await later(0);
    expect(run.end()).toEqual(saved());
    arrived(run.file);
  });
  it("does not begin a piece while the page only checks its link, but lets the one under way finish", async () => {
    pc.hold = true;
    const run = start();
    await later(0);
    pc.check(false);
    await later(0);
    expect(pc.aborted).toBe(0);
    pc.held.shift()!();
    await later(500);
    expect(pc.story).toBe("begin 0#1");
    pc.hold = false;
    pc.check(true);
    await later(0);
    expect(pc.story).toBe("begin 0#1 status 1#2 2#3 end");
    expect(run.end()).toEqual(saved());
    arrived(run.file);
  });
  it("starts over by itself when EmberDeck was restarted meanwhile", async () => {
    pc.twist = (seen, count) => { if (seen.what !== "piece" || count !== 2) return undefined; queueMicrotask(() => { pc.goAway(); pc.uploads.clear(); }); return "lost"; };
    const run = start();
    await later(5_000);
    pc.signIn();
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 1#2 status begin 0#1 1#2 2#3 end");
    arrived(run.file);
  });
  it("an answer over the link that was replaced binds nothing: the one in charge is asked first", async () => {
    const old = pc.session()!;
    bend("files.begin", 1, undefined);
    const ask = pc.ask.bind(pc);
    pc.ask = async (method, args) => {
      const answer = await ask(method, args);
      // While the answer was on its way another session took over.
      if (method === "files.begin" && pc.session() === old) pc.signIn();
      return answer;
    };
    const run = start(testFile(10));
    await later(0);
    expect(pc.story).toBe("begin status 0#1 end");
    expect(run.end()).toEqual(saved());
  });
  /** A file whose first piece takes a second to read (a photo that is still coming out of its cloud). */
  const slowly = (size: number) => { const file = testFile(size); return { ...file, slice: (from = 0, to = size) => ({ arrayBuffer: async () => { await new Promise((resolve) => setTimeout(resolve, 1_000)); return file.slice(from, to).arrayBuffer(); } }) as Blob }; };
  it.each([
    ["the session changes", () => pc.signIn(), "begin status 0#1 end"], ["the page goes to the back", () => { turn("hidden"); setTimeout(() => turn("visible"), 5_000); }, "begin status 0#1 end"],
    ["the link moves to the road", () => { pc.move(true); setTimeout(() => pc.move(false), 5_000); }, "begin status 0#1 end"],
  ])("%s while the phone still reads the piece: it does not go out like that", async (_, what, story) => {
    const run = start(slowly(10) as TestFile);
    await later(500);
    what();
    await later(600);
    await later(20_000);
    expect(pc.story).toBe(story);
    expect(run.end()).toEqual(saved());
  });
  it("believes no PC that has a piece which was never sent", async () => {
    pc.twist = (seen, count) => (seen.what === "files.status" && count === 1 ? { result: { next: 10 } } : undefined);
    const run = start(slowly(10) as TestFile);
    await later(500);
    pc.signIn();
    await later(20_000);
    expect(pc.story).toBe("begin status cancel begin 0#1 end");
    expect(run.end()).toEqual(saved());
  });
  it("believes the proof that was the last thing the link brought: its key is gone by the time it is looked at", async () => {
    const ask = pc.ask.bind(pc);
    pc.ask = async (method, args) => { const said = await ask(method, args); if (method === "files.end") pc.goAway(); return said; };
    const run = start(testFile(10));
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 end");
  });
  it("the right is taken away: the new session refuses, and this is no lost link", async () => {
    pc.twist = (seen) => (seen.what === "files.status" ? { refused: true } : undefined);
    pc.hold = true;
    const run = start();
    await later(0);
    pc.signIn();
    await later(0);
    expect(run.end()).toEqual(failed("refused"));
  });
});

describe("a page that sleeps", () => {
  it("sends nothing new while it is hidden, and goes on when it is back", async () => {
    pc.hold = true;
    const run = start();
    await later(0);
    turn("hidden");
    pc.held.shift()!();
    await later(600_000);
    expect(pc.story).toBe("begin 0#1");
    pc.hold = false;
    turn("visible");
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 status 1#2 2#3 end");
    arrived(run.file);
  });
  it("does not even begin while it is hidden", async () => {
    visibility = "hidden";
    const run = start(testFile(10));
    await later(10_000);
    expect(pc.story).toBe("");
    turn("visible");
    await later(0);
    expect(run.end()).toEqual(saved());
  });
});

describe("on the road in the middle", () => {
  it("sends nothing and cancels nothing, looks for home at once and every 10 s, and goes on there", async () => {
    pc.hold = true;
    const run = start();
    await later(0);
    const from = Date.now();
    pc.move(true);
    await later(0);
    pc.hold = false;
    for (const answer of pc.held.splice(0)) answer();
    await later(25_000);
    expect(run.phases).toEqual(["sending", "road"]);
    expect(pc.story).toBe("begin 0#1");
    expect(pc.looks.map((at) => at - from)).toEqual([0, 10_000, 20_000]);
    pc.move(false);
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 status 1#2 2#3 end");
    arrived(run.file);
  });
  it("looks thirty times, and never while the page is hidden", async () => {
    pc.road = true;
    start();
    await later(100_000);
    expect(pc.looks).toHaveLength(11);
    turn("hidden");
    await later(100_000);
    expect(pc.looks).toHaveLength(11);
    turn("visible");
    await later(3_600_000);
    expect(pc.looks).toHaveLength(30);
    expect(pc.story).toBe("");
  });
  it("away for so long that the PC forgot it: starts over by itself, as often as that happens", async () => {
    const run = start();
    pc.hold = true;
    await later(0);
    for (let trip = 0; trip < 4; trip++) {
      pc.move(true);
      await later(3_700_000);
      pc.uploads.clear();
      pc.move(false);
      await later(0);
      expect(run.end()).toBeNull();
    }
    pc.hold = false;
    for (const answer of pc.held.splice(0)) answer();
    await later(0);
    expect(run.end()).toEqual(saved());
    arrived(run.file);
  });
  it("the PC says road although the page is home again: once more after a second", async () => {
    bend("files.status", 1, { result: { error: "road" } });
    pc.hold = true;
    const run = start();
    await later(0);
    pc.signIn();
    pc.hold = false;
    for (const answer of pc.held.splice(0)) answer();
    await later(999);
    expect(pc.asked("files.status")).toHaveLength(1);
    await later(1);
    expect(run.end()).toEqual(saved());
    arrived(run.file);
  });
});

describe("the end", () => {
  it("without the PC's right proof it is never called saved: asked again, and the second time in a row it failed", async () => {
    const wrong = { name: "IMG_0001.jpg", folder: "EmberDeck", proof: "x".repeat(43) };
    bend("files.end", 1, { result: wrong });
    const run = start(testFile(10));
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 end status end");

    for (const result of [wrong, { name: "IMG_0001.jpg", folder: "EmberDeck" }, { ...wrong, proof: null }]) {
      pc = new TestPc();
      bend("files.end", () => true, { result });
      const never = start(testFile(10));
      await later(0);
      expect(never.end()).toEqual(failed());
      expect(pc.asked("files.end")).toHaveLength(2);
    }
  });
  it.each([["no name", { folder: "EmberDeck" }], ["a folder that is no text", { name: "a", folder: 5 }], ["nothing", null]])("%s: not usable, so it failed", async (_, result) => {
    bend("files.end", () => true, { result });
    const run = start(testFile(10));
    await later(0);
    expect(run.end()).toEqual(failed());
  });
  it.each(["sum", "write", "unknown"])("%s: starts over", async (word) => {
    pc.twist = (seen, count) => { if (seen.what !== "files.end" || count !== 1) return undefined; pc.uploads.clear(); return { result: { error: word } }; };
    const run = start(testFile(10));
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 end begin 0#1 end");
    arrived(run.file);
  });
  it.each(["space", "folder"])("%s: over", async (word) => {
    bend("files.end", 1, { result: { error: word } });
    const run = start(testFile(10));
    await later(0);
    expect(run.end()).toEqual(failed(word));
  });
  it("incomplete: something is wrong with what we believe, so it starts over", async () => {
    bend("files.end", 1, { result: { error: "incomplete", next: 0 } });
    const run = start(testFile(10));
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 end cancel begin 0#1 end");
  });
  it("its answer is lost: asked again, and no second file appears", async () => {
    pc.twist = (seen, count) => { if (seen.what !== "files.end" || count > 1) return undefined; queueMicrotask(() => pc.goAway()); return "lostAfter"; };
    const run = start(testFile(10));
    await later(90_000);
    pc.signIn();
    await later(0);
    expect(run.end()).toEqual(saved());
    expect(pc.story).toBe("begin 0#1 end status end");
    arrived(run.file);
  });
  it("says that the PC is saving while it does", async () => {
    let answer = () => undefined as void;
    const ask = pc.ask.bind(pc);
    pc.ask = (method, args) => (method === "files.end" ? new Promise((resolve) => { answer = () => void ask(method, args).then(resolve); }) : ask(method, args));
    const run = start(testFile(10));
    await later(20_000);
    expect(run.phases).toEqual(["sending", "saving"]);
    answer();
    await later(0);
    expect(run.end()).toEqual(saved());
  });
});

describe("cancelled by the person", () => {
  it("stops the piece under way and tells the PC", async () => {
    pc.hold = true;
    const run = start();
    await later(0);
    run.sender.cancel();
    await later(0);
    expect(run.end()).toEqual({ end: "cancelled" });
    expect(pc.aborted).toBe(1);
    expect(pc.story).toBe("begin 0#1 cancel");
    expect(pc.uploads.size).toBe(0);
  });
  it("at once while it waits for the link, for home or for a pause", async () => {
    pc.goAway();
    const away = start();
    await later(100);
    away.sender.cancel();
    await later(0);
    expect(away.end()).toEqual({ end: "cancelled" });
    pc = new TestPc();
    pc.road = true;
    const road = start();
    await later(100);
    road.sender.cancel();
    await later(60_000);
    expect(road.end()).toEqual({ end: "cancelled" });
    expect(pc.looks).toHaveLength(1);
    pc = new TestPc();
    bend("files.begin", () => true, { result: { error: "busy" } });
    const busy = start();
    await later(100);
    busy.sender.cancel();
    await later(60_000);
    expect(busy.end()).toEqual({ end: "cancelled" });
    expect(pc.story).toBe("begin");
  });
  it("while the PC still makes the upload: it goes as soon as the PC has named it", async () => {
    let answer = () => undefined as void;
    const ask = pc.ask.bind(pc);
    pc.ask = (method, args) => (method === "files.begin" ? new Promise((resolve) => { answer = () => void ask(method, args).then(resolve); }) : ask(method, args));
    const run = start();
    await later(0);
    run.sender.cancel();
    await later(0);
    expect(run.end()).toEqual({ end: "cancelled" });
    answer();
    await later(0);
    expect(pc.story).toBe("begin cancel");
    expect(pc.uploads.size).toBe(0);
  });
  it("tells the PC nothing about a file that is over", async () => {
    const run = start(testFile(10));
    await later(0);
    expect(run.end()).toEqual(saved());
    run.sender.cancel();
    await later(0);
    expect(pc.story).toBe("begin 0#1 end");
  });
  it("a file that failed and is given up leaves nothing on the PC either", async () => {
    bend("piece", 2, { piece: { word: "failed" } });
    const run = start();
    await later(0);
    expect(run.end()).toEqual(failed());
    run.sender.cancel();
    await later(0);
    expect(pc.uploads.size).toBe(0);
  });
});

describe("ids of open uploads, for a page that is loaded anew", () => {
  const kept = () => (JSON.parse(sessionStorage.getItem("emberdeck.remote.send") ?? "{\"uploads\":[]}") as { uploads: string[] }).uploads;
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } });
  });
  it("are kept while the upload is open, and nothing but the id", async () => {
    pc.hold = true;
    const run = start(testFile(10, { name: "secret.jpg" }));
    await later(0);
    expect(kept()).toEqual([[...pc.uploads.keys()][0]]);
    expect(sessionStorage.getItem("emberdeck.remote.send")).not.toContain("secret");
    pc.held.shift()!();
    await later(0);
    expect(run.end()).toEqual(saved("secret.jpg"));
    expect(kept()).toEqual([]);
  });
  it("go when the PC has dropped the upload or the person cancels", async () => {
    pc.hold = true;
    const run = start();
    await later(0);
    run.sender.cancel();
    await later(0);
    expect(kept()).toEqual([]);
    pc = new TestPc();
    bend("piece", 1, { piece: { word: "space" } });
    start();
    await later(0);
    expect(kept()).toEqual([]);
  });
});
