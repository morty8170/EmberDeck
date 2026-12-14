// Discord and the audio devices on a phone or tablet (user test 1, findings 9 and 10). Outside a call the Discord card
// is a calm, honest idle state: who is signed in on the PC, the microphone and sound as read-only lines, the hint how a
// call appears here – and no switches, whatever the device may do (the host refuses "discord.action" from any device).
// Audio device names keep their whole words on two lines at most and their full name as the button's name. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { emptySnapshot } from "../snapshotStore";
import { cssRules } from "../test/cssRules";
import { cleanup, render } from "../test/dom";
import type { DiscordState, Snapshot, Widget, WidgetKind } from "../types";
import { WidgetContent } from "../widgets";
import { deviceNameParts } from "../widgets/Audio";
import { clearRefused, WidgetFrame, WidgetGateContext } from "../widgetContext";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteGate } from "./RemoteWidgets";
import { RemoteLinkContext } from "./useLink";
import type { Scope } from "./scopes";

function fakeLink(tier: LinkState["tier"], scopes: Scope[]): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes, secure: false, tier,
    lastConnected: null, everOpen: true, identify: null } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const widget = (kind: WidgetKind): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 6, h: 4, config: {} });
const onPhone = (kind: WidgetKind, tier: LinkState["tier"], scopes: Scope[]) => render(
  <RemoteLinkContext.Provider value={fakeLink(tier, scopes)}>
    <WidgetGateContext.Provider value={RemoteGate}><WidgetFrame widget={widget(kind)}><WidgetContent widget={widget(kind)} /></WidgetFrame></WidgetGateContext.Provider>
  </RemoteLinkContext.Provider>);
const withDiscord = (discord: DiscordState | undefined) => fakeDeck.reset({ snapshot: { ...emptySnapshot, discord, discordSpeaking: [] } as Snapshot });
const idle = () => document.querySelector<HTMLElement>(".discord-idle");
const signedIn: DiscordState = { ready: true, user: { id: "h1", username: "demo", global_name: "Demo" }, audio: { mute: true, deaf: false } };

beforeEach(() => { clearRefused(); });
afterEach(() => cleanup());

describe("Discord on a device outside a call", () => {
  it("shows who is signed in, the state on the PC and how a call appears – no switches without Bedienen", async () => {
    withDiscord(signedIn);
    await onPhone("discord", "view", ["discordVoice"]);
    expect(idle()?.querySelector(".discord-idle-who")?.textContent).toBe("DemoMit Discord verbunden");
    expect(idle()?.querySelector(".discord-idle-main")?.textContent).toBe(
      "Kein Gespräch aktivTritt am PC in Discord einem Sprachkanal bei – dann siehst du hier, wer im Gespräch ist.");
    expect([...idle()!.querySelectorAll(".discord-idle-state li")].map((li) => li.textContent)).toEqual(["Mikro: stumm", "Ton: an"]);
    expect(idle()?.querySelector('[data-off]')?.textContent).toBe("Mikro: stumm");
    expect(idle()!.querySelectorAll("button")).toHaveLength(0);
    // No invented call: nobody in a voice channel.
    expect(document.querySelector(".voice-grid")).toBeNull();
  });

  it("offers no switches with Bedienen either: the host never lets a device switch the PC's microphone", async () => {
    withDiscord(signedIn);
    await onPhone("discord", "control", ["discordVoice"]);
    expect(idle()).not.toBeNull();
    expect(idle()!.querySelectorAll("button")).toHaveLength(0);
    expect(fakeDeck.actions.run).not.toHaveBeenCalledWith("discord.action", expect.anything());
  });

  it("says honestly when Discord is not connected on the PC", async () => {
    withDiscord({ ready: false, message: "Discord läuft nicht." });
    await onPhone("discord", "control", ["discordVoice"]);
    expect(idle()?.querySelector(".discord-idle-who")?.textContent).toBe("DiscordNicht verbunden");
    expect(idle()?.querySelector(".discord-idle-main strong")?.textContent).toBe("Discord ist am PC nicht verbunden.");
    expect(idle()?.querySelector(".discord-idle-main span")?.textContent).toBe("Discord läuft nicht.");
    expect(idle()?.querySelector(".discord-idle-state")).toBeNull();
    cleanup();
    withDiscord(undefined);
    await onPhone("discord", "view", ["discordVoice"]);
    expect(idle()?.querySelector(".discord-idle-main span")?.textContent).toBe("Die Verbindung richtest du am PC ein.");
  });

  it("still shows the people of a call", async () => {
    withDiscord({ ...signedIn, voice: { id: "c1", name: "Lounge", voice_states: [{ user: { id: "h2", username: "anna" } } as never] } });
    await onPhone("discord", "view", ["discordVoice"]);
    expect(idle()).toBeNull();
    expect(document.querySelector(".remote-discord")?.textContent).toContain("Lounge");
    expect(document.querySelectorAll(".voice-member")).toHaveLength(1);
  });
});

