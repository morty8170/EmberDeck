// Who sits in the channels one is not in (sitting.ts): however many channels there are and however many places show some, Discord is never
// asked for more than twelve of them in ten seconds; the ones one sees and those with people come first, every other one has its turn, and
// what nobody has answered yet is never called empty. Invented channels and people.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { cleanup, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { DiscordRoom, DiscordState } from "../types";
import { forgetSittingForTests, keptForTests, turnOf, useSitting, type Rooms } from "./sitting";

const channels = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `c${from + i}`);

describe("whose turn it is", () => {
  /** Ten seconds a turn: how long every channel waited at most, in turns, after the first `skip`. */
  const waits = (ids: string[], first: string[], turns: number) => {
    const asked = new Map<string, number>(), longest = new Map<string, number>(), last = new Map<string, number>();
    for (let turn = 0; turn < turns; turn++) {
      const chosen = turnOf(ids, 12, { now: turn * 10_000, asked, first: new Set(first) });
      expect(chosen.length).toBeLessThanOrEqual(12);
      expect(new Set(chosen).size).toBe(chosen.length);
      for (const id of chosen) { longest.set(id, Math.max(longest.get(id) ?? 0, turn - (last.get(id) ?? -1))); last.set(id, turn); asked.set(id, turn * 10_000); }
    }
    return (id: string) => longest.get(id) ?? Infinity;
  };

  it("is everybody's every time up to twelve", () => {
    const wait = waits(channels(12), [], 20);
    expect(channels(12).map(wait)).toEqual(channels(12).map(() => 1));
  });

  it("comes sooner for those one sees or with people in them, and for every other one within a minute or so", () => {
    for (const [count, most] of [[13, 3], [20, 4], [30, 6], [50, 8]]) {
      const ids = channels(count), first = ids.slice(0, 10), wait = waits(ids, first, 60);
      expect([count, Math.max(...first.map(wait)) <= 3, Math.max(...ids.map(wait)) <= most]).toEqual([count, true, true]);
    }
  });

  it("is first for the ones one sees, before anybody was asked", () => {
    expect(turnOf(channels(30), 12, { now: 0, asked: new Map(), first: new Set(channels(5, 20)) }).slice(0, 5)).toEqual(channels(5, 20));
  });
});

