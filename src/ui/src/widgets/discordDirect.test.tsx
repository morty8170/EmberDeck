// The reference of the direct controls (lane L9a): on a phone or tablet whose Discord card uses the direct controls, the
// own avatar is the PC's microphone switch (right "Discord bedienen"); without the right a tap names the way to it; the
// preview never sends; a tablet card with room keeps the normal look; and the PC's panel is unchanged. The one-time hint
// takes the place of the head line's member count (as the device's card head wires it, see the integrator request in
// the L9a report) and never lies over the people. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { useSnapshotOf } from "../DeckContext";
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile } from "../profile";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteLinkContext } from "../remote/useLink";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DeviceLayout, DiscordState, DiscordVoiceMember, Snapshot } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { useControlStyle } from "./direct/controlStyle";
import { forgetHintsForTests } from "./direct/OnceHint";
import { discordNormalSize, VoiceGrid } from "./Discord";
import { DiscordSelfHint } from "./DiscordDirect";
import { setSelfMuteFlip } from "./discordSelfMute";

/** The device card's head line as RemoteWidgets.tsx wires it: name, then the count – or the hint in its place. */
function Head({ count }: { count: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("discord", ref, discordNormalSize) === "direct";
  return <div ref={ref} className="remote-call-head"><strong>Lounge</strong>
    <DiscordSelfHint direct={direct}><span className="remote-call-count">{`· ${count}`}</span></DiscordSelfHint></div>;
}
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
      <div className="app"><div className="grid-stack-item-content">
        {role !== "panel" && <Head count={members.length} />}
        <div className="discord-room"><VoiceGrid members={members} speaking={[]} self="u-self" fit /></div>
      </div></div>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
}
const selfButton = () => queryByRole("button", "Mikro stumm – Demo (du)");
const card = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const runs = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "discord.action").map(([, args]) => args);

