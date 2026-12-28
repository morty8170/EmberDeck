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
  const A = "QEFCQ0RFRkdISUpLTE1OTw", B = "UFFSU1RVVldYWVpbXF1eXw";
  const reload = (ids: unknown) => {
    store.set("emberdeck.remote.send", JSON.stringify(ids));
    pc = new TestPc();
    pc.goAway();
    queue = sendQueue(pc, { turn: async () => undefined });
  };
  it("tells the PC that nothing more comes as soon as it is there, and says once that the files have to be picked again", async () => {
    reload([A, B, "no id", 5]);
    queue.recover();
    expect(queue.get().reloaded).toBe(true);
    await later(5_000);
    expect(pc.seen).toEqual([]);
    pc.signIn();
    await later(0);
    expect(pc.asked("files.cancel").map((s) => s.args!.upload)).toEqual([A, B]);
    expect(store.size).toBe(0);
    queue.add([file("a")]);
    expect(queue.get().reloaded).toBe(false);
  });
  it("says nothing when no upload was open", () => {
    reload([]);
    queue.recover();
    expect(queue.get().reloaded).toBe(false);
  });
  it("keeps what the PC did not hear for the next time the link stands", async () => {
    reload([A, B]);
    pc.twist = (_, count) => { if (count !== 2) return undefined; pc.goAway(); return "lost"; };
    queue.recover();
    pc.signIn();
    await later(0);
    expect(store.get("emberdeck.remote.send")).toBe(JSON.stringify([B]));
    pc.twist = () => undefined;
    pc.signIn();
    await later(0);
    expect(store.size).toBe(0);
  });
});
