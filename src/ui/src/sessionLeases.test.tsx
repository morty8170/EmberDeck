// Component test (happy-dom, no host): the readers a page keeps running on the PC (demand topics, the ping, the
// spectrum) on a phone's new session (after a drop, a switch between socket and HTTP). The new session knows none of
// them, so the ones in use are renewed at once instead of after up to 10 s (finding E-4). The panel's link never
// changes session: nothing is registered there.
import { afterEach, describe, expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => ({ ready: new Set<() => void>(), calls: [] as [string, unknown][] }));
vi.mock("./bridge", async (original) => ({
  ...(await original<object>()),
  nativeAvailable: () => true,
  call: async (method: string, args?: unknown) => { bridge.calls.push([method, args]); return true; },
  onLinkReady: (listener: () => void) => { bridge.ready.add(listener); return () => { bridge.ready.delete(listener); }; },
  subscribe: () => () => undefined,
}));

import { useDemand } from "./featureHooks";
import { Bars } from "./NowPlaying";
import { usePingDemand } from "./pingDemand";
import { cleanup, render } from "./test/dom";
import { setTransport, webviewTransport } from "./transport";

function Probe() { useDemand("sensors"); usePingDemand(); return <Bars live count={4} />; }

afterEach(() => { cleanup(); setTransport(webviewTransport(), "panel"); });

describe("readers on a phone's new session", () => {
  it("are renewed at once on a device, and nothing is registered on the panel", async () => {
    setTransport(webviewTransport(), "panel");
    await render(<Probe />);
    expect(bridge.ready.size).toBe(0);
    cleanup();
    setTransport(webviewTransport(), "remote");
    await render(<Probe />);
    expect(bridge.ready.size).toBe(3);
    bridge.calls = [];
    for (const listener of [...bridge.ready]) listener();
    expect(bridge.calls).toEqual(expect.arrayContaining([
      ["demand.set", { topic: "sensors", enabled: true }],
      ["network.ping", { enabled: true }],
      ["audio.spectrum", { enabled: true }],
    ]));
    // Nothing in use any more: a new session renews nothing.
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 1600));
    bridge.calls = [];
    for (const listener of [...bridge.ready]) listener();
    expect(bridge.calls.filter(([, args]) => (args as { enabled?: boolean })?.enabled === true)).toEqual([]);
  });
});
