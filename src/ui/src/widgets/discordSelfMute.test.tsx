// The reference of the direct controls (lane L9a): on a phone or tablet the own avatar in a call is the PC's microphone
// switch (right "Discord bedienen"), one with the card's button and the row in the sheet of "+N"; without the right a tap
// names the way to it; the preview never sends; and the PC's panel is unchanged. (The other people and the rest of the card:
// discordCallDirect.test.tsx.) Invented data.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile } from "../profile";
import { DiscordCard } from "../remote/DiscordCard";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteLinkContext } from "../remote/useLink";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DiscordState, DiscordVoiceMember, Snapshot } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { VoiceGrid } from "./Discord";
import { setSelfMuteFlip } from "./discordSelfMute";

const member = (id: string, name: string, voice: Partial<DiscordVoiceMember["voice_state"]> = {}): DiscordVoiceMember =>
  ({ user: { id, username: name.toLowerCase(), global_name: name }, voice_state: { self_mute: false, self_deaf: false, ...voice } } as DiscordVoiceMember);
const others = [["u-2", "Alex"], ["u-3", "Bea"], ["u-4", "Cem"], ["u-5", "Dana"], ["u-6", "Eli"], ["u-7", "Finn"], ["u-8", "Gwen"]].map(([id, name]) => member(id, name));
/** The PC's Discord in a call of `count` people, its own microphone muted or on. */
const discord = (mute = false, count = 3): DiscordState => ({ ready: true, user: { id: "u-self", username: "demo", global_name: "Demo" }, audio: { mute, deaf: false },
  voice: { id: "c1", name: "Lounge", voice_states: [member("u-self", "Demo", { self_mute: mute }), ...others.slice(0, count - 1)] } });
const link = (discordControl: boolean): RemoteLink => {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["discordVoice"], secure: false,
    tier: "control", name: "Demo-Pixel", discordControl, lastConnected: null, everOpen: true, identify: null } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
};
const way = "Für dieses Gerät nicht freigegeben – am PC unter Handy & Tablet → „Demo-Pixel“ → Einstellungen → Rechte → Discord bedienen freigeben.";

/** The device's Discord card – or on the panel the people of the PC's – in a card of `width` × `height` px. */
async function card({ role = "remote", granted = true, count = 3, width = 320, height = 180 }: { role?: HostRole; granted?: boolean; count?: number; width?: number; height?: number } = {}) {
  asRole(role);
  const profile = defaultProfile(), state = discord(false, count);
  profile.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, discord: state, discordSpeaking: [] } as Snapshot });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<RemoteLinkContext.Provider value={role === "panel" ? null : link(granted)}>
    <RefusalTextContext.Provider value={role === "panel" ? null : () => way}>
      <div className="app"><div className="grid-stack-item-content">
        {role === "panel" ? <div className="discord-room"><VoiceGrid members={state.voice!.voice_states!} speaking={[]} self="u-self" fit /></div> : <DiscordCard />}
      </div></div>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
}
const avatar = () => queryByRole("button", "Mikro stumm – Demo (du)");
const own = () => [...document.querySelectorAll<HTMLElement>(".voice-member")].find((li) => li.getAttribute("aria-label")?.startsWith("Demo"))!;
const runs = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "discord.action").map(([, args]) => args);
/** The PC has not answered yet. */
const noAnswer = () => fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));

// The flip store lives for the page (a test that leaves a flip pending must not reach the next one).
beforeEach(() => { setSelfMuteFlip(null); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("Discord on the PC's panel", () => {
  it("is unchanged: avatars are no buttons, nothing is measured or marked", async () => {
    await card({ role: "panel" });
    expect(document.querySelectorAll(".voice-member")).toHaveLength(3);
    expect(allByRole("button")).toEqual([]);
    expect(document.querySelector(".direct-self")).toBeNull();
    expect(document.querySelector<HTMLElement>(".grid-stack-item-content")!.dataset.controlStyle).toBeUndefined();
  });
});

describe("the own avatar on a device (reference)", () => {
  it("is the microphone switch – only the own one", async () => {
    await card();
    noAnswer();
    expect(document.querySelectorAll(".direct-self:not(.direct-person)")).toHaveLength(1);
    expect(avatar()!.getAttribute("aria-pressed")).toBe("false");
    await click(avatar()!);
    expect(runs()).toEqual([{ action: "mute" }]);
    // Flipped at once: the button, the avatar's one badge and the person's name for screen readers say it before the
    // PC's state arrives.
    expect(avatar()!.getAttribute("aria-pressed")).toBe("true");
    expect(own().querySelectorAll(".voice-badge")).toHaveLength(1);
    expect(own().getAttribute("aria-label")).toBe("Demo (du), stumm");
    expect(own().classList.contains("muted")).toBe(true);
  });

  it("takes the flip back when the PC refused (the deck said why)", async () => {
    await card();
    await click(avatar()!);
    expect(runs()).toEqual([{ action: "mute" }]);
    expect(avatar()!.getAttribute("aria-pressed")).toBe("false");
    expect(own().getAttribute("aria-label")).toBe("Demo (du)");
    expect(own().querySelector(".voice-badge")).toBeNull();
  });

  it("names the way to the right „Discord bedienen“ instead of sending without it", async () => {
    await card({ granted: false });
    await click(avatar()!);
    expect(runs()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way);
  });

  it("shows in the device centre's preview but never sends", async () => {
    await card({ role: "preview" });
    await click(avatar()!);
    expect(runs()).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});

describe("the own microphone in two places (the \"+N\" sheet lists you too)", () => {
  /** The card's button, the own avatar, and while the sheet is open your row there. */
  const pressed = () => allByRole("button").filter((b) => /^Mikro stumm( – Demo \(du\))?$/.test(b.getAttribute("aria-label") ?? "")).map((b) => b.getAttribute("aria-pressed"));
  /** Whether the own avatar on the card and in the sheet has its badge. */
  const badges = () => [own(), ...document.querySelectorAll('[role="dialog"] .direct-person-row')].slice(0, 2).map((person) => !!person.querySelector(".voice-badge"));
  const push = (mute: boolean) => act(async () => { fakeDeck.actions.patchSnapshot({ discord: discord(mute, 8) }); });

  it("keeps the flip while the sheet opens and closes, every place shows it, and the PC's state takes over for good", async () => {
    await card({ count: 8, width: 407, height: 65 });
    noAnswer();
    await click(avatar()!);
    expect([pressed(), badges()]).toEqual([["true", "true"], [true]]);
    // The sheet opens (a third switch for you) and closes again: the flip stays, in all places alike.
    await click(getByRole("button", /weitere anzeigen$/));
    expect([pressed(), badges()]).toEqual([["true", "true", "true"], [true, true]]);
    await click(getByRole("button", "Schließen"));
    expect([pressed(), badges()]).toEqual([["true", "true"], [true]]);
    // The PC confirms; later you unmute at the PC: the old flip never comes back.
    await push(true);
    expect([pressed(), badges()]).toEqual([["true", "true"], [true]]);
    await push(false);
    expect([pressed(), badges()]).toEqual([["false", "false"], [false]]);
  });
});