describe("audio devices on a device", () => {
  it("splits a Windows name into the name and its device, also with brackets inside", () => {
    expect(deviceNameParts("Lautsprecher (Demo Gaming Headset)")).toEqual({ main: "Lautsprecher", detail: "Demo Gaming Headset" });
    expect(deviceNameParts("Demo Digital Output (2- Demo(R) Audio)")).toEqual({ main: "Demo Digital Output", detail: "2- Demo(R) Audio" });
    expect(deviceNameParts("Kopfhörer")).toEqual({ main: "Kopfhörer", detail: null });
    expect(deviceNameParts("(Nur Klammern)")).toEqual({ main: "(Nur Klammern)", detail: null });
    expect(deviceNameParts("Kaputt) (")).toEqual({ main: "Kaputt) (", detail: null });
  });

  it("keeps the full name as the button's name, the active marker, and at most two whole lines", async () => {
    fakeDeck.reset({ snapshot: { ...emptySnapshot, audio: { sessions: [], devices: [
      { id: "a1", name: "Lautsprecher (Demo Gaming Headset)", flow: "Render", volume: 1, mute: false, active: true },
      { id: "a2", name: "Demo Digital Output (2- Demo(R) Audio)", flow: "Render", volume: .5, mute: false, active: false },
    ] } } as unknown as Snapshot });
    await onPhone("audiodevices", "control", ["media"]);
    const buttons = [...document.querySelectorAll<HTMLButtonElement>(".audio-devices > button")];
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["Lautsprecher (Demo Gaming Headset)", "Demo Digital Output (2- Demo(R) Audio)"]);
    expect(buttons.map((b) => b.title)).toEqual(["Lautsprecher (Demo Gaming Headset)", "Demo Digital Output (2- Demo(R) Audio)"]);
    expect(buttons.map((b) => b.querySelector(".audio-device-name")?.textContent)).toEqual(["Lautsprecher", "Demo Digital Output"]);
    // Each word is a box of its own, the spaces stay text: lines break only between words.
    expect(buttons.map((b) => [...b.querySelectorAll(".audio-device-word")].map((w) => w.textContent))).toEqual([["Lautsprecher"], ["Demo", "Digital", "Output"]]);
    expect(buttons.map((b) => b.querySelector("small")?.textContent)).toEqual(["Demo Gaming Headset", "2- Demo(R) Audio"]);
    expect(buttons[0].getAttribute("aria-checked")).toBe("true");
    expect(buttons[0].querySelector(".status-dot")).not.toBeNull();

    // At most two lines with "…", never broken inside a word (no hyphenation, no break-word); a single word wider than
    // the card ends with "…" in its own box ("Speakers" on a narrow card was "Speak|ers").
    const widgets = cssRules(readFileSync(join(__dirname, "..", "styles", "new-widgets.css"), "utf8"));
    const name = widgets.find((r) => r.selector === ".audio-devices-widget .audio-device-name")!.declarations;
    expect(name).toEqual(expect.arrayContaining([
      { prop: "-webkit-line-clamp", value: "2", important: false }, { prop: "overflow", value: "hidden", important: false },
      { prop: "overflow-wrap", value: "normal", important: false }, { prop: "word-break", value: "normal", important: false },
      { prop: "hyphens", value: "manual", important: false }]));
    const word = widgets.find((r) => r.selector === ".audio-devices-widget .audio-device-word")!.declarations;
    expect(word).toEqual(expect.arrayContaining([
      { prop: "display", value: "inline-block", important: false }, { prop: "max-width", value: "100%", important: false },
      { prop: "overflow", value: "hidden", important: false }, { prop: "text-overflow", value: "ellipsis", important: false },
      { prop: "white-space", value: "nowrap", important: false }]));
    // On a narrow card of a device the marker moves into the corner and the name gets the width.
    const device = cssRules(readFileSync(join(__dirname, "remote.css"), "utf8"))
      .filter((r) => r.context.includes("@container deck-widget (max-width: 280px)") && r.selector.includes(".audio-devices-widget"));
    expect(device.find((r) => r.selector.endsWith("> .status-dot"))?.declarations).toContainEqual({ prop: "position", value: "absolute", important: false });
  });
});
