// Component tests (happy-dom, no host) for the window events App listens to: slider and particle previews, guide pages
// and settings sections asked for from anywhere. Topics and sections are invented where they do not exist.
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { backgroundPreviewEvent, type BackgroundPreview } from "../dialogs";
import { openGuideEvent } from "../guidePages";
import { openSettingsEvent } from "../IntegrationGuide";
import { cleanup, render } from "../test/dom";
import { particlePreviewEvent } from "../ThemeSettings";
import { openAgentCenter, openRequest } from "../agents/open";
import { useAgentsRequest, useBackgroundPreview, useGuideRequest, useOpenRequest, useParticlePreview, useSettingsRequest, useWindowEvent } from "./useWindowEvents";

const send = (name: string, detail?: unknown) => act(async () => { window.dispatchEvent(new CustomEvent(name, { detail })); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("useWindowEvent", () => {
  it("always calls the latest listener and stops when unmounted", async () => {
    const first = vi.fn(), second = vi.fn();
    function Probe({ listener }: { listener: (detail: number) => void }) { useWindowEvent("test:event", listener); return null; }
    await render(<Probe listener={first} />);
    await render(<Probe listener={second} />);
    await send("test:event", 7);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith(7);
    cleanup();
    await send("test:event", 8);
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe("useBackgroundPreview", () => {
  it("follows the sliders and ends with null", async () => {
    let preview: BackgroundPreview = null;
    function Probe() { preview = useBackgroundPreview(); return null; }
    await render(<Probe />);
    expect(preview).toBeNull();
    await send(backgroundPreviewEvent, { values: { backgroundDim: 0.4 }, hideUi: true });
    expect(preview).toEqual({ values: { backgroundDim: 0.4 }, hideUi: true });
    await send(backgroundPreviewEvent, null);
    expect(preview).toBeNull();
  });
});

describe("useParticlePreview", () => {
  it("shows the particles for three seconds, and a new change starts them again", async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ["setTimeout", "clearTimeout", "Date"] });
    let shown = 0;
    function Probe() { shown = useParticlePreview(); return null; }
    await render(<Probe />);
    expect(shown).toBe(0);
    await send(particlePreviewEvent);
    expect(shown).toBe(1_000_000);
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    await send(particlePreviewEvent);
    expect(shown).toBe(1_002_000);
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    expect(shown).toBe(1_002_000);
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(shown).toBe(0);
  });
});

describe("useGuideRequest", () => {
  it("opens the guide pages that exist and closes them again", async () => {
    let state: ReturnType<typeof useGuideRequest> | null = null;
    function Probe() { state = useGuideRequest(); return null; }
    await render(<Probe />);
    await send(openGuideEvent, "unknown-topic");
    expect(state![0]).toBeNull();
    await send(openGuideEvent, "ha");
    expect(state![0]).toBe("ha");
    await act(async () => state![1](null));
    expect(state![0]).toBeNull();
  });
});

describe("useAgentsRequest", () => {
  it("opens the KI-Center with the agent asked for, and ignores anything else", async () => {
    const open = vi.fn();
    function Probe() { useAgentsRequest(open); return null; }
    await render(<Probe />);
    await act(async () => openAgentCenter("claude"));
    await send("emberdeck:open-agents", "something");
    await send("emberdeck:open-agents", { session: "a" });
    expect(open.mock.calls).toEqual([[{ agent: "claude" }]]);
  });
  it("opens it at exactly one place: a conversation, a new task, one that begins with a sentence", async () => {
    const open = vi.fn();
    function Probe() { useAgentsRequest(open); return null; }
    await render(<Probe />);
    await act(async () => { openAgentCenter({ agent: "codex", session: "a" }); openAgentCenter({ agent: "codex", fresh: true }); openAgentCenter({ agent: "claude", text: "Explain this project." }); });
    expect(open.mock.calls).toEqual([[{ agent: "codex", session: "a" }], [{ agent: "codex", fresh: true }], [{ agent: "claude", text: "Explain this project." }]]);
  });
  it("opens the approval dialog of a request by its key", async () => {
    const open = vi.fn();
    function Probe() { useOpenRequest(open); return null; }
    await render(<Probe />);
    await act(async () => openRequest("r-1"));
    await send("emberdeck:open-request", 7);
    expect(open.mock.calls).toEqual([["r-1"]]);
  });
});

describe("useSettingsRequest", () => {
  it("opens the asked-for settings section and ignores anything that is no section name", async () => {
    const open = vi.fn();
    function Probe() { useSettingsRequest(open); return null; }
    await render(<Probe />);
    await send(openSettingsEvent, "integrations");
    await send(openSettingsEvent, 42);
    expect(open.mock.calls).toEqual([["integrations"]]);
  });
});
