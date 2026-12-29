// A file the host has read ("profile.import", "json.import", "theme.import"): when the interface is done with it, taken over or not,
// what the profile holds of it is saved first and only then does the host hear that it can forget the rest (threat model T2). The real
// DeckProvider against a fake bridge; invented profiles.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "./types";

const host = vi.hoisted(() => ({ calls: [] as { method: string; args: unknown }[], fails: 0, profile: null as unknown, error: null as string | null }));
vi.mock("./bridge", async (original) => ({
  ...(await original<object>()),
  nativeAvailable: () => true,
  subscribe: () => () => undefined,
  call: async (method: string, args?: unknown) => {
    if (method === "init") return { profile: host.profile, profileError: host.error, snapshot: {}, requests: [], notifications: [], version: "0.36.0" };
    host.calls.push({ method, args });
    if (method === "profile.save" && host.fails-- > 0) throw new Error("Auf dem Datenträger ist nicht genügend Speicherplatz.");
    return true;
  },
}));

import { DeckProvider, useDeckActions } from "./DeckContext";
import { defaultProfile } from "./profile";
import { cleanup, render } from "./test/dom";

let actions: ReturnType<typeof useDeckActions>;
function Probe() { actions = useDeckActions(); return null; }
const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); }); };
const start = async () => { await render(<DeckProvider><Probe /></DeckProvider>); await settle(); host.calls.length = 0; };
const taken = () => { const profile = defaultProfile(); profile.shortcuts = [{ id: "f", label: "Fremd", type: "url", target: "https://example.com/" }]; return profile; };
/** What the host heard, in order: a save by the labels it holds, a file by its number. */
const heard = () => host.calls.flatMap<string | number>(({ method, args }) => method === "profile.save" ? [(args as Profile).shortcuts.some((s) => s.label === "Fremd") ? "saved with it" : "saved without it"]
  : method === "import.dismiss" ? [(args as { file: number }).file] : []);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  Object.assign(host, { fails: 0, profile: defaultProfile(), error: null });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("done with a file", () => {
  it("that was taken over: saved at once, then forgotten", async () => {
    await start();
    await act(async () => { actions.replace(taken()); actions.fileDone(3); });
    await settle();
    expect(heard()).toEqual(["saved with it", 3]);
  });
  it("also when the change came a moment before, or the dialog closes later", async () => {
    await start();
    await act(async () => { actions.update((p) => { p.shortcuts = taken().shortcuts; }); });
    expect(heard()).toEqual([]);
    await act(async () => { actions.fileDone(3); });
    await settle();
    expect(heard()).toEqual(["saved with it", 3]);
  });
  it("that was not taken over: forgotten as well, each by its own number", async () => {
    await start();
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    host.calls.length = 0;
    await act(async () => { actions.fileDone(4); });
    await act(async () => { actions.fileDone(9); });
    await settle();
    expect(heard()).toEqual([4, 9]);
  });
  it("while saving fails: not before a save has worked", async () => {
    await start();
    host.fails = 2;
    await act(async () => { actions.replace(taken()); actions.fileDone(3); });
    await settle();
    expect(heard()).not.toContain(3);
    for (let i = 0; i < 32; i++) await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    await settle();
    expect(heard().at(-1)).toBe(3);
    expect(heard().filter((one) => one === 3)).toHaveLength(1);
  });
  it("while the saved profile cannot be read: nothing is saved over it", async () => {
    Object.assign(host, { profile: null, error: "Profil ist beschädigt." });
    await start();
    await act(async () => { actions.fileDone(3); });
    await settle();
    expect(heard()).toEqual([3]);
  });
});
