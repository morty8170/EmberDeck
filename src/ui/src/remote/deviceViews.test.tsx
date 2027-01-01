// The automatic views on a phone or tablet: every card goes through the widget gate (OLED protection without the right
// "PC-Steuerung" a calm placeholder with the way to it,
// Discord read-only, the agents as status and counts, the calendar only with Home Assistant and Calendar), and no button
// on them sends a command a device may not use. The Discord view has the full mixer beside the call. The DeckContext hooks
// read a fake; invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act } from "react";
import { demoSnapshot } from "../../showcase/demo-data";
import { setLanguage } from "../i18n";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { appSet, MIC, OUT, sets, sheet, testAudio } from "../test/audioCard";
import { allByRole, cleanup, click, getByRole, key, nameOf, queryByRole, render, settle } from "../test/dom";
import type { RemoteTierName } from "../commands";
import { setTransport } from "../transport";
import type { HostRequest } from "../transportTypes";
import type { Mode, Snapshot } from "../types";
import { clearRefused, WidgetGateContext } from "../widgetContext";
import { forgetOwnVoiceForTests } from "../discord/ownVoice";
import { forgetPeopleForTests } from "../discord/people";
import { forgetSittingForTests } from "../discord/sitting";
import { forgetFavoritesForTests, forgetServersForTests } from "./deviceDiscord";
import { DeviceModePage } from "./DeviceViews";
import type { LinkState, RemoteLink } from "./remoteLink";
import { remoteKinds } from "./remoteSupport";
import { RemoteGate } from "./RemoteWidgets";
import { scopeNames, type Scope } from "./scopes";
import { RemoteLinkContext } from "./useLink";

const sent: HostRequest[] = [];
function link(scopes: readonly Scope[], tier?: RemoteTierName): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes, tier, secure: false,
    lastConnected: null, everOpen: true, attemptsFailed: 0, identify: null } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const show = (mode: Mode, scopes: readonly Scope[] = scopeNames, gamingHardware?: "bars" | "numbers" | "graph", tier?: RemoteTierName) => render(
  <RemoteLinkContext.Provider value={link(scopes, tier)}><WidgetGateContext.Provider value={RemoteGate}><DeviceModePage mode={mode} gamingHardware={gamingHardware} /></WidgetGateContext.Provider></RemoteLinkContext.Provider>);
/** Every command a live widget kind may send on a device (remoteSupport.ts). */
const allowed = new Set(remoteKinds().flatMap(([, entry]) => (entry.support === "live" ? entry.commands : [])));
// The showcase's invented state (music playing, audio devices and apps, sensors), cut down like a device's.
const snapshot = { ...emptySnapshot, ...demoSnapshot(false), codex: { status: "Bereit", sessions: [], sessionCount: 2, activeCount: 1, waitingCount: 0 },
  discord: { ready: true, voice: { id: "c1", name: "Testkanal", voice_states: [] } } } as unknown as Snapshot;

