// The person's own voice on a phone or tablet: their face in a call is the PC's microphone, one with the large key that carries their
// picture and with their face in the sheet of "+N" (ownVoice.ts); without the right a tap names the way to it, the preview never sends. And what one tap
// on the key does where Windows, Discord or its sound mutes them: all of it, nothing more. (The other people and the rest of
// the card: remote/deviceDiscordCall.test.tsx.) Invented data.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile } from "../profile";
import { useVoice } from "../gaming/voice";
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
import { useSnapshot } from "../DeckContext";
import { forgetOwnVoiceForTests } from "./ownVoice";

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

/** The device's Discord card with `width` × `height` px: low, so its people are faces beside the keys. `count` 1: nobody else is
 * there, so the own face stands on the card. */
async function card({ role = "remote", granted = true, count = 3, width = 407, height = 65, audio }: { role?: HostRole; granted?: boolean; count?: number; width?: number; height?: number; audio?: Snapshot["audio"] } = {}) {
  asRole(role);
  const profile = defaultProfile(), state = discord(false, count);
  profile.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, audio, discord: state, discordSpeaking: [] } as Snapshot });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<RemoteLinkContext.Provider value={link(granted)}>
    <RefusalTextContext.Provider value={() => way}>
      <div className="app"><div className="grid-stack-item-content">
        <DiscordCard />
      </div></div>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
}
const avatar = () => queryByRole("button", "Mikro stumm – Demo (du)");
const own = () => [...document.querySelectorAll<HTMLElement>(".dc-person")].find((li) => li.getAttribute("aria-label")?.startsWith("Demo"))!;
const runs = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "discord.action").map(([, args]) => args);
/** The PC has not answered yet. */
const noAnswer = () => fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));

