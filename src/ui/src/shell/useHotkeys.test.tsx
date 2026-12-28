// Component tests (happy-dom, no host) for useHotkeys and useEditorKeys: the bindings go to the host when they change,
// a press runs the action with the state of that moment, builder buttons run the same actions (a tap on "lock" asks
// first), and the layout editor's keys. The bridge and DeckContext are fakes. Bindings are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const host = vi.hoisted(() => ({
  calls: [] as [string, unknown][],
  handlers: new Set<(data: { action: string }) => void>(),
}));
vi.mock("../bridge", async (original) => ({
  ...(await original<object>()),
  nativeAvailable: () => true,
  call: async (method: string, args?: unknown) => { host.calls.push([method, args]); return {}; },
  subscribe: (event: string, handler: (data: { action: string }) => void) => {
    if (event !== "hotkey") return () => undefined;
    host.handlers.add(handler);
    return () => { host.handlers.delete(handler); };
  },
}));
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { defaultProfile } from "../profile";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, key, render } from "../test/dom";
import type { Mode, Profile } from "../types";
import { useEditorKeys, useHotkeys } from "./useHotkeys";

const press = (action: string) => act(async () => { for (const handler of host.handlers) handler({ action }); });
const builder = (action: string) => act(async () => { window.dispatchEvent(new CustomEvent("emberdeck:action", { detail: action })); });

let selectMode: ReturnType<typeof vi.fn<(mode: Mode) => void>>;
let startPower: ReturnType<typeof vi.fn<(action: "lock") => void>>;
function Hotkeys({ profile, mode = "standard", ready = true }: { profile: Profile; mode?: Mode; ready?: boolean }) {
  useHotkeys({ ready, profile, mode, selectMode, startPower });
  return null;
}
function withBindings(enabled: boolean, bindings: Record<string, string>) {
  const profile = defaultProfile();
  profile.settings.hotkeys = { enabled, bindings };
  return profile;
}

beforeEach(() => {
  host.calls = [];
  host.handlers.clear();
  fakeDeck.reset();
  selectMode = vi.fn();
  startPower = vi.fn();
});
afterEach(cleanup);

describe("useHotkeys", () => {
  it("registers the bindings once ready, again when they change, and none while hotkeys are off", async () => {
    const profile = withBindings(true, { micMute: "Ctrl+Alt+F9" });
    await render(<Hotkeys profile={profile} ready={false} />);
    expect(host.calls).toEqual([]);
    await render(<Hotkeys profile={profile} />);
    expect(host.calls.at(-1)).toEqual(["hotkeys.set", { bindings: { micMute: "Ctrl+Alt+F9" } }]);
    const count = host.calls.length;
    // A new profile object with the same bindings does not register again.
    await render(<Hotkeys profile={structuredClone(profile)} />);
    expect(host.calls).toHaveLength(count);
    await render(<Hotkeys profile={withBindings(false, { micMute: "Ctrl+Alt+F9" })} />);
    expect(host.calls.at(-1)).toEqual(["hotkeys.set", { bindings: {} }]);
  });

  it("takes no key for an action of a later version, which stays in the profile", async () => {
    const profile = withBindings(true, { hdrToggle: "Ctrl+Alt+F8", micMute: "Ctrl+Alt+F9", constructor: "Ctrl+Alt+F10" });
    await render(<Hotkeys profile={profile} />);
    expect(host.calls).toEqual([["hotkeys.set", { bindings: { micMute: "Ctrl+Alt+F9" } }], ["hotkeys.set", { bindings: { micMute: "Ctrl+Alt+F9" } }]]);
    await press("hdrToggle");
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });

  it("runs a press with the view and profile of that moment", async () => {
    const profile = withBindings(true, {});
    await render(<Hotkeys profile={profile} mode="standard" />);
    await press("nextView");
    expect(selectMode).toHaveBeenLastCalledWith("gaming");
    await render(<Hotkeys profile={profile} mode="media" />);
    await press("nextView");
    expect(selectMode).toHaveBeenLastCalledWith("discord");
    await press("mediaToggle");
    expect(fakeDeck.actions.run).toHaveBeenLastCalledWith("media.control", { action: "toggle" });
  });

  it("runs builder buttons like hotkeys, but a tap on lock asks first", async () => {
    await render(<Hotkeys profile={withBindings(false, {})} />);
    await builder("lock");
    expect(startPower).toHaveBeenCalledWith("lock");
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
    await builder("dnd");
    expect(fakeDeck.profile.settings.dnd).toBe(true);
    // The global hotkey locks at once, like Win+L.
    await press("lock");
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("power.action", { action: "lock" });
  });

  it("stops listening when unmounted", async () => {
    await render(<Hotkeys profile={withBindings(false, {})} />);
    cleanup();
    expect(host.handlers.size).toBe(0);
    await builder("lock");
    expect(startPower).not.toHaveBeenCalled();
  });
});

describe("useEditorKeys", () => {
  let setEditing: ReturnType<typeof vi.fn<(editing: boolean) => void>>;
  function Keys({ editing, overlay = false }: { editing: boolean; overlay?: boolean }) {
    useEditorKeys(editing, overlay, setEditing);
    return <input aria-label="Name" />;
  }
  const ctrl = (value: string, shift = false) => act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: value, ctrlKey: true, shiftKey: shift, bubbles: true, cancelable: true }));
  });
  beforeEach(() => { setEditing = vi.fn(); });

  it("undoes and redoes only while editing", async () => {
    await render(<Keys editing={false} />);
    await ctrl("z");
    expect(fakeDeck.actions.undo).not.toHaveBeenCalled();
    await render(<Keys editing />);
    await ctrl("z");
    await ctrl("Z", true);
    await ctrl("y");
    expect(fakeDeck.actions.undo).toHaveBeenCalledTimes(1);
    expect(fakeDeck.actions.redo).toHaveBeenCalledTimes(2);
  });

  it("leaves the editor with Escape unless a dialog is open, and ignores keys typed into a field", async () => {
    await render(<Keys editing overlay />);
    await key(window as unknown as Element, "Escape");
    expect(setEditing).not.toHaveBeenCalled();
    await render(<Keys editing />);
    await key(document.querySelector("input")!, "Escape");
    expect(setEditing).not.toHaveBeenCalled();
    await key(document.body, "Escape");
    expect(setEditing).toHaveBeenCalledWith(false);
  });
});
