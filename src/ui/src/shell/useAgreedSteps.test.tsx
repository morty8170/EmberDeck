// Component test (happy-dom, no host): the event "agreed" takes the marks out of the panel's profile, wherever they stand.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Events } from "../commands";

const host = vi.hoisted(() => ({ handlers: new Set<(data: unknown) => void>(), role: "panel" }));
vi.mock("../bridge", async (original) => ({
  ...(await original<object>()),
  subscribe: (event: string, handler: (data: unknown) => void) => {
    if (event !== "agreed") return () => undefined;
    host.handlers.add(handler);
    return () => { host.handlers.delete(handler); };
  },
}));
vi.mock("../transport", async (original) => ({ ...(await original<object>()), hostRole: () => host.role }));
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { defaultProfile, newWidget } from "../profile";
import { cleanup, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Profile } from "../types";
import { useAgreedSteps } from "./useAgreedSteps";

function Probe() { useAgreedSteps(); return null; }
const target = "https://example.com/";
// The first yes loads the part that lifts the marks: on a busy PC that takes longer than the second waitFor gives by itself.
const agreed = async (yes: Events["agreed"]) => { await act(async () => { for (const handler of host.handlers) handler(yes); }); await vi.waitFor(() => expect(fakeDeck.actions.update).toHaveBeenCalled(), { timeout: 20_000 }); };
/** What the last update makes of this profile. */
const changed = (profile: Profile) => { (fakeDeck.actions.update.mock.calls.at(-1)![0] as (p: Profile) => void)(profile); return profile; };

beforeEach(() => { host.handlers.clear(); host.role = "panel"; fakeDeck.reset(); });
afterEach(cleanup);

describe("a yes to the host's question", () => {
  it("lifts the mark of a shortcut, a button, a long press and a template, on every page, and is no undo step", async () => {
    const page = () => ({ kind: "url" as const, url: target, confirm: true, imported: true as const });
    const custom = () => ({ layout: "row" as const, blocks: [{ id: "b", type: "button" as const, action: page(), longAction: page() }] });
    const widgets = () => { const own = newWidget("custom"), clock = newWidget("clock"); own.config.custom = custom(); clock.config.longPress = page(); return [own, clock]; };
    const profile = defaultProfile();
    profile.layouts.gaming[0].widgets = widgets();
    profile.deviceLayouts = [{ id: "d", name: "Demo", form: "phone", mode: "custom", hidden: [], pages: [{ id: "p", name: "Start", widgets: widgets() }] }];
    profile.settings.widgetTemplates = [{ id: "t", name: "Demo", custom: custom() }];
    profile.shortcuts = [{ id: "s", label: "Demo", type: "url", target, confirm: true, imported: true }];
    await render(<Probe />);
    await agreed({ id: "s", steps: [{ type: "url", target }], off: false });
    expect(JSON.stringify(profile).match(/"imported"/g)).toHaveLength(9);
    changed(profile);
    expect(JSON.stringify(profile)).not.toContain('"imported"');
    expect(profile.shortcuts[0].confirm).toBeUndefined();
    expect(profile.layouts.gaming[0].widgets[1].config.longPress).toEqual({ kind: "url", url: target });
    expect(fakeDeck.actions.update).toHaveBeenLastCalledWith(expect.any(Function), { history: false });
  });
  it("turns the switch off when the box was ticked", async () => {
    const profile = defaultProfile();
    profile.shortcuts = [{ id: "s", label: "Demo", type: "url", target, confirm: true }];
    await render(<Probe />);
    await agreed({ id: "s", steps: [{ type: "url", target }], off: true });
    expect(changed(profile).shortcuts[0].confirm).toBeUndefined();
  });
  it("is heard by the panel only", async () => {
    host.role = "remote";
    await render(<Probe />);
    expect(host.handlers.size).toBe(0);
  });
});