// The flip store lives for the page (a test that leaves a flip pending must not reach the next one).
beforeEach(() => { forgetOwnVoiceForTests(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("the own face on a device", () => {
  it("is the microphone switch", async () => {
    await card({ count: 1 });
    noAnswer();
    expect(avatar()!.getAttribute("aria-pressed")).toBe("false");
    await click(avatar()!);
    expect(runs()).toEqual([{ action: "mute" }]);
    // Flipped at once: the button, the avatar's one badge and the person's name for screen readers say it before the
    // PC's state arrives.
    expect(avatar()!.getAttribute("aria-pressed")).toBe("true");
    expect(own().querySelectorAll(".dc-badge")).toHaveLength(1);
    expect(own().getAttribute("aria-label")).toBe("Demo (du), stumm");
  });

  it("takes the flip back when the PC refused (the deck said why)", async () => {
    await card({ count: 1 });
    await click(avatar()!);
    expect(runs()).toEqual([{ action: "mute" }]);
    expect(avatar()!.getAttribute("aria-pressed")).toBe("false");
    expect(own().getAttribute("aria-label")).toBe("Demo (du)");
    expect(own().querySelector(".dc-badge")).toBeNull();
  });

  it("names the way to the right „Discord bedienen“ instead of sending without it", async () => {
    await card({ count: 1, granted: false });
    await click(avatar()!);
    expect(runs()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way);
  });

  it("shows in the device centre's preview but never sends", async () => {
    await card({ count: 1, role: "preview" });
    await click(avatar()!);
    expect(runs()).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});

describe("the own microphone in two places (the \"+N\" sheet lists you too)", () => {
  /** The card's key and, while the sheet is open, your face there. */
  const pressed = () => allByRole("button").filter((b) => /^Mikro stumm( – Demo \(du\))?$/.test(b.getAttribute("aria-label") ?? "")).map((b) => b.getAttribute("aria-pressed"));
  /** Whether your face in the sheet has its badge. */
  const badges = () => [...document.querySelectorAll('[role="dialog"] .dc-person')].slice(0, 1).map((person) => !!person.querySelector(".dc-badge"));
  const push = (mute: boolean) => act(async () => { fakeDeck.actions.patchSnapshot({ discord: discord(mute, 8) }); });

  it("keeps the flip while the sheet opens and closes, every place shows it, and the PC's state takes over for good", async () => {
    await card({ count: 8, width: 162, height: 157 });
    noAnswer();
    await click(getByRole("button", "Mikro stumm"));
    expect([pressed(), avatar()]).toEqual([["true"], null]);
    // The sheet opens (a second switch for you) and closes again: the flip stays, in all places alike.
    await click(document.querySelector(".info-cover")!);
    expect([pressed(), badges()]).toEqual([["true", "true"], [true]]);
    await click(getByRole("button", "Schließen"));
    expect(pressed()).toEqual(["true"]);
    // The PC confirms; later you unmute at the PC: the old flip never comes back.
    await push(true);
    expect(pressed()).toEqual(["true"]);
    await push(false);
    expect(pressed()).toEqual(["false"]);
    await click(document.querySelector(".info-cover")!);
    expect([pressed(), badges()]).toEqual([["false", "false"], [false]]);
  });
});

describe("a flip that nothing confirms", () => {
  it("ends after a few seconds: Discord's own shortcut and the tap undid each other, so the PC never says anything new", async () => {
    vi.useFakeTimers();
    try {
      await card({ count: 1 });
      fakeDeck.actions.run.mockImplementation(async () => true);
      await click(avatar()!);
      expect(avatar()!.getAttribute("aria-pressed")).toBe("true");
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
      // (A slow PC still has time to confirm it.)
      expect(avatar()!.getAttribute("aria-pressed")).toBe("true");
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      expect(avatar()!.getAttribute("aria-pressed")).toBe("false");
    } finally { vi.useRealTimers(); }
  });
});

describe("a tap on the large key", () => {
  const mic = (mute: boolean) => ({ sessions: [], devices: [{ id: "m1", name: "Testmikrofon", flow: "Capture", volume: .8, mute, active: true, communications: true }] }) as unknown as Snapshot["audio"];
  const key = () => getByRole("button", "Mikro stumm");
  const sent = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "audio.set" || method === "discord.action").map(([method, args]) => [method, args]);
  const state = (audio: DiscordState["audio"], count = 3) => act(async () => { fakeDeck.actions.patchSnapshot({ discord: { ...discord(false, count), audio } }); });

  it("lifts the microphone of Windows, and only that, where Windows mutes: the key never says „Mikro an“ then", async () => {
    await card({ audio: mic(true) });
    fakeDeck.actions.run.mockImplementation(async () => true);
    expect([key().getAttribute("aria-pressed"), key().textContent]).toEqual(["true", expect.stringContaining("in Windows stumm")]);
    await click(key());
    expect(sent()).toEqual([["audio.set", expect.objectContaining({ deviceId: "m1", mute: false })]]);
  });

  it("opens only the microphone Discord uses, never the usual one of Windows besides", async () => {
    await card({ audio: { sessions: [], devices: [["h-webcam", true], ["h-headset", false]].map(([id, usual]) => ({ id, name: `Test ${id}`, flow: "Capture", volume: .8, mute: true, active: usual, communications: usual })) } as unknown as Snapshot["audio"] });
    await state({ mute: false, deaf: false, input: { volume: 80, device_id: "h-headset" } });
    fakeDeck.actions.run.mockImplementation(async () => true);
    await click(key());
    expect(sent()).toEqual([["audio.set", { deviceId: "h-headset", mute: false }]]);
  });

  it("of the Gaming page mutes every program and opens again what it muted; outside a call it is about the usual microphone alone", async () => {
    const Probe = () => { const { mic } = useVoice(useSnapshot((s) => s.discord)); return <button onClick={mic.tap}>{mic.muted ? "stumm" : "an"}</button>; };
    const mics = (webcam: boolean, headset: boolean) => ({ sessions: [], devices: [["h-webcam", true, webcam], ["h-headset", false, headset]].map(([id, usual, mute]) => ({ id, name: `Test ${id}`, flow: "Capture", volume: .8, mute, active: usual, communications: usual })) }) as unknown as Snapshot["audio"];
    const show = async (audio: Snapshot["audio"], call: boolean) => {
      asRole("panel");
      fakeDeck.reset({ snapshot: { ...emptySnapshot, audio, discord: { ...discord(), ...(call ? {} : { voice: undefined }), audio: { mute: false, deaf: false, input: { volume: 80, device_id: "h-headset" } } }, discordSpeaking: [] } as Snapshot });
      fakeDeck.actions.run.mockImplementation(async () => true);
      await render(<Probe />);
    };
    const tap = () => click(document.querySelector("button")!), sets = () => fakeDeck.actions.run.mock.calls.map(([, args]) => Object.values(args as object).join(" "));
    await show(mics(false, false), true);
    await tap();
    expect([document.body.textContent, sets()]).toEqual(["stumm", ["h-webcam true", "h-headset true"]]);
    await act(async () => { fakeDeck.actions.patchSnapshot({ audio: mics(true, true) }); });
    await tap();
    expect(sets().slice(2)).toEqual(["h-headset false", "h-webcam false"]);
    cleanup(); forgetOwnVoiceForTests();
    // The webcam's was muted by the person: the key does not open it with the headset's.
    await show(mics(true, false), true);
    await tap();
    await act(async () => { fakeDeck.actions.patchSnapshot({ audio: mics(true, true) }); });
    await tap();
    expect(sets()).toEqual(["h-headset true", "h-headset false"]);
    cleanup(); forgetOwnVoiceForTests();
    await show(mics(true, true), false);
    await tap();
    expect(sets()).toEqual(["h-webcam false"]);
  });

  it("does nothing by half: where Discord mutes as well and this device may not switch it, Windows stays as it is", async () => {
    await card({ count: 1, audio: mic(true), granted: false });
    await click(avatar()!);
    expect(sent()).toEqual([["audio.set", expect.objectContaining({ mute: false })]]);
    cleanup(); forgetOwnVoiceForTests();
    await card({ count: 1, audio: mic(true), granted: false });
    await state({ mute: true, deaf: false }, 1);
    await click(avatar()!);
    expect([sent(), fakeDeck.actions.toast.mock.calls]).toEqual([[], [[way]]]);
  });

  it("switches the sound on first and then the microphone only if Discord still has it muted: it counts who hears nothing as muted", async () => {
    for (const still of [false, true]) {
      forgetOwnVoiceForTests();
      await card();
      await state({ mute: true, deaf: true });
      fakeDeck.actions.run.mockImplementation(async (_method: string, args?: unknown) => {
        if ((args as { action?: string }).action === "deafen") fakeDeck.actions.patchSnapshot({ discord: { ...discord(), audio: { mute: still, deaf: false } } });
        return true;
      });
      await click(key());
      await act(async () => { await Promise.resolve(); });
      expect(runs(), `still muted: ${still}`).toEqual([{ action: "deafen" }, ...(still ? [{ action: "mute" }] : [])]);
      cleanup();
    }
  });
});
