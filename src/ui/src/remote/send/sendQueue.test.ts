// Several files, one after the other, and what the person sees of them: rows with their state, counts that do not flicker, "Noch
// mal", and what is left of it all when the page is loaded anew.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PIECE } from "./pieces";
import { SHOW_PAUSE_MS, sendQueue, type SendQueue } from "./sendQueue";
import { TestPc, testFile } from "./testPc";

let pc: TestPc, queue: SendQueue, store: Map<string, string>;
const later = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const file = (name: string, size = 10) => testFile(size, { name }) as unknown as File;
const rows = () => queue.get().rows.map((row) => `${row.name} ${row.state}${row.why ? ` ${row.why}` : ""}`);
const row = (name: string) => queue.get().rows.find((r) => r.name === name)!;

beforeEach(() => {
  store = new Map();
  vi.useFakeTimers();
  vi.stubGlobal("sessionStorage", { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } });
  pc = new TestPc();
  queue = sendQueue(pc, { turn: async () => undefined });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("several files", () => {
  it("go one after the other, each whole before the next begins", async () => {
    queue.add([file("a", PIECE + 1), file("b"), file("c")]);
    expect(rows()).toEqual(["a active", "b queued", "c queued"]);
    expect(queue.get().busy).toBe(true);
    await later(0);
    expect(pc.story).toBe("begin 0#1 1#2 end begin 0#1 end begin 0#1 end");
    expect(rows()).toEqual(["a saved", "b saved", "c saved"]);
    expect(queue.get().busy).toBe(false);
    expect(row("a")).toMatchObject({ folder: "EmberDeck", sent: PIECE + 1, size: PIECE + 1 });
    expect(pc.saved.map((s) => s.name)).toEqual(["a", "b", "c"]);
  });

  it("picked while others are on their way join the end", async () => {
    pc.hold = true;
    queue.add([file("a")]);
    await later(0);
    queue.add([file("b")]);
    expect(rows()).toEqual(["a active", "b queued"]);
    pc.hold = false;
    for (const answer of pc.held.splice(0)) answer();
    await later(0);
    expect(rows()).toEqual(["a saved", "b saved"]);
  });

  it("one the phone cannot read does not stop the others", async () => {
    const broken = { ...testFile(10, { name: "b" }), slice: () => ({ arrayBuffer: () => Promise.reject(new Error("gone")) }) as unknown as Blob };
    queue.add([file("a"), broken as unknown as File, file("c")]);
    await later(0);
    expect(rows()).toEqual(["a saved", "b failed read", "c saved"]);
  });

  it.each(["space", "folder"])("%s stops them all; what arrived stays", async (word) => {
    pc.twist = (seen, count) => (seen.what === "files.begin" && count === 2 ? { result: { error: word } } : undefined);
    queue.add([file("a"), file("b"), file("c"), file("d")]);
    await later(0);
    expect(rows()).toEqual(["a saved", `b failed ${word}`, `c failed ${word}`, `d failed ${word}`]);
    expect(pc.asked("files.begin")).toHaveLength(2);
    expect(queue.get().busy).toBe(false);
  });

  it("a refusal stops them all, too", async () => {
    pc.twist = () => ({ refused: true });
    queue.add([file("a"), file("b")]);
    await later(0);
    expect(rows()).toEqual(["a failed refused", "b failed refused"]);
    expect(pc.seen).toHaveLength(1);
  });

  it("a fault of our own ends as one file that was not sent, never as a list that stands still", async () => {
    const reported = vi.fn();
    vi.stubGlobal("reportError", reported);
    const post = pc.post.bind(pc);
    pc.post = (...args) => (pc.asked("files.begin").length === 1 ? Promise.reject(new TypeError("a mistake")) : post(...args));
    queue.add([file("a"), file("b")]);
    await later(0);
    expect(rows()).toEqual(["a failed failed", "b saved"]);
    expect(reported).toHaveBeenCalledOnce();
  });

  it("nothing picked changes nothing", () => {
    const before = queue.get();
    queue.add([]);
    expect(queue.get()).toBe(before);
  });
});

describe("the person", () => {
  it("cancels one: it is never asked for, and the others go on", async () => {
    pc.hold = true;
    queue.add([file("a"), file("b"), file("c")]);
    await later(0);
    queue.cancel(row("b").id);
    queue.cancel(row("a").id);
    pc.hold = false;
    await later(0);
    expect(rows()).toEqual(["a cancelled", "b cancelled", "c saved"]);
    expect(pc.story).toBe("begin 0#1 cancel begin 0#1 end");
  });

  it("cancels everything that is not over yet", async () => {
    pc.hold = true;
    queue.add([file("a"), file("b"), file("c")]);
    await later(0);
    pc.held.shift()!();
    await later(0);
    expect(rows()).toEqual(["a saved", "b active", "c queued"]);
    queue.cancelAll();
    await later(1_000);
    expect(rows()).toEqual(["a saved", "b cancelled", "c cancelled"]);
    expect(queue.get().busy).toBe(false);
    expect(pc.asked("files.begin")).toHaveLength(2);
  });

  it("sends once more what did not arrive, all of it or one, and it goes on where it stood", async () => {
    pc.twist = (seen, count) => (seen.what === "piece" && count === 2 ? { piece: { word: "failed" } } : undefined);
    queue.add([file("a", 2 * PIECE), file("b")]);
    await later(0);
    expect(rows()).toEqual(["a failed failed", "b saved"]);
    queue.again(row("a").id);
    expect(rows()).toEqual(["a active", "b saved"]);
    await later(0);
    expect(rows()).toEqual(["a saved", "b saved"]);
    expect(pc.asked("piece").map((s) => s.offset)).toEqual([0, PIECE, 0, PIECE]);

    pc = new TestPc();
    queue = sendQueue(pc, { turn: async () => undefined });
    pc.twist = (seen) => (seen.what === "files.begin" ? { result: { error: "space" } } : undefined);
    queue.add([file("a"), file("b"), file("c")]);
    await later(0);
    pc.twist = () => undefined;
    queue.again();
    expect(rows()).toEqual(["a active", "b queued", "c queued"]);
    await later(0);
    expect(rows()).toEqual(["a saved", "b saved", "c saved"]);
  });

  it("does not get a file over 4 GB offered once more by \"alle noch mal\"", async () => {
    queue.add([{ ...testFile(0, { name: "film" }), size: 5e9 } as unknown as File]);
    await later(0);
    expect(rows()).toEqual(["film failed size"]);
    queue.again();
    expect(rows()).toEqual(["film failed size"]);
  });

  it("closes the sheet after it is over: the list goes; while something runs it stays", async () => {
    pc.hold = true;
    queue.add([file("a"), file("b")]);
    await later(0);
    pc.held.shift()!();
    await later(0);
    queue.tidy();
    expect(rows()).toEqual(["a saved", "b active"]);
    pc.held.shift()!();
    await later(0);
    queue.tidy();
    expect(rows()).toEqual([]);
  });

  it("picks new files after the last ones are over: a new list", async () => {
    queue.add([file("a")]);
    await later(0);
    queue.add([file("b")]);
    expect(rows()).toEqual(["b active"]);
  });
});

describe("what it says", () => {
  it("tells its listeners calmly: a large file moves the page a few times a second, not with every piece", async () => {
    const seen: number[] = [];
    queue.subscribe(() => seen.push(queue.get().rows[0].sent));
    // Each answer takes 10 ms, as on a quick Wi-Fi: 100 pieces in a second.
    const post = pc.post.bind(pc);
    pc.post = async (...args) => { await new Promise((resolve) => setTimeout(resolve, 10)); return post(...args); };
    queue.add([file("a", 100 * PIECE)]);
    await later(1_100);
    expect(rows()).toEqual(["a saved"]);
    expect(seen.length).toBeGreaterThan(4);
    expect(seen.length).toBeLessThan(16);
    expect([...seen].sort((a, b) => a - b)).toEqual(seen);
    expect(seen.at(-1)).toBe(100 * PIECE);
  });

  it("gives the same object as long as nothing has changed", async () => {
    queue.add([file("a")]);
    await later(0);
    expect(queue.get()).toBe(queue.get());
    const before = queue.get();
    await later(60_000);
    expect(queue.get()).toBe(before);
  });

  it("keeps quiet about a short break and names a longer one", async () => {
    pc.hold = true;
    queue.add([file("a", 2 * PIECE)]);
    await later(0);
    pc.goAway();
    await later(SHOW_PAUSE_MS - 1);
    expect(row("a").phase).toBe("sending");
    await later(1);
    expect(row("a").phase).toBe("link");
    pc.hold = false;
    pc.signIn();
    await later(0);
    expect(rows()).toEqual(["a saved"]);

    pc = new TestPc();
    queue = sendQueue(pc, { turn: async () => undefined });
    const phases: string[] = [];
    queue.subscribe(() => { if (queue.get().rows[0]) phases.push(queue.get().rows[0].phase); });
    pc.hold = true;
    queue.add([file("a", 2 * PIECE)]);
    await later(0);
    pc.goAway();
    await later(400);
    pc.hold = false;
    pc.signIn();
    await later(0);
    expect(phases).not.toContain("link");
  });

  it("says that it goes on at home", async () => {
    queue.add([file("a", 2 * PIECE)]);
    pc.move(true);
    await later(SHOW_PAUSE_MS);
    expect(row("a").phase).toBe("road");
  });
});

describe("a page that was loaded anew", () => {
  const A = "QEFCQ0RFRkdISUpLTE1OTw", B = "UFFSU1RVVldYWVpbXF1eXw", KEY = "emberdeck.remote.send";
  const kept = () => JSON.parse(store.get(KEY) ?? "null") as { uploads: string[]; total: number; saved: number; sums: string[] } | null;
  /** The page starts again with what the one before has kept (or with `text`); the chosen files are gone. */
  const reload = (text?: string, anew = true) => {
    if (text !== undefined) store.set(KEY, text);
    if (anew) { pc = new TestPc(); pc.goAway(); }
    queue = sendQueue(pc, { turn: async () => undefined });
    queue.recover();
  };
  it("knows of files that were waiting, at every moment: before the PC has answered, between two files, after one failed", async () => {
    pc.twist = (seen) => (seen.what === "files.begin" ? "lost" : undefined);
    queue.add([file("a"), file("b"), file("c")]);
    expect(kept()).toMatchObject({ uploads: [], total: 3, saved: 0 });
    pc.twist = () => undefined;
    pc.hold = true;
    await later(1_000);
    // Between two files no upload is open on the PC, and still there is something to say.
    let between: unknown = null;
    const off = queue.subscribe(() => { if (row("a").state === "saved" && row("b").state === "active" && !between) between = kept(); });
    pc.held.shift()!();
    await later(0);
    off();
    expect(between).toMatchObject({ uploads: [], total: 3, saved: 1 });
    reload();
    expect(queue.get()).toMatchObject({ rows: [], busy: false, reloaded: { total: 3, saved: 1 } });
  });
  it("counts what did not arrive, not what the person took out, and has nothing to say once all of it is there", async () => {
    pc.twist = (seen) => (seen.what === "files.begin" && seen.args!.name === "b" ? { result: { error: "busy" } } : undefined);
    queue.add([file("a"), file("b"), file("c"), file("d")]);
    queue.cancel(row("d").id);
    await later(60_000);
    expect(rows()).toEqual(["a saved", "b failed failed", "c saved", "d cancelled"]);
    expect(kept()).toMatchObject({ total: 3, saved: 2 });
    pc.twist = () => undefined;
    queue.again();
    await later(0);
    expect(rows()).toEqual(["a saved", "b saved", "c saved", "d cancelled"]);
    expect(store.size).toBe(0);
  });
  it("keeps no name and nothing else that says what was sent", async () => {
    pc.hold = true;
    queue.add([file("Geheimnis.pdf"), file("Zweites Geheimnis.pdf")]);
    await later(0);
    pc.held.shift()!();
    await later(0);
    expect(store.get(KEY)).not.toMatch(/Geheimnis|pdf|image/i);
    expect(Object.keys(kept()!).sort()).toEqual(["saved", "sums", "total", "uploads"]);
    expect(kept()!.sums).toHaveLength(1);
    expect(kept()!.sums[0]).toMatch(/^10\.[\w-]{12}$/);
  });
  it("says how many are there until the person has dealt with it, however often it is loaded anew", async () => {
    reload(JSON.stringify({ uploads: [A], total: 60, saved: 12, sums: [] }));
    pc.signIn();
    await later(0);
    expect(pc.asked("files.cancel")).toHaveLength(1);
    reload();
    expect(queue.get().reloaded).toEqual({ total: 60, saved: 12 });
    // Closing the sheet is not dealing with it.
    queue.tidy();
    expect(queue.get().reloaded).toEqual({ total: 60, saved: 12 });
    queue.clear();
    expect(queue.get().reloaded).toBeNull();
    expect(store.size).toBe(0);
  });
  it("leaves out what has arrived when all of it is picked again, by its content and not by its name", async () => {
    pc.hold = true;
    queue.add([file("a", 40), file("b", 41), file("c", 42)]);
    await later(0);
    pc.held.shift()!();
    await later(0);
    pc.held.shift()!();
    await later(0);
    pc.hold = false;
    reload(undefined, false);
    await later(0);
    // An iPhone gives a photo another name when it is picked again; and one of the same size is still another photo.
    const other = testFile(41, { name: "b", seed: 9 }) as unknown as File;
    queue.add([file("IMG_0001.jpg", 40), other, file("c", 42)]);
    await later(0);
    expect(rows()).toEqual(["IMG_0001.jpg saved", "b saved", "c saved"]);
    expect(queue.get().rows.map((r) => r.before)).toEqual([true, false, false]);
    expect(pc.saved.map((s) => [s.name, s.bytes.length])).toEqual([["a", 40], ["b", 41], ["b (2)", 41], ["c", 42]]);
    expect(store.size).toBe(0);
    // Dealt with: from now on the same photo is sent again, as always.
    queue.add([file("a", 40)]);
    await later(0);
    expect(pc.saved.at(-1)!.name).toBe("a (2)");
  });
  it("tells the PC that nothing more comes as soon as it is there; picking files is dealing with it", async () => {
    reload(JSON.stringify({ uploads: [A, B, "no id", 5], total: 2, saved: 0, sums: [] }));
    expect(queue.get().reloaded).toEqual({ total: 2, saved: 0 });
    await later(5_000);
    expect(pc.seen).toEqual([]);
    pc.signIn();
    await later(0);
    expect(pc.asked("files.cancel").map((s) => s.args!.upload)).toEqual([A, B]);
    queue.add([file("a")]);
    expect(queue.get().reloaded).toBeNull();
  });
  it.each(["[]", "null", "{", "5", JSON.stringify({ uploads: "x", total: -1, saved: "3", sums: 7 }), JSON.stringify({ uploads: [], total: 3, saved: 3, sums: [] })])("says nothing without a reason (%s)", (text) => {
    reload(text);
    expect(queue.get().reloaded).toBeNull();
    expect(queue.get().rows).toEqual([]);
  });
  it("asks once more when the PC had no room for it just now", async () => {
    reload(JSON.stringify({ uploads: [A, B], total: 2, saved: 0, sums: [] }));
    pc.twist = (_, count) => (count === 1 ? "dropped" : undefined);
    pc.signIn();
    await later(1_100);
    expect(pc.asked("files.cancel").map((s) => s.args!.upload)).toEqual([A, A, B]);
    expect(kept()!.uploads).toEqual([]);
  });
  it("keeps what the PC did not hear for the next time the link stands", async () => {
    reload(JSON.stringify({ uploads: [A, B], total: 2, saved: 0, sums: [] }));
    pc.twist = (_, count) => { if (count !== 2) return undefined; pc.goAway(); return "lost"; };
    pc.signIn();
    await later(0);
    expect(kept()!.uploads).toEqual([B]);
    pc.twist = () => undefined;
    pc.signIn();
    await later(0);
    expect(kept()!.uploads).toEqual([]);
  });
});

describe("what did not arrive", () => {
  const failing = async () => {
    pc.twist = (seen) => (seen.what === "files.begin" && seen.args!.name !== "a" ? { result: { error: "folder" } } : undefined);
    queue.add([file("a"), file("b", 20), file("c", 30)]);
    await later(0);
    expect(rows()).toEqual(["a saved", "b failed folder", "c failed folder"]);
    pc.twist = () => undefined;
  };
  it("stays when the sheet is closed, until the person is done with it", async () => {
    await failing();
    queue.tidy();
    expect(rows()).toEqual(["a saved", "b failed folder", "c failed folder"]);
    queue.clear();
    expect(rows()).toEqual([]);
    expect(store.size).toBe(0);
  });
  it("stays beside newly picked files, unless it is the same one: that takes its place", async () => {
    await failing();
    queue.add([file("d"), file("c", 30)]);
    expect(rows()).toEqual(["b failed folder", "d active", "c queued"]);
    await later(0);
    expect(rows()).toEqual(["b failed folder", "d saved", "c saved"]);
    expect(pc.saved.map((s) => s.name)).toEqual(["a", "d", "c"]);
  });
});

describe("while the PC gives a file its name", () => {
  // The PC may have it already, so "Abgebrochen" could be untrue.
  const saving = async () => {
    let answer = () => undefined as void;
    const ask = pc.ask.bind(pc);
    pc.ask = async (method, args) => { const said = await ask(method, args); if (method === "files.end") await new Promise<void>((resolve) => { answer = resolve; }); return said; };
    queue.add([file("a"), file("b")]);
    await later(0);
    expect(pc.saved.map((s) => s.name)).toEqual(["a"]);
    return () => { answer(); };
  };
  it("it cannot be cancelled, and the row says at once why", async () => {
    const answer = await saving();
    expect(row("a").ending).toBe(false);
    queue.cancel(row("a").id);
    expect(row("a")).toMatchObject({ state: "active", phase: "saving", ending: true });
    answer();
    await later(0);
    expect(row("a").state).toBe("saved");
    expect(pc.asked("files.cancel")).toEqual([]);
  });
  it("cancelling all of them takes out the others", async () => {
    const answer = await saving();
    queue.cancelAll();
    expect(rows()).toEqual(["a active", "b cancelled"]);
    expect(queue.get()).toMatchObject({ busy: true, stoppable: false });
    answer();
    await later(0);
    expect(rows()).toEqual(["a saved", "b cancelled"]);
  });
  it("after the PC has said no it can be cancelled again on its next way", async () => {
    pc.twist = (seen) => (seen.what === "files.end" ? { result: { error: "something new" } } : undefined);
    queue.add([file("a", 2 * PIECE)]);
    await later(0);
    expect(rows()).toEqual(["a failed failed"]);
    // The next way does not come as far as the end.
    pc.twist = (seen) => (seen.what === "files.status" ? "lost" : undefined);
    queue.again();
    await later(2_000);
    expect(row("a")).toMatchObject({ state: "active", ending: false });
    queue.cancel(row("a").id);
    expect(rows()).toEqual(["a cancelled"]);
  });
  it("nor while the answer is missing: that is found out when the PC is back", async () => {
    pc.twist = (seen, count) => { if (seen.what !== "files.end" || count > 1) return undefined; pc.goAway(); return "lostAfter"; };
    queue.add([file("a")]);
    await later(5_000);
    expect(row("a")).toMatchObject({ phase: "link", ending: true });
    queue.cancel(row("a").id);
    expect(row("a").state).toBe("active");
    pc.signIn();
    await later(0);
    expect(rows()).toEqual(["a saved"]);
    expect(pc.saved).toHaveLength(1);
  });
});

describe("a device that is forgotten", () => {
  it("by the person: nothing of it stays, and nothing is sent to the next PC", async () => {
    pc.hold = true;
    queue.add([file("a"), file("b")]);
    await later(0);
    pc.forget(true);
    expect(queue.get()).toMatchObject({ rows: [], busy: false, reloaded: null });
    expect(store.size).toBe(0);
    pc.signIn();
    pc.hold = false;
    await later(120_000);
    expect(pc.asked("files.begin")).toHaveLength(1);
  });
  it("by the PC: the files go, and how many were still missing is said after the next pairing", async () => {
    pc.hold = true;
    queue.add([file("a"), file("b")]);
    await later(0);
    pc.held.shift()!();
    await later(0);
    pc.forget(false);
    expect(queue.get()).toMatchObject({ rows: [], busy: false, reloaded: { total: 2, saved: 1 } });
    // Checksums say something about files on that PC only.
    expect(JSON.parse(store.get("emberdeck.remote.send")!)).toEqual({ uploads: [], total: 2, saved: 1, sums: [] });
  });
});