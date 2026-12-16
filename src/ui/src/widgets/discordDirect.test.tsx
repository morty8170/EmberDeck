// The reference of the direct controls (lane L9a): on a phone or tablet whose Discord card uses the direct controls, the
// own avatar is the PC's microphone switch (right "Discord bedienen"); without the right a tap names the way to it; the
// preview never sends; a tablet card with room keeps the normal look; and the PC's panel is unchanged. Invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile } from "../profile";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteLinkContext } from "../remote/useLink";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { setTransport, type HostRole } from "../transport";
import type { DeviceLayout, DiscordState, DiscordVoiceMember, Snapshot } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { forgetHintsForTests } from "./direct/OnceHint";
import { VoiceGrid } from "./Discord";

const roles: Record<HostRole, string> = { panel: "webview", remote: "socket", preview: "preview" };
const asRole = (role: HostRole) => setTransport({ kind: roles[role] as never, send: () => undefined, onMessage: () => undefined, ready: () => true,
  onState: (fn) => { fn("open"); return () => undefined; } }, role);
const member = (id: string, name: string, voice: Partial<DiscordVoiceMember["voice_state"]> = {}): DiscordVoiceMember =>
  ({ user: { id, username: name.toLowerCase(), global_name: name }, voice_state: { self_mute: false, self_deaf: false, ...voice } } as DiscordVoiceMember);
const members = [member("u-self", "Demo"), member("u-2", "Alex"), member("u-3", "Bea")];
const discord = (mute = false): DiscordState => ({ ready: true, user: { id: "u-self", username: "demo", global_name: "Demo" }, audio: { mute, deaf: false },
  voice: { id: "c1", name: "Lounge", voice_states: members } });
const link = (discordControl: boolean): RemoteLink => {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["discordVoice"], secure: false,
    tier: "control", name: "Demo-Pixel", discordControl, lastConnected: null, everOpen: true, identify: null } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
};
const way = "Für dieses Gerät nicht freigegeben – am PC unter Geräte & Layouts → „Demo-Pixel“ → Rechte → Discord bedienen freigeben.";

/** The voice grid in a card of `width` × `height` px (the grid's content box), on a device with a layout of `form`. */
async function grid({ role, form = "phone", granted = true, width = 320, height = 180, controlMode }:
  { role: HostRole; form?: DeviceLayout["form"]; granted?: boolean; width?: number; height?: number; controlMode?: DeviceLayout["controlMode"] }) {
  asRole(role);
  const profile = defaultProfile();
  profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), ...(controlMode ? { controlMode } : {}) }];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, discord: discord(), discordSpeaking: [] } as Snapshot });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<RemoteLinkContext.Provider value={role === "panel" ? null : link(granted)}>
    <RefusalTextContext.Provider value={role === "panel" ? null : () => way}>
      <div className="app"><div className="grid-stack-item-content"><VoiceGrid members={members} speaking={[]} self="u-self" fit /></div></div>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
}
const selfButton = () => queryByRole("button", "Mikro stumm – Demo (du)");
const card = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const runs = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "discord.action").map(([, args]) => args);

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("Discord on the PC's panel", () => {
  it("is unchanged: avatars are no buttons, nothing is measured or marked", async () => {
    await grid({ role: "panel" });
    expect(document.querySelectorAll(".voice-member")).toHaveLength(3);
    expect(allByRole("button")).toEqual([]);
    expect(document.querySelector(".direct-self")).toBeNull();
    expect(card().dataset.controlStyle).toBeUndefined();
    expect(document.querySelector(".once-hint")).toBeNull();
  });
});

describe("Discord with the direct controls on a phone (reference)", () => {
  it("makes the own avatar the microphone switch – only the own one", async () => {
    await grid({ role: "remote" });
    // The PC has not answered yet.
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    expect(card().dataset.controlStyle).toBe("direct");
    const button = selfButton()!;
    expect(button).not.toBeNull();
    expect(allByRole("button").filter((b) => b.classList.contains("direct-self"))).toHaveLength(1);
    expect(button.getAttribute("aria-pressed")).toBe("false");
    await click(button);
    expect(runs()).toEqual([{ action: "mute" }]);
    // Flipped at once, the badge on the avatar shows it before the PC's state arrives.
    expect(selfButton()!.getAttribute("aria-pressed")).toBe("true");
    expect(selfButton()!.querySelector(".voice-badge")).not.toBeNull();
  });

  it("takes the flip back when the PC refused (the deck said why)", async () => {
    await grid({ role: "remote" });
    await click(selfButton()!);
    expect(runs()).toEqual([{ action: "mute" }]);
    expect(selfButton()!.getAttribute("aria-pressed")).toBe("false");
  });

  it("names the way to the right „Discord bedienen“ instead of sending without it", async () => {
    await grid({ role: "remote", granted: false });
    await click(selfButton()!);
    expect(runs()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way);
    // No hint that promises what is not allowed.
    expect(document.querySelector(".once-hint")).toBeNull();
  });

  it("says it once, the first time, and never again after the first tap", async () => {
    await grid({ role: "remote" });
    fakeDeck.actions.run.mockImplementation(async () => true);
    expect(getByRole("note", "Tippe auf dich, um dein Mikrofon stummzuschalten.")).toBeTruthy();
    await click(selfButton()!);
    expect(queryByRole("note", "Tippe auf dich, um dein Mikrofon stummzuschalten.")).toBeNull();
  });

  it("shows it in the device centre's preview but never sends", async () => {
    await grid({ role: "preview" });
    await click(selfButton()!);
    expect(runs()).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});

describe("Discord with the normal controls on a device", () => {
  it("keeps a tablet card with room as on the PC (automatic), and follows „Direkt“", async () => {
    await grid({ role: "remote", form: "tablet", width: 400, height: 240 });
    expect(card().dataset.controlStyle).toBe("normal");
    expect(selfButton()).toBeNull();
    cleanup();
    await grid({ role: "remote", form: "tablet", width: 400, height: 240, controlMode: "direct" });
    expect(selfButton()).not.toBeNull();
  });

  it("switches a too small tablet card to the direct controls (the safety net)", async () => {
    await grid({ role: "remote", form: "tablet", width: 240, height: 120 });
    expect(selfButton()).not.toBeNull();
  });
});
