// The showcase shim runs in two places: in the page of a real host (pictures, checks of the layout) and, as the data of a demo
// PC, in Node beside a browser (e2e/webkit-phone.spec.ts, e2e/send-look.spec.ts). Node has no elements: what the shim does to
// the pictures of a page must not stop it there. Those specs need a browser and a build, so this says it in every test run.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { installShim } from "../showcase/shim";
import { demoBundle } from "../showcase/demo-data";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** The shim over a bridge that answers "init" as a host with nothing in it. */
function demoPc() {
  vi.useFakeTimers();
  const heard: any[] = [], fromHost: ((event: { data: unknown }) => void)[] = [];
  const host = { addEventListener: (_: string, fn: (event: { data: unknown }) => void) => { fromHost.push(fn); }, removeEventListener: () => undefined,
    postMessage: (m: { id: string }) => { for (const fn of fromHost) fn({ data: { id: m.id, result: { profile: null, snapshot: {}, version: "0.0.0", app: { version: "0.0.0" } } } }); } };
  const win: Record<string, any> = { chrome: { webview: host } };
  vi.stubGlobal("window", win);
  installShim(demoBundle());
  const bridge = win.chrome.webview;
  expect(bridge).not.toBe(host);
  bridge.addEventListener("message", (event: { data: unknown }) => { heard.push(event.data); });
  let last = 0;
  return async (method: string, args?: unknown, wait = 50) => {
    const id = `t${++last}`;
    bridge.postMessage({ id, method, args });
    await vi.advanceTimersByTimeAsync(wait);
    return heard.find((m) => m.id === id).result;
  };
}

it("answers as a demo PC where there is no page", async () => {
  expect(typeof Element).toBe("undefined");
  const ask = demoPc();
  expect((await ask("init")).snapshot.capture.count).toBeGreaterThan(0);
  expect((await ask("weather.read")).attribution).toBe("Demo data");
});

it("has an answer of its own for every capture command, so no picture shows an error or nothing by accident", () => {
  const names = [...readFileSync(join(__dirname, "commands.ts"), "utf8").matchAll(/^ {2}"(capture\.\w+)": \{ args:/gm)].map((m) => m[1]);
  const shim = readFileSync(join(__dirname, "../showcase/shim.ts"), "utf8");
  expect(names.length).toBeGreaterThan(10);
  expect(names.filter((name) => !shim.includes(`case "${name}":`))).toEqual([]);
});

it("draws the demo hour of the frame rate as the PC tells it: gaps without a game, and a drop only the lowest value shows", async () => {
  const { times, series } = await demoPc()("hardware.history", { group: "fps" });
  const average: (number | null)[] = series["fps.avg"].values, low: (number | null)[] = series["fps.low"].values;
  expect([average.length, low.length]).toEqual([times.length, times.length]);
  expect(average.filter((v) => v === null).length).toBeGreaterThan(30);
  expect(average).not.toContain(0);
  expect(average.map((v) => v === null)).toEqual(low.map((v) => v === null));
  expect(low.every((v, i) => v === null || v <= average[i]!)).toBe(true);
  expect(series["fps.low"].min).toBeLessThan(60);
  expect(series["fps.avg"].min).toBeGreaterThan(120);
});

it("tells when the demo agents worked, fitting to the tasks of the demo lists", async () => {
  const ask = demoPc();
  const { snapshot } = await ask("init"), { since, spans } = await ask("agents.activity");
  expect(typeof snapshot.agentActivity).toBe("number");
  expect(Date.now() - Date.parse(since)).toBeLessThan(2 * 3_600_000 + 1000);
  expect(spans.map((s: { from: string }) => s.from)).toEqual(spans.map((s: { from: string }) => s.from).sort());
  for (const span of spans) expect(span.to === null || Date.parse(span.to) > Date.parse(span.from)).toBe(true);
  // What still runs is the running task, and nothing else.
  expect(spans.filter((s: { to: string | null }) => s.to === null).map((s: { session: string }) => s.session)).toEqual(snapshot.codex.sessions.filter((s: { status: string }) => s.status === "running").map((s: { id: string }) => s.id));
  expect(new Set(spans.map((s: { end?: string }) => s.end))).toEqual(new Set(["done", "failed", "stopped", undefined]));
});

it("tells who sits in the demo's voice channels, the call's people as in the state, and nothing about an unknown one", async () => {
  const ask = demoPc();
  const { voice } = (await ask("init")).snapshot.discord;
  const { channels } = await ask("discord.members", { ids: [voice.id, "2002", "2003", "9999"] });
  expect(channels[voice.id].people.map((p: { name: string }) => p.name)).toEqual(voice.voice_states.map((m: { nick: string }) => m.nick));
  expect(channels["2002"].count).toBe(channels["2002"].people.length);
  expect(channels["2003"]).toEqual({ count: 0, people: [] });
  expect(channels["9999"]).toBeNull();
});

it("tells what the open demo players play, the shown one first", async () => {
  const ask = demoPc();
  const { media } = (await ask("init")).snapshot, { players } = await ask("media.players");
  expect(players[0]).toMatchObject({ source: media.source, title: media.title, cover: media.cover });
  expect(players.length).toBeGreaterThan(1);
  expect(new Set(players.map((p: { source: string }) => p.source)).size).toBe(players.length);
});

it("saves a clip as the PC does: it is the last capture and in the list, with a clip's length and size; a phone hears the switch", async () => {
  const ask = demoPc();
  expect(await ask("capture.clip", { seconds: 30 }, 600)).toBe(true);
  const { items } = await ask("capture.list"), { capture } = (await ask("init")).snapshot;
  expect(items[0]).toMatchObject({ kind: "clip", seconds: 30 });
  expect(items[0].bytes).toBeGreaterThan(20_000_000);
  expect(capture).toMatchObject({ busy: null, count: items.length, last: { id: items[0].id, kind: "clip" }, result: { key: "clip:30", id: items[0].id, seconds: 30 } });
  await ask("capture.shot", { key: "screen:main" }, 600);
  const [shot] = (await ask("capture.list")).items;
  expect(shot.kind).toBe("shot");
  expect(shot).not.toHaveProperty("seconds");
  expect((await ask("capture.read", { keys: ["screen:main", "clip:30"] })).replay.state).toBe("running");
  await ask("capture.replay", { mode: "off" });
  expect((await ask("capture.read", { keys: ["screen:main", "clip:30"] })).replay.state).toBe("off");
});