beforeEach(() => {
  sent.length = 0;
  fakeDeck.reset({ snapshot });
  clearRefused();
  setTransport({ kind: "socket", send: (m) => { sent.push(m); }, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); });

describe("automatic views on a device", () => {
  it("shows Gaming as one picture, with the load as the layout asks: numbers alone, a bar, the last minutes", async () => {
    const none = [0, 0, 0], one = [1, 1, 1];
    const parts = async (look?: "bars" | "numbers" | "graph") => { cleanup(); await show("gaming", scopeNames, look); await settle(); return [...document.querySelectorAll(".gm-device .gm-part")]; };
    fakeDeck.reset({ snapshot: { ...snapshot, game: { id: "steam:1", title: "Testspiel", source: "Steam", process: "testspiel" } } as unknown as Snapshot });
    for (const look of [undefined, "numbers"] as const) expect((await parts(look)).map((part) => part.querySelectorAll(".gm-bar, .gm-curve").length)).toEqual(none);
    expect((await parts("bars")).map((part) => part.querySelectorAll(".gm-bar").length)).toEqual(one);
    expect((await parts("graph")).map((part) => part.querySelectorAll(".gm-curve").length)).toEqual(one);
    expect(document.querySelector(".device-view-card")).toBeNull();
  });
  it("sends every card through the gate", async () => {
    await show("discord");
    expect(document.querySelector('[data-widget-kind="discord"] .dc-head')?.textContent).toContain("Testkanal");
    cleanup();
    await show("development");
    expect(document.querySelectorAll(".remote-agent")).toHaveLength(2);
    expect([...document.querySelectorAll(".dev-lane-name")].map((name) => name.textContent)).toEqual(["Codex", "Claude", "PC"]);
  });

  it("Development never names a task, a project or a folder, and sees the hardware only with its data area", async () => {
    const state = { ...snapshot, codex: { ...snapshot.codex, activeCount: 1 }, claude: { status: "Nicht installiert", installed: false, sessions: [], sessionCount: 0, activeCount: 0, waitingCount: 0 } } as unknown as Snapshot;
    fakeDeck.reset({ snapshot: state });
    // (More than a PC would send: whatever comes, a device shows times and states alone.)
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "agents.activity" ? { since: new Date(Date.now() - 7_200_000).toISOString(), spans: [
      { agent: "codex", state: "working", from: new Date(Date.now() - 1_440_000).toISOString(), to: null, session: "geheim-1", title: "Geheimer Titel" }] } : undefined));
    await show("development", ["agents"]);
    const page = document.querySelector(".device-view-development")!;
    expect(page.textContent).toContain("seit 24 Min");
    expect(page.innerHTML).not.toMatch(/geheim|Geheimer/);
    // Not set up: no card, no row, no way to set it up from here. No GitHub card on this device: no builds.
    expect([...document.querySelectorAll(".dev-lane-name")].map((name) => name.textContent)).toEqual(["Codex"]);
    expect([document.querySelectorAll(".remote-agent").length, page.textContent!.includes("Einrichten")]).toEqual([1, false]);
    expect(fakeDeck.actions.run.mock.calls.map(([method]) => method).filter((method) => /^(hardware|github|timer)\./.test(method as string))).toEqual([]);
  });

  it("offers no PC-only action and puts up no message on any view", async () => {
    let clicked = 0;
    // (The Gaming page's keys: gaming/DeviceGaming.test.tsx.)
    for (const mode of ["media", "development", "discord", "standby"] as const) {
      // (With every right: what a missing one does is said in the tests of each card and in deviceMedia.test.tsx.)
      await show(mode, scopeNames, undefined, "launch");
      for (const button of [...document.querySelectorAll<HTMLButtonElement>(".mode-page button, .one-thing button")]) { clicked++; await act(async () => { button.click(); }); }
      cleanup();
    }
    // Not an empty check: the views have controls (media, volume, microphone …) and they were all pressed.
    expect(clicked).toBeGreaterThan(3);
    const used = [...fakeDeck.actions.run.mock.calls.map(([method]) => method as string), ...sent.map((m) => m.method)];
    expect(used.length).toBeGreaterThan(0);
    // (Standby reads the running timers for its notifications card; starting one takes the timer's own card and right.)
    expect(used.filter((method) => method !== "init" && method !== "timer.read" && !allowed.has(method as never))).toEqual([]);
    expect(fakeDeck.actions.toast.mock.calls.map(([text]) => text)).toEqual([]);
  });
});