describe("the one who asks", () => {
  const room = (...names: string[]): DiscordRoom => ({ count: names.length, people: names.map((name) => ({ id: name, name, mute: false, deaf: false })) });
  let sits: Record<string, DiscordRoom | null> = {}, silent = false, told: Rooms = {};
  const asked: { at: number; ids: string[]; pictures: boolean }[] = [];
  const Place = ({ ids, call }: { ids: string[]; call?: DiscordState["voice"] }) => { told = useSitting(ids, call); return null; };
  const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  /** The most channels named in any ten seconds. */
  const dearest = () => Math.max(...asked.map(({ at }) => asked.filter((one) => one.at >= at && one.at < at + 10_000).reduce((sum, { ids }) => sum + ids.length, 0)));
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000 });
    forgetSittingForTests(); fakeDeck.reset({}); asked.length = 0; sits = {}; silent = false; told = {};
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
      if (method !== "discord.members") return undefined;
      const { ids, pictures } = args as { ids: string[]; pictures: boolean };
      asked.push({ at: Date.now(), ids, pictures });
      return silent ? undefined : { channels: Object.fromEntries(ids.map((id) => [id, id in sits ? sits[id] : room()])) };
    });
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("names all channels of a large server in turns, never more than twelve in ten seconds", async () => {
    await render(<Place ids={channels(30)} />);
    await pass(0);
    expect(asked.map(({ ids }) => ids)).toEqual([channels(12)]);
    await pass(60_000);
    expect(new Set(asked.flatMap(({ ids }) => ids)).size).toBe(30);
    expect(dearest()).toBeLessThanOrEqual(12);
  });

  it("says „not known“ for a channel whose turn has not come, never that it is empty, and keeps what it knows", async () => {
    sits = { c0: room("Kim"), c20: room("Noa", "Toni") };
    await render(<Place ids={channels(30)} />);
    await pass(0);
    expect([told.c0?.count, told.c1?.count, told.c20]).toEqual([1, 0, null]);
    await pass(60_000);
    expect([told.c0?.count, told.c1?.count, told.c20?.count]).toEqual([1, 0, 2]);
    // The PC does not answer for a while: nobody disappears.
    silent = true;
    await pass(60_000);
    expect([told.c0?.count, told.c20?.count]).toEqual([1, 2]);
  });

  it("is one for all places that show channels: two of them cost no more than one", async () => {
    await render(<><Place ids={channels(12)} /><Place ids={channels(12, 6)} /></>);
    await pass(45_000);
    expect(new Set(asked.flatMap(({ ids }) => ids)).size).toBe(18);
    expect(dearest()).toBeLessThanOrEqual(12);
  });

  it("looks at once when somebody comes into the own call, as far as the twelve allow it, and shows nobody in two channels meanwhile", async () => {
    const call = (...ids: string[]) => ({ id: "own", name: "Lobby", voice_states: ids.map((id) => ({ user: { id, username: id } })) }) as unknown as DiscordState["voice"];
    sits = { c0: room("Kim", "Noa") };
    await render(<Place ids={channels(4)} call={call("me")} />);
    await pass(0);
    expect(told.c0?.people.map(({ name }) => name)).toEqual(["Kim", "Noa"]);
    await pass(2_000);
    const before = asked.length;
    await render(<Place ids={channels(4)} call={call("me", "Kim")} />);
    await pass(0);
    // (Discord has not noticed yet that Kim left the other channel.)
    expect([asked.length, told.c0?.count, told.c0?.people.map(({ name }) => name)]).toEqual([before + 1, 1, ["Noa"]]);
    await pass(30_000);
    expect(dearest()).toBeLessThanOrEqual(12);
  });

  it("wants the large pictures only for channels not seen yet and for people who have none", async () => {
    const withPicture: DiscordRoom = { count: 1, people: [{ id: "Kim", name: "Kim", mute: false, deaf: false, avatarData: "data:image/png;base64,AA" }] };
    sits = { c0: withPicture };
    await render(<Place ids={["c0"]} />);
    await pass(0);
    sits = { c0: room("Kim") };
    await pass(10_000);
    expect(asked.map(({ pictures }) => pictures)).toEqual([true, false]);
    // (Her picture is still known.)
    expect(told.c0?.people[0].avatarData).toBe("data:image/png;base64,AA");
    sits = { c0: room("Kim", "Noa") };
    await pass(10_000);
    expect(asked.at(-1)?.pictures).toBe(true);
    // Somebody without a picture is not asked for again and again.
    await pass(100_000);
    expect(asked.filter(({ pictures }) => pictures).length).toBeLessThanOrEqual(5);
  });

  it("stops when nothing shows channels any more", async () => {
    await render(<Place ids={channels(30)} />);
    await pass(0);
    cleanup();
    await pass(60_000);
    expect(asked).toHaveLength(1);
  });

  it("forgets who sat where a minute after the last place that showed it, not before", async () => {
    sits = { c0: room("Kim", "Noa") };
    await render(<Place ids={["c0"]} />);
    await pass(0);
    cleanup();
    await pass(50_000);
    // Back within the minute: nobody is missing for a moment.
    await render(<Place ids={["c0"]} />);
    expect(told.c0?.count).toBe(2);
    cleanup();
    await pass(60_000);
    expect(keptForTests()).toEqual([0, 0]);
    sits = {}; silent = true;
    await render(<Place ids={["c0"]} />);
    // Nobody of before is shown as if still there: until the PC answers it is simply not known.
    expect(told).toEqual({ c0: null });
    silent = false;
    await pass(10_000);
    expect(told.c0?.count).toBe(0);
  });

  it("forgets the handles of an earlier session on a phone while the page stays open", async () => {
    sits = { old: room("Kim"), new: room("Kim2") };
    await render(<Place ids={["old"]} />);
    await pass(0);
    await render(<Place ids={["new"]} />);
    await pass(30_000);
    expect(keptForTests()).toEqual([2, 2]);
    await pass(60_000);
    expect([keptForTests(), told.new?.count]).toEqual([[1, 1], 1]);
  });
});
