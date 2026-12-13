// Component tests (happy-dom, no host): the setup run again from the help (shell/useTour.ts, useSetupRerun). "Abbrechen"
// gives the PC back its usage, remote access and hidden start exactly as they were before the run – judged by the PC's
// answers, and also after a restart in the middle (the state from before is kept in the setup's own memory in the
// profile, removed at the end). The host is a stand-in; its states are invented.
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { useProfile } from "../DeckContext";
import { defaultProfile } from "../profile";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, render } from "../test/dom";
import type { Usage } from "../types";
import { useSetupRerun } from "./useTour";

let rerun: ReturnType<typeof useSetupRerun>;
function Probe() { rerun = useSetupRerun(useProfile(), () => undefined); return null; }

/** The PC: a usage for phones and tablets switches remote access on by itself, as the host's usage command may. */
let pc: { usage: Usage; enabled: boolean; startHidden: boolean };
function host() {
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    const a = (args ?? {}) as Record<string, unknown>;
    if (method === "profiles.create") return { id: "slot" };
    if (method === "remote.status") return { ...pc };
    if (method === "remote.usage") { pc.usage = a.usage as Usage; if (pc.usage !== "panel") pc.enabled = true; return { ...pc }; }
    if (method === "remote.configure") { if (typeof a.enabled === "boolean") pc.enabled = a.enabled; if (typeof a.startHidden === "boolean") pc.startHidden = a.startHidden; return { ...pc }; }
    return undefined;
  });
}
const onboarding = () => fakeDeck.profile.settings.onboarding;

afterEach(() => cleanup());

describe("setup run again from the help", () => {
  it("Abbrechen gives back devices with remote access off and the hidden start, also after a restart in the middle", async () => {
    // Finding C2-1: devices/off → "panel" in the usage step → Abbrechen switched remote access on (the usage command did,
    // and the old status was compared).
    const profile = defaultProfile();
    profile.settings.onboarding = { setup: "done" };
    fakeDeck.reset({ profile });
    pc = { usage: "devices", enabled: false, startHidden: true };
    host();
    await render(<Probe />);
    await act(async () => { await rerun.start(); });
    expect(onboarding()).toMatchObject({ rerun: true, step: "welcome", rerunBefore: { usage: "devices", enabled: false, startHidden: true } });
    // The usage step: only the second screen, shown at once.
    pc = { usage: "panel", enabled: false, startHidden: false };
    // EmberDeck restarts in the middle: nothing is kept in memory any more.
    cleanup();
    await render(<Probe />);
    await act(async () => { await rerun.cancel(); });
    expect(pc).toEqual({ usage: "devices", enabled: false, startHidden: true });
    expect(onboarding()).toMatchObject({ setup: "done" });
    expect(onboarding()?.rerunBefore).toBeUndefined();
    expect(onboarding()?.rerun).toBeUndefined();
  });

  it("sends remote access as it was when the PC's state cannot be read", async () => {
    const profile = defaultProfile();
    profile.settings.onboarding = { setup: undefined, step: "usage", path: "custom", rerun: true, rerunBefore: { usage: "panel", enabled: false } };
    fakeDeck.reset({ profile });
    pc = { usage: "panel", enabled: true, startHidden: false };
    host();
    const answered = fakeDeck.actions.run.getMockImplementation()!;
    // No answer to the status nor to the usage (an older or busy host): remote access goes back anyway.
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => (method === "remote.status" || method === "remote.usage" ? undefined : answered(method, args)));
    await render(<Probe />);
    await act(async () => { await rerun.cancel(); });
    expect(fakeDeck.actions.run.mock.calls.filter(([m]) => m === "remote.configure").map(([, a]) => a)).toEqual([{ enabled: false }]);
    expect(pc.enabled).toBe(false);
  });
});
