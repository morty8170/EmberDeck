// The showcase shim runs in two places: in the page of a real host (pictures, checks of the layout) and, as the data of a demo
// PC, in Node beside a browser (e2e/webkit-phone.spec.ts, e2e/send-look.spec.ts). Node has no elements: what the shim does to
// the pictures of a page must not stop it there. Those specs need a browser and a build, so this says it in every test run.
import { afterEach, expect, it, vi } from "vitest";
import { installShim } from "../showcase/shim";
import { demoBundle } from "../showcase/demo-data";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("answers as a demo PC where there is no page", async () => {
  vi.useFakeTimers();
  expect(typeof Element).toBe("undefined");
  const heard: any[] = [], fromHost: ((event: { data: unknown }) => void)[] = [];
  const host = { addEventListener: (_: string, fn: (event: { data: unknown }) => void) => { fromHost.push(fn); }, removeEventListener: () => undefined,
    postMessage: (m: { id: string }) => { for (const fn of fromHost) fn({ data: { id: m.id, result: { profile: null, snapshot: {}, version: "0.0.0", app: { version: "0.0.0" } } } }); } };
  const win: Record<string, any> = { chrome: { webview: host } };
  vi.stubGlobal("window", win);
  installShim(demoBundle());
  const bridge = win.chrome.webview;
  expect(bridge).not.toBe(host);
  bridge.addEventListener("message", (event: { data: unknown }) => { heard.push(event.data); });
  bridge.postMessage({ id: "a", method: "init" });
  bridge.postMessage({ id: "b", method: "weather.read" });
  await vi.advanceTimersByTimeAsync(50);
  expect(heard.find((m) => m.id === "a").result.snapshot.capture.count).toBeGreaterThan(0);
  expect(heard.find((m) => m.id === "b").result.attribution).toBe("Demo data");
});
