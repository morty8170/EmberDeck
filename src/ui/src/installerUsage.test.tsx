// Component test (happy-dom, the bridge replaced): the usage chosen in the installer (init.app.installerUsage). A first
// run takes it as the setup's preselection; a new installation over a kept data folder opens no setup, so the PC gets
// it right away (remote.usage, remote access on for phones and tablets). The profile is invented.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "./types";

const host = vi.hoisted(() => ({ profile: null as unknown, installerUsage: null as string | null, calls: [] as [string, unknown][] }));
vi.mock("./bridge", async (original) => ({
  ...(await original<typeof import("./bridge")>()),
  nativeAvailable: () => true,
  subscribe: () => () => undefined,
  call: vi.fn(async (method: string, args?: unknown) => {
    host.calls.push([method, args]);
    if (method === "init") {
      const { emptySnapshot } = await import("./snapshotStore");
      return { profile: host.profile, snapshot: emptySnapshot, requests: [], notifications: [], version: "0.28.0", app: { version: "0.28.0", installerUsage: host.installerUsage } };
    }
    return true;
  }),
}));

import { DeckProvider, useProfile } from "./DeckContext";
import { defaultProfile } from "./profile";

let seen: Profile | null = null;
function Probe() { seen = useProfile(); return null; }
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  host.calls = [];
  seen = null;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

const start = async () => {
  await act(async () => { root.render(<DeckProvider><Probe /></DeckProvider>); });
  for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); });
};
const remoteCalls = () => host.calls.filter(([method]) => method.startsWith("remote."));

describe("usage chosen in the installer", () => {
  it("preselects the usage step of a first run and tells the PC nothing yet", async () => {
    host.profile = null;
    host.installerUsage = "devices";
    await start();
    expect(seen?.settings.onboarding).toMatchObject({ step: "welcome", usage: "devices" });
    expect(remoteCalls()).toEqual([]);
  });

  it("takes effect directly over a kept profile that opens no setup", async () => {
    const kept = defaultProfile();
    kept.settings.onboarding = { setup: "done" };
    host.profile = kept;
    host.installerUsage = "both";
    await start();
    // Never into the profile (it lives on the PC, remote.json).
    expect(seen?.settings.onboarding?.setup).toBe("done");
    expect(seen?.settings.onboarding?.usage).toBeUndefined();
    expect(remoteCalls()).toEqual([["remote.usage", { usage: "both" }], ["remote.configure", { enabled: true }]]);
  });

  it("does nothing without a choice or with an unknown word", async () => {
    const kept = defaultProfile();
    kept.settings.onboarding = { setup: "done" };
    host.profile = kept;
    host.installerUsage = "everywhere";
    await start();
    expect(remoteCalls()).toEqual([]);
  });
});
