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
