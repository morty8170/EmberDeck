// Discord and the audio devices on a phone or tablet (user test 1, findings 9 and 10). Outside a call the Discord card
// is a calm, honest idle state: who is signed in on the PC, the microphone and sound as read-only lines, the hint how a
// call appears here – and no switches without the right "Discord bedienen"; with it the buttons of DiscordControls.tsx
// (lane L8b: microphone, sound, leaving, joining a favourite of the PC). Audio device names keep their whole words on
// two lines at most and their full name as the button's name. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { emptySnapshot } from "../snapshotStore";
import { cssRules } from "../test/cssRules";
import { cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { setTransport } from "../transport";
import type { DiscordState, Snapshot, Widget, WidgetKind } from "../types";
import { WidgetContent } from "../widgets";
import { deviceNameParts } from "../widgets/Audio";
import { clearRefused, WidgetFrame, WidgetGateContext } from "../widgetContext";
import { DiscordControls } from "./DiscordControls";
import { commandWay, refusedText } from "./grants";
import type { LinkState, RemoteLink } from "./remoteLink";
import { DiscordIdle } from "./DiscordIdle";
import { DiscordCall, fitDeviceVoice, RemoteGate } from "./RemoteWidgets";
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

  it("offers no switches with Bedienen alone: they need the right “Discord bedienen” (DiscordControls.tsx)", async () => {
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

describe("Discord buttons with the right “Discord bedienen” (lane L8b)", () => {
  type Call = [string, unknown?, unknown?];
  const linkWith = (tier: LinkState["tier"], discordControl: boolean): RemoteLink => {
    const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["discordVoice"], secure: false,
      tier, name: "Demo-Pixel", discordControl, lastConnected: null, everOpen: true, identify: null } as unknown as LinkState;
    return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
  };
  const controls = (discord: DiscordState | undefined, tier: LinkState["tier"] = "control", granted = true) =>
    render(<RemoteLinkContext.Provider value={linkWith(tier, granted)}><DiscordControls discord={discord} /></RemoteLinkContext.Provider>);
  /** The deck's run (DeckContext words refusals with the way, R43): the host's answers by action. */
  let answers: Record<string, unknown> = {};
  const calls = () => (fakeDeck.actions.run.mock.calls as Call[]).map(([method, args]) => ({ method, args }));
  beforeEach(() => {
    fakeDeck.reset();
    answers = { favorites: { channels: [] }, mute: true, deafen: true, leave: true, join: true };
    fakeDeck.actions.run.mockImplementation(async (_method: string, args?: unknown) => answers[(args as { action: string }).action]);
    setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");
  });

  it("show nothing without the right, below Bedienen or without Discord on the PC", async () => {
    for (const [tier, granted] of [["control", false], ["view", true], ["launch", false]] as const) {
      await controls(signedIn, tier, granted);
      expect([tier, granted, document.querySelector(".discord-controls")]).toEqual([tier, granted, null]);
      cleanup();
    }
    await controls({ ready: false, message: "Discord läuft nicht." });
    expect(document.querySelector(".discord-controls")).toBeNull();
    expect(calls()).toEqual([]);
  });

  it("DiscordMuteNeedsDiscordControl: switch the PC's microphone and sound, shown as they are", async () => {
    await controls(signedIn);
    const mic = getByRole("button", "Mikro stumm"), sound = getByRole("button", "Ton aus");
    expect([mic.getAttribute("aria-pressed"), sound.getAttribute("aria-pressed")]).toEqual(["true", "false"]);
    // Outside a call the favourites are read (quietly); no "leave".
    expect(calls().length).toBeGreaterThan(0);
    expect(calls().filter((c) => JSON.stringify(c) !== JSON.stringify({ method: "discord.action", args: { action: "favorites" } }))).toEqual([]);
    expect(queryByRole("button", "Gespräch verlassen")).toBeNull();
    answers.mute = new Promise(() => undefined);
    await click(mic);
    expect(calls().at(-1)).toEqual({ method: "discord.action", args: { action: "mute" } });
    // Flipped at once, before the PC's state arrives.
    expect(getByRole("button", "Mikro stumm").getAttribute("aria-pressed")).toBe("false");
    cleanup();
    await controls(signedIn);
    await click(getByRole("button", "Ton aus"));
    expect(calls().at(-1)).toEqual({ method: "discord.action", args: { action: "deafen" } });
    expect(document.querySelector(".discord-controls-join small")?.textContent).toBe("Favoriten zum Beitreten merkst du am PC im Discord-Widget (lange auf einen Sprachkanal drücken).");
  });

  it("join one of the PC's favourites by its handle, leave a call", async () => {
    answers.favorites = { channels: [{ id: "hA1", name: "Lounge", guildName: "Demo-Server" }, { id: "hB2", name: "Spiele", guildName: "Demo-Server" }] };
    await controls(signedIn);
    await click(getByRole("button", "Lounge auf Demo-Server beitreten"));
    expect(calls().at(-1)).toEqual({ method: "discord.action", args: { action: "join", id: "hA1" } });
    cleanup();
    fakeDeck.actions.run.mockClear();
    await controls({ ...signedIn, voice: { id: "hA1", name: "Lounge", voice_states: [] } });
    // In a call: no favourites to read, "leave" instead.
    expect(calls()).toEqual([]);
    await click(getByRole("button", "Gespräch verlassen"));
    expect(calls()).toEqual([{ method: "discord.action", args: { action: "leave" } }]);
  });

  it("say calmly when the favourites could not be read – never as „no favourites“ – and read them again on a tap", async () => {
    answers.favorites = undefined;
    await controls(signedIn);
    expect(document.querySelector(".discord-controls-join small")).toBeNull();
    const retry = getByRole("button", "Favoriten nicht geladen – erneut versuchen");
    answers.favorites = { channels: [{ id: "hA1", name: "Lounge", guildName: "Demo-Server" }] };
    const reads = () => calls().filter((c) => (c.args as { action: string }).action === "favorites").length;
    const before = reads();
    await click(retry);
    expect(reads()).toBe(before + 1);
    expect(getByRole("button", "Lounge auf Demo-Server beitreten")).not.toBeNull();
    expect(queryByRole("button", "Favoriten nicht geladen – erneut versuchen")).toBeNull();
  });

  it("take the flipped state back when the PC refused (the deck said why)", async () => {
    answers.mute = undefined;
    await controls(signedIn);
    await click(getByRole("button", "Mikro stumm"));
    expect(getByRole("button", "Mikro stumm").getAttribute("aria-pressed")).toBe("true");
    // The favourites are read quietly: a failure there never puts up a message.
    expect((fakeDeck.actions.run.mock.calls as Call[]).find(([, args]) => (args as { action: string }).action === "favorites")?.[2]).toEqual({ quiet: true });
  });

  it("show the switches in the device centre's preview but never send", async () => {
    setTransport({ kind: "preview", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "preview");
    await controls(signedIn);
    await click(getByRole("button", "Mikro stumm"));
    expect(calls()).toEqual([]);
  });

  it("hide the idle card's read-only microphone and sound lines once the buttons show them", () => {
    const rules = cssRules(readFileSync(join(__dirname, "discordControls.css"), "utf8"));
    const hide = rules.find((r) => r.selector.includes(".discord-idle-state"));
    expect(hide?.declarations).toContainEqual({ prop: "display", value: "none", important: false });
    expect(hide?.selector).toContain(".discord-controls");
  });

  it("name the right “Discord bedienen” for a refused button, then the voice channel's data area", () => {
    const state = (discordControl: boolean, scopes: string[]) => ({ tier: "control", name: "Demo-Pixel", discordControl, scopes } as unknown as LinkState);
    expect(commandWay("discord.action", state(false, ["discordVoice"]))).toEqual({ section: "rights", items: ["Discord bedienen"] });
    expect(commandWay("discord.action", state(true, []))).toEqual({ section: "scopes", items: ["Discord-Sprachkanal"] });
    expect(refusedText(state(false, ["discordVoice"]), commandWay("discord.action", state(false, ["discordVoice"]))))
      .toBe("Für dieses Gerät nicht freigegeben – am PC unter Geräte & Layouts → „Demo-Pixel“ → Rechte → Discord bedienen freigeben.");
  });

  it("give every button a finger's size, without Chromium-only styles (Safari on iPhone and iPad)", () => {
    const rules = cssRules(readFileSync(join(__dirname, "discordControls.css"), "utf8"));
    const button = rules.find((r) => r.selector === ".discord-controls button")?.declarations ?? [];
    expect(button).toEqual(expect.arrayContaining([{ prop: "min-height", value: "44px", important: false }, { prop: "min-width", value: "44px", important: false }]));
    expect(rules.flatMap((r) => r.declarations.map((d) => d.prop)).filter((p) => p.startsWith("-webkit-") || p.startsWith("-ms-"))).toEqual([]);
    // One row each, never wrapping or scrolling.
    const rows = rules.find((r) => r.selector.includes(".discord-controls-switches"))?.declarations ?? [];
    expect(rows).toEqual(expect.arrayContaining([{ prop: "flex-wrap", value: "nowrap", important: false }, { prop: "overflow", value: "hidden", important: false }]));
  });

  it("drop a narrow switch's visible name instead of leaving „…“, its name stays the button's name (fit FF2)", async () => {
    // At ~90 px a switch kept only "…" of „Mikro stumm“ (FIT report, request 3): below about 7 times its text size (about
    // 110 px at text 1.0) the switch shows its symbol alone. The favourites keep their names (the only thing telling them apart).
    await controls({ ...signedIn, voice: { id: "hA1", name: "Lounge", voice_states: [] } });
    const switches = [...document.querySelectorAll<HTMLButtonElement>(".discord-controls-switches > button")];
    expect(switches.map((b) => [b.getAttribute("aria-label"), b.getAttribute("title")])).toEqual([
      ["Mikro stumm", "Mikro stumm"], ["Ton aus", "Ton aus"], ["Gespräch verlassen", "Gespräch verlassen"]]);
    const rules = cssRules(readFileSync(join(__dirname, "discordControls.css"), "utf8"));
    // The measured row is the stretched slot (never content-sized: the switches' own width would follow their names), its
    // em the switches' text size; 7em per switch and 8 px between them.
    expect(rules.find((r) => r.selector === ".remote-call-controls:has( > .discord-controls)")?.declarations).toEqual([
      { prop: "container-type", value: "inline-size", important: false }, { prop: "font-size", value: "calc(14px * var(--font-scale, 1))", important: false }]);
    const hide = rules.filter((r) => r.declarations.some((d) => d.prop === "display" && d.value === "none") && r.selector.endsWith(" span"));
    expect(hide.map((r) => [r.context, r.selector])).toEqual([
      [["@container (width < 22em)"], ".discord-controls-switches:has( > :nth-child(3)) span"],
      [["@container (width < 15em)"], ".discord-controls-switches span"]]);
  });
});

describe("Discord in a call fits its card on a device (A3, E8)", () => {
  // happy-dom lays nothing out: the room's size is given here.
  const room = { width: 0, height: 0 };
  const saved: Record<string, PropertyDescriptor | undefined> = {};
  beforeAll(() => {
    for (const name of ["clientWidth", "clientHeight"]) saved[name] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get(this: HTMLElement) { return this.classList.contains("device-voice-room") ? room.width : 0; } });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get(this: HTMLElement) { return this.classList.contains("device-voice-room") ? room.height : 0; } });
  });
  afterAll(() => { for (const [name, descriptor] of Object.entries(saved)) if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor); });
  const people = (n: number) => Array.from({ length: n }, (_, i) => ({ user: { id: `p${i}`, username: `demo${i}`, global_name: `Demo ${String.fromCharCode(65 + i)}` } }) as never);
  const inCall = (n: number) => withDiscord({ ...signedIn, voice: { id: "c1", name: "Lounge", voice_states: people(n) } });
  const shown = () => document.querySelectorAll(".device-voice .voice-member").length;
  const more = () => document.querySelector<HTMLElement>(".device-voice-more");

  it("discordShowsPlusNWhenMembersDoNotFit", async () => {
    // Room for a few small avatars only: the rest is the bubble "+N", never a scrolling list.
    room.width = 160; room.height = 40;
    inCall(8);
    await onPhone("discord", "view", ["discordVoice"]);
    expect(shown()).toBeGreaterThan(0);
    expect(more()?.textContent).toBe(`+${8 - shown()}`);
    expect(shown() + Number(more()!.textContent!.slice(1))).toBe(8);
    // The bubble says who else is there.
    expect(more()?.getAttribute("aria-label")).toMatch(/^\d+ weitere im Sprachkanal: Demo /);
    cleanup();
    // A large room: everybody, no bubble.
    room.width = 600; room.height = 300;
    inCall(8);
    await onPhone("discord", "view", ["discordVoice"]);
    expect(shown()).toBe(8);
    expect(more()).toBeNull();
    // The sizes as reckoned: names only when they fit with everybody.
    expect(fitDeviceVoice(600, 300, 8, 1)).toMatchObject({ shown: 8, more: 0, names: true });
    expect(fitDeviceVoice(160, 40, 8, 1)).toMatchObject({ names: false });
    expect(fitDeviceVoice(160, 40, 8, 1).shown + fitDeviceVoice(160, 40, 8, 1).more).toBe(8);
    // No room for even one avatar: nothing drawn (the head still says how many are there).
    expect(fitDeviceVoice(300, 10, 4, 1)).toMatchObject({ shown: 0, more: 0 });
  });

  it("discordNeverScrollsOnPhone", async () => {
    room.width = 300; room.height = 120;
    inCall(4);
    await onPhone("discord", "view", ["discordVoice"]);
    const card = document.querySelector<HTMLElement>(".remote-discord")!;
    // Never the panel's three-row raster (".discord-panel.compact:has(>.discord-room)": 52px minmax(100px,1fr) 64px) or
    // its scrolling room.
    expect(card.classList.contains("discord-panel")).toBe(false);
    expect(card.querySelector(".discord-room")).toBeNull();
    // One head line: symbol, channel and "4 im Sprachkanal".
    const head = card.querySelector<HTMLElement>(".remote-call-head")!;
    expect(head.querySelector("svg")).not.toBeNull();
    expect(head.querySelector(".remote-call-name")?.textContent).toBe("Lounge");
    expect(head.querySelector(".remote-call-count")?.getAttribute("aria-label")).toBe("4 im Sprachkanal");
    // The phone page's rules for Discord: nothing scrolls, the head stays one line.
    const rules = cssRules(readFileSync(join(__dirname, "remote.css"), "utf8"));
    const discord = rules.filter((r) => /remote-discord|remote-call|device-voice|discord-idle/.test(r.selector));
    expect(discord.length).toBeGreaterThan(0);
    expect(discord.flatMap((r) => r.declarations.filter((d) => d.prop.startsWith("overflow") && /auto|scroll/.test(d.value)))).toEqual([]);
    expect(rules.find((r) => r.selector === ".remote-call-head")?.declarations).toContainEqual({ prop: "white-space", value: "nowrap", important: false });
    expect(rules.find((r) => r.selector === ".device-voice-room")?.declarations).toContainEqual({ prop: "overflow", value: "hidden", important: false });
  });

  it("keeps a slot for the device's Discord buttons in the call and outside it", async () => {
    room.width = 300; room.height = 120;
    inCall(2);
    await render(<RemoteLinkContext.Provider value={fakeLink("control", ["discordVoice"])}><DiscordCall controls={<button>Demo</button>} /></RemoteLinkContext.Provider>);
    expect(document.querySelector(".remote-call-controls button")?.textContent).toBe("Demo");
    cleanup();
    withDiscord(signedIn);
    await render(<DiscordIdle discord={signedIn} controls={<button>Demo</button>} />);
    expect(document.querySelector(".discord-idle .remote-call-controls button")?.textContent).toBe("Demo");
  });

  it("discordControlsStayAtTheSmallestLevel", () => {
    // The smallest level outside a call drops the read-only lines and the line under the name – never the device's
    // buttons (review fix 5).
    const rules = cssRules(readFileSync(join(__dirname, "remote.css"), "utf8"));
    const hiding = rules.filter((r) => r.selector.includes(".discord-idle") && r.declarations.some((d) => d.prop === "display" && d.value === "none"));
    expect(hiding.length).toBeGreaterThan(0);
    for (const rule of hiding) expect(rule.selector).not.toContain("remote-call-controls");
    const smallest = hiding.find((r) => r.selector.startsWith('.discord-idle[data-fit="who"]'))?.selector ?? "";
    expect(smallest).toContain(".discord-idle-state");
    expect(smallest).toContain(".discord-idle-who small");
    // Without a connection the line under the name ("Nicht verbunden") is the only sign of the outage left at that level:
    // it stays (review W-2, outages stay visible). Only the connected card drops it.
    for (const rule of hiding.filter((r) => r.selector.includes(".discord-idle-who small"))) expect(rule.selector).toContain("[data-ready]");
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