// The flip store lives for the page (a test that leaves a flip pending must not reach the next one).
beforeEach(() => { localStorage.clear(); forgetHintsForTests(); setSelfMuteFlip(null); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("Discord on the PC's panel", () => {
  it("is unchanged: avatars are no buttons, nothing is measured or marked", async () => {
    await grid({ role: "panel" });
    expect(document.querySelectorAll(".voice-member")).toHaveLength(3);
    expect(allByRole("button")).toEqual([]);
    expect(document.querySelector(".direct-self")).toBeNull();
    expect(card().dataset.controlStyle).toBeUndefined();
    expect(document.querySelector(".hint-chip")).toBeNull();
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
    // Flipped at once: the button, the avatar's one badge and the person's name for screen readers say it before the
    // PC's state arrives.
    expect(selfButton()!.getAttribute("aria-pressed")).toBe("true");
    const own = document.querySelector<HTMLElement>(".voice-member")!;
    expect(own.querySelectorAll(".voice-badge")).toHaveLength(1);
    expect(own.getAttribute("aria-label")).toBe("Demo (du), stumm");
    expect(own.classList.contains("muted")).toBe(true);
  });

  it("takes the flip back when the PC refused (the deck said why)", async () => {
    await grid({ role: "remote" });
    await click(selfButton()!);
    expect(runs()).toEqual([{ action: "mute" }]);
    expect(selfButton()!.getAttribute("aria-pressed")).toBe("false");
    expect(document.querySelector(".voice-member")!.getAttribute("aria-label")).toBe("Demo (du)");
    expect(document.querySelector(".voice-member .voice-badge")).toBeNull();
  });

  it("draws no badge of its own: the avatar's badge keeps the grid's place and size (dense grids too)", () => {
    const css = readFileSync(join(__dirname, "discordDirect.css"), "utf8");
    expect(css).not.toContain(".voice-badge");
  });

  it("names the way to the right „Discord bedienen“ instead of sending without it", async () => {
    await grid({ role: "remote", granted: false });
    await click(selfButton()!);
    expect(runs()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way);
    // No hint that promises what is not allowed: the head line keeps its count.
    expect(document.querySelector(".hint-chip")).toBeNull();
    expect(document.querySelector(".remote-call-count")?.textContent).toBe("· 3");
  });

  it("says it once in the head line, in place of the count, until the own avatar is tapped", async () => {
    await grid({ role: "remote" });
    fakeDeck.actions.run.mockImplementation(async () => true);
    const chip = getByRole("button", "Tippe auf dich, um dein Mikrofon stummzuschalten.");
    // In the head line's slot, never in the room with the people (it covers none of them).
    expect(chip.closest(".remote-call-head")).not.toBeNull();
    expect(chip.closest(".discord-room")).toBeNull();
    expect(document.querySelector(".discord-room .hint-chip")).toBeNull();
    expect(document.querySelector(".remote-call-count")).toBeNull();
    await click(selfButton()!);
    expect(queryByRole("button", "Tippe auf dich, um dein Mikrofon stummzuschalten.")).toBeNull();
    expect(document.querySelector(".remote-call-count")?.textContent).toBe("· 3");
  });

  it("goes for good when the hint itself is tapped, the count comes back", async () => {
    await grid({ role: "remote" });
    await click(getByRole("button", "Tippe auf dich, um dein Mikrofon stummzuschalten."));
    expect(document.querySelector(".remote-call-count")?.textContent).toBe("· 3");
    expect(runs()).toEqual([]);
    cleanup();
    await grid({ role: "remote" });
    expect(document.querySelector(".hint-chip")).toBeNull();
  });

  it("shows it in the device centre's preview but never sends", async () => {
    await grid({ role: "preview" });
    await click(selfButton()!);
    expect(runs()).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});

describe("the own microphone in two places (the \"+N\" sheet lists you too)", () => {
  /** The people from the pushed state, in one card – and a second place (the sheet) while `second`. */
  function Room() {
    const { discord: d } = useSnapshotOf("discord");
    const people = d?.voice?.voice_states ?? [];
    return <div className="discord-room"><VoiceGrid members={people} speaking={[]} self="u-self" fit /></div>;
  }
  const places = (second: boolean) => render(<RemoteLinkContext.Provider value={link(true)}>
    <RefusalTextContext.Provider value={() => way}>
      <div className="app">
        <div className="grid-stack-item-content first"><Room /></div>
        {second && <div className="grid-stack-item-content second"><Room /></div>}
      </div>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
  const pressed = () => [...document.querySelectorAll<HTMLElement>(".direct-self")].map((b) => b.getAttribute("aria-pressed"));
  const badges = () => [...document.querySelectorAll(".voice-member")].filter((li) => li.getAttribute("aria-label")?.startsWith("Demo")).map((li) => !!li.querySelector(".voice-badge"));
  const push = (mute: boolean) => act(async () => {
    fakeDeck.actions.patchSnapshot({ discord: { ...discord(mute), voice: { id: "c1", name: "Lounge", voice_states: [member("u-self", "Demo", { self_mute: mute }), ...members.slice(1)] } } });
  });

  it("keeps the flip while a second place opens and closes, both show it, and the PC's state takes over for good", async () => {
    asRole("remote");
    const profile = defaultProfile();
    profile.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
    fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, discord: discord(), discordSpeaking: [] } as Snapshot });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(320);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(180);
    await places(false);
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    await click(document.querySelector(".direct-self")!);
    expect([pressed(), badges()]).toEqual([["true"], [true]]);
    // The sheet opens (a second switch for you) and closes again: the flip stays, in both places alike.
    await places(true);
    expect([pressed(), badges()]).toEqual([["true", "true"], [true, true]]);
    await places(false);
    expect([pressed(), badges()]).toEqual([["true"], [true]]);
    // The PC confirms; later you unmute at the PC: the old flip never comes back.
    await push(true);
    expect([pressed(), badges()]).toEqual([["true"], [true]]);
    await push(false);
    expect([pressed(), badges()]).toEqual([["false"], [false]]);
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