describe("the mixer of the Discord view on a device", () => {
  // User report: beside the call stood only the overall volume; Discord, the music and the game could not be set there.
  const audio = testAudio();
  const during = (sessions = audio.sessions) => fakeDeck.reset({ snapshot: { ...snapshot, audio: { ...audio, sessions } } as unknown as Snapshot });
  const mixer = () => document.querySelector<HTMLElement>('.discord-page [data-widget-kind="mixer"]')!;
  const sliders = (scope: ParentNode) => allByRole("slider", scope).map(nameOf);
  /** The room of the card on a tablet, as measured in a browser (happy-dom lays nothing out). */
  const room = (width: number, height: number) => {
    const box = (page: number, other: number) => function (this: HTMLElement) { return this.classList.contains("discord-page") ? page : other; };
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(box(1168, width));
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(box(760, height));
  };

  it.each([
    ["de", ["Ausgabe, Testgerät", "Testspiel Lautstärke", "Discord Lautstärke", "Firefox Lautstärke", "Spotify Lautstärke", "Mikrofon-Lautstärke"], "Discord stummschalten"],
    ["en", ["Output, Testgerät", "Testspiel volume", "Discord volume", "Firefox volume", "Spotify volume", "Microphone volume"], "Mute Discord"],
  ] as const)("has the overall volume, every running app and the microphone, each with its own mute (%s)", async (language, names, mute) => {
    setLanguage(language);
    during();
    room(351, 287);
    await show("discord");
    expect(sliders(mixer())).toEqual(names);
    expect(allByRole("button", mixer()).filter((b) => b.hasAttribute("aria-pressed"))).toHaveLength(names.length);
    expect(queryByRole("button", mute, mixer())).not.toBeNull();
    // The call keeps its own card.
    expect([...document.querySelectorAll<HTMLElement>(".discord-page .dp-call, .discord-page .dp-mix")].map((one) => one.dataset.widgetKind)).toEqual(["discord", "mixer"]);
    expect(document.querySelector('[data-widget-kind="discord"] .dc-head')?.textContent).toContain("Testkanal");
  });

  it("sets and mutes one app alone, the overall volume and the microphone", async () => {
    during();
    await show("discord");
    await key(getByRole("slider", "Discord Lautstärke", mixer()), "ArrowRight");
    await click(getByRole("button", "Spotify stummschalten", mixer()));
    await key(getByRole("slider", "Ausgabe, Testgerät", mixer()), "ArrowDown");
    await click(getByRole("button", "Mikro stummschalten", mixer()));
    expect(sets()).toEqual([
      appSet("hSESSIONCHAT00003", 0.91),
      appSet("hSESSIONMUSIK0002", { mute: true }),
      { deviceId: OUT, volume: 0.49 },
      { deviceId: MIC, mute: true },
    ]);
  });

  it("opens every channel with one tap where a small screen has no room for all", async () => {
    const more = Array.from({ length: 8 }, (_, i) => ({ ...audio.sessions[0], id: `hSESSIONMEHR0000${i}`, name: `Demo-App ${i + 1}`, title: `Demo-App ${i + 1}`, game: false }));
    during([...audio.sessions, ...more]);
    // A small phone held sideways in a browser.
    room(302, 218);
    await show("discord");
    const shown = sliders(mixer()).length;
    expect(shown).toBeGreaterThan(6);
    expect(shown).toBeLessThan(14);
    await click(getByRole("button", `${14 - shown} weitere anzeigen`, mixer()));
    const open = sheet("Audiomixer")!;
    expect(sliders(open)).toHaveLength(14);
    await click(getByRole("button", "Demo-App 8 stummschalten", open));
    expect(sets()).toEqual([appSet("hSESSIONMEHR00007", { mute: true })]);
  });

  it("shows the programs chosen on the device's own mixer card", async () => {
    const profile = defaultProfile();
    profile.layouts.standard[0].widgets = [{ ...newWidget("mixer", 0, 0), id: "own", config: { mixerHidden: ["Discord"] } }];
    fakeDeck.reset({ profile, snapshot: { ...snapshot, audio } as unknown as Snapshot });
    room(351, 287);
    await show("discord");
    expect(sliders(mixer())).toEqual(["Ausgabe, Testgerät", "Testspiel Lautstärke", "Firefox Lautstärke", "Spotify Lautstärke", "Mikrofon-Lautstärke"]);
  });

  it("only shows the levels with “Nur ansehen”: a touch says so and sends nothing", async () => {
    during();
    await show("discord", scopeNames, undefined, "view");
    const discord = getByRole("slider", "Discord Lautstärke", mixer());
    expect(discord.getAttribute("aria-valuenow")).toBe("90");
    expect(mixer().querySelectorAll(".mix-channel[data-readonly]")).toHaveLength(6);
    await key(discord, "ArrowDown");
    await click(getByRole("button", "Spotify stummschalten", mixer()));
    await click(getByRole("button", "Ausgabe stummschalten", mixer()));
    expect(sets()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Für dieses Gerät nicht freigegeben.");
    expect(discord.getAttribute("aria-valuenow")).toBe("90");
  });

  it("follows its own data area: without “Media” neither volumes nor what plays, and no empty frame – the call has the room", async () => {
    during();
    await show("discord", scopeNames.filter((scope) => scope !== "media"));
    expect([mixer(), document.querySelector('.discord-page :is(.dp-media, .dc-levels, .remote-placeholder)'), sliders(document.querySelector(".discord-page")!)]).toEqual([null, null, []]);
    expect(document.querySelector('[data-widget-kind="discord"] .dc-head')?.textContent).toContain("Testkanal");
  });
});

describe("the Discord page of a device", () => {
  const people = [["p0", "Demo"], ["p1", "Alex"]].map(([id, name]) => ({ user: { id, username: name.toLowerCase(), global_name: name }, voice_state: {} }));
  const user = { id: "p0", username: "demo", global_name: "Demo" }, inCall = { ready: true, user, audio: { mute: false, deaf: false }, voice: { id: "h1", name: "Testkanal", guild: { id: "s1", name: "Testserver", icon: null }, voice_states: people } };
  /** What the PC answers a device: the names of its favourites, no servers' ids. */
  const favorites = [{ id: "h1", name: "Testkanal", guildName: "Testserver" }, { id: "h2", name: "Werkbank", guildName: "Testserver" }];
  async function page(discord: unknown, { control = true, pc = false, scopes = scopeNames, refuses = () => false }: { control?: boolean; pc?: boolean; scopes?: readonly Scope[]; refuses?: () => boolean } = {}) {
    for (const forget of [forgetFavoritesForTests, forgetServersForTests, forgetSittingForTests, forgetOwnVoiceForTests, forgetPeopleForTests]) forget();
    fakeDeck.reset({ snapshot: { ...snapshot, audio: testAudio(), discord } as unknown as Snapshot });
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => refuses() ? undefined : method === "discord.members" ? { channels: { h2: { count: 1, people: [{ id: "x", name: "Kim" }] } } }
      : (args as { action?: string })?.action === "favorites" ? { channels: favorites } : (args as { action?: string })?.action === "servers" ? { guilds: [{ id: "s1", name: "Testserver", icon: null }], iconsPending: false } : true);
    const one = link(scopes, "control"), state = { ...one.get(), discordControl: control, pcControl: pc, sessionAt: 1 } as LinkState;
    await render(<RemoteLinkContext.Provider value={{ ...one, get: () => state }}><WidgetGateContext.Provider value={RemoteGate}><DeviceModePage mode="discord" /></WidgetGateContext.Provider></RemoteLinkContext.Provider>);
  }
  const labels = (scope = ".discord-page") => [...document.querySelectorAll<HTMLElement>(`${scope} button`)].map(nameOf);
  const methods = () => new Set(fakeDeck.actions.run.mock.calls.map(([method, args]) => `${method}${(args as { action?: string })?.action ? `:${(args as { action: string }).action}` : ""}`));

  it("is the PC's page: the people as faces, the channels with who is there, the keys – but no stream and no chat", async () => {
    await page(inCall);
    expect(document.querySelector(".dc-head small")?.textContent).toBe("Testserver, 2 im Kanal");
    expect(getByRole("button", "Werkbank auf Testserver beitreten").getAttribute("aria-description")).toBe("Kim");
    expect(labels()).toEqual(expect.arrayContaining(["Mikro stumm", "Ton aus", "Gespräch verlassen", "Alle Server", "Alex für dich stummschalten"]));
    expect(labels().filter((name) => /Stream|Nachrichten|Chat/.test(name))).toEqual([]);
    await click(getByRole("button", "Alex für dich stummschalten"));
    await click(getByRole("button", "Alle Server"));
    expect(document.querySelector('[role="dialog"] .widget-sheet-title')?.textContent).toBe("Testkanal");
    expect([...methods()].filter((one) => !/^(capture\.read|media\.\w+|discord\.(members|action:(favorites|servers|channels|userMute)))$/.test(one))).toEqual([]);
  });

  it("has „Nicht stören“ and a clip or screenshot beside the mixer on a tablet that may control the PC; a phone has no place for them and asks nothing", async () => {
    await page(inCall);
    expect([queryByRole("button", "Nicht stören"), methods().has("capture.read"), document.querySelector(".dp-quick")]).toEqual([null, false, null]);
    cleanup();
    await page(inCall, { pc: true });
    expect([!!queryByRole("button", "Nicht stören"), methods().has("capture.read")]).toEqual([true, true]);
    await click(getByRole("button", "Nicht stören"));
    expect(fakeDeck.actions.run.mock.calls.find(([method]) => method === "dnd.set")?.[1]).toMatchObject({ on: true });
    cleanup();
    const { innerWidth, innerHeight } = window;
    Object.assign(window, { innerWidth: 390, innerHeight: 844 });
    try {
      await page(inCall, { pc: true });
      expect([queryByRole("button", "Nicht stören"), methods().has("capture.read")]).toEqual([null, false]);
    } finally { Object.assign(window, { innerWidth, innerHeight }); }
  });

  it("only shows without “Discord bedienen”: no channels to go to, no leaving, and a touch says why", async () => {
    await page(inCall, { control: false });
    expect(document.querySelector(".dc-head strong")?.textContent).toBe("Testkanal");
    expect(labels().filter((name) => /beitreten|verlassen|Server|Kanäle/.test(name))).toEqual([]);
    await click(getByRole("button", "Alex für dich stummschalten"));
    await click(getByRole("button", "Mikro stumm"));
    expect([...methods()]).toEqual([]);
    expect(new Set(fakeDeck.actions.toast.mock.calls.map(([text]) => text))).toEqual(new Set(["Für dieses Gerät nicht freigegeben."]));
    cleanup();
    await page({ ready: true, user, audio: { mute: false, deaf: false } }, { control: false });
    expect(document.querySelector(".dc-calm")!.textContent).toContain("Tritt am PC in Discord einem Sprachkanal bei");
  });

  it("says what it could not read instead of an empty list, once, and asks again on a tap; the preview asks for nothing", async () => {
    const idle = { ready: true, user, audio: { mute: false, deaf: false } }, told = () => [...document.querySelectorAll('.discord-page [role="alert"] span')].map((e) => e.textContent);
    let answers = false;
    await page(idle, { refuses: () => !answers });
    expect(told()).toEqual(["Favoriten nicht geladen"]);
    expect([document.querySelector(".dp-tree"), document.querySelector(".discord-page")!.textContent!.includes("Noch keine Favoriten"), !!queryByRole("button", "Alle Server")]).toEqual([null, false, true]);
    answers = true;
    await click(getByRole("button", "Erneut versuchen"));
    expect([told(), !!document.querySelector(".dp-tree"), !!queryByRole("button", "Werkbank auf Testserver beitreten")]).toEqual([[], true, true]);
    cleanup();
    setTransport({ kind: "preview", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "preview");
    await page(idle);
    expect([...methods()].filter((one) => one.startsWith("discord"))).toEqual([]);
  });

  it("names the way in the place of the call without the data area “Discord-Sprachkanal”, and asks for nothing", async () => {
    await page(undefined, { scopes: scopeNames.filter((scope) => scope !== "discordVoice") });
    expect(document.querySelector('[data-widget-kind="discord"] .remote-placeholder')?.getAttribute("data-kind")).toBe("not-shared");
    expect(document.querySelector(".dc-stage, .dc-list, .dc-joins")).toBeNull();
    expect([...methods()].filter((one) => one.startsWith("discord"))).toEqual([]);
  });
});
