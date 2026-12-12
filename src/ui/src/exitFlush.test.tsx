// Closing right after a change: the host asks with "flush", the interface saves at once (without its autosave delay,
// also what a widget still holds back in its own short delay) and answers "profile.flushed". Fake timers that are
// never advanced show that nothing waits for a timer. The bridge is a fake; the profile is the default one.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "./types";

const host = vi.hoisted(() => ({
  listeners: new Map<string, (value: unknown) => void>(),
  calls: [] as { method: string; args: unknown }[],
  initProfile: null as unknown,
  profileError: null as string | null,
}));
vi.mock("./bridge", () => ({
  nativeAvailable: () => true,
  call: async (method: string, args?: unknown) => {
    host.calls.push({ method, args });
    if (method === "init") return { profile: host.initProfile, profileError: host.profileError, snapshot: {}, requests: [], notifications: [], version: "0.25.2" };
    return true;
  },
  subscribe: (name: string, listener: (value: unknown) => void) => { host.listeners.set(name, listener); return () => { host.listeners.delete(name); }; },
}));

import { DeckProvider, useDeckActions } from "./DeckContext";
import { useDebounced } from "./featureHooks";
import { defaultProfile } from "./profile";

let actions: ReturnType<typeof useDeckActions>;
let typeName: (value: string) => void = () => undefined;
function Probe() {
  actions = useDeckActions();
  // Like the note widgets: the text is written to the profile 700 ms after the last key.
  const { schedule } = useDebounced((name: string) => actions.update((p) => { p.layouts.standard[0].name = name; }), 700);
  typeName = schedule;
  return null;
}

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  host.listeners.clear();
  host.calls.length = 0;
  const profile = defaultProfile();
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true } };
  host.initProfile = profile;
  host.profileError = null;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});
async function start() {
  await act(async () => { root.render(<DeckProvider><Probe /></DeckProvider>); });
  for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); });
}
async function hostAsksToFlush() {
  await act(async () => { host.listeners.get("flush")?.(null); });
  for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); });
}
const saves = () => host.calls.filter((c) => c.method === "profile.save").map((c) => c.args as Profile);
const answered = () => host.calls.filter((c) => c.method === "profile.flushed").length;

describe("saving before EmberDeck closes", () => {
  it("saves a change of the last moment at once, then answers", async () => {
    await start();
    await act(async () => { actions.update((p) => { p.settings.dnd = true; }); });
    expect(saves()).toEqual([]); // the autosave waits 450 ms
    await hostAsksToFlush();
    expect(saves().at(-1)?.settings.dnd).toBe(true);
    expect(answered()).toBe(1);
    // The answer comes after the save, so the host closes only once the profile is written.
    const order = host.calls.map((c) => c.method);
    expect(order.indexOf("profile.flushed")).toBeGreaterThan(order.lastIndexOf("profile.save"));
  });

  it("writes what a widget still holds back in its own delay first", async () => {
    await start();
    await act(async () => { typeName("Einkaufsliste"); });
    await hostAsksToFlush();
    expect(saves().at(-1)?.layouts.standard[0].name).toBe("Einkaufsliste");
    expect(answered()).toBe(1);
  });

  it("saves nothing while the saved profile could not be read, but still answers", async () => {
    host.initProfile = null;
    host.profileError = "Profil ist beschädigt.";
    await start();
    await hostAsksToFlush();
    expect(saves()).toEqual([]);
    expect(answered()).toBe(1);
  });
});
