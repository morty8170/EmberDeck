// The Gaming page of a phone or tablet: what it shows with every right, what goes or closes without one and the way that is said, and what each
// key sends to the PC (the PC refuses a card it does not know: remote/deviceViewsOnPc.test.tsx). The DeckContext hooks read a fake; invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { demoSnapshot } from "../../showcase/demo-data";
import { forgetWayBackForTests } from "../discord/calls";
import { forgetOwnVoiceForTests } from "../discord/ownVoice";
import { setLanguage } from "../i18n";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle } from "../test/dom";
import { RemoteGate } from "../remote/RemoteWidgets";
import { commandWay, refusedText } from "../remote/grants";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { remoteKinds } from "../remote/remoteSupport";
import { scopeNames, type Scope } from "../remote/scopes";
import { RemoteLinkContext } from "../remote/useLink";
import { setTransport } from "../transport";
import type { HostRequest } from "../transportTypes";
import type { Snapshot } from "../types";
import { RefusalTextContext, WidgetGateContext } from "../widgetContext";
import { DeviceGaming } from "./DeviceGaming";
import { discordNotSetUp } from "./keyRow";

const every: Partial<LinkState> = { tier: "launch", pcActions: true, pcControl: true, discordControl: true, scopes: [...scopeNames] };
const state = (rights: Partial<LinkState>) => ({ role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, secure: false, name: "Testgerät", lastConnected: null, everOpen: true, attemptsFailed: 0, identify: null, sessionAt: 1, ...every, ...rights }) as LinkState;
const without = (...gone: Scope[]) => ({ scopes: scopeNames.filter((name) => !gone.includes(name)) });
async function show(rights: Partial<LinkState> = {}) {
  const now = state(rights), link = { transport: null as unknown as RemoteLink["transport"], get: () => now, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined } as RemoteLink;
  await render(<RemoteLinkContext.Provider value={link}><RefusalTextContext.Provider value={(method) => refusedText(now, commandWay(method, now))}><WidgetGateContext.Provider value={RemoteGate}><DeviceGaming /></WidgetGateContext.Provider></RefusalTextContext.Provider></RemoteLinkContext.Provider>);
  await settle();
}
const demo = { ...emptySnapshot, ...demoSnapshot(true) } as unknown as Snapshot;
const person = (id: string, name: string) => ({ nick: name, user: { id, username: name }, voice_state: { self_mute: false, self_deaf: false } });
const talking = { ready: true, message: null, user: { id: "1" }, voice: { id: "c1", name: "Testkanal", voice_states: [person("1", "Demo"), person("2", "Alex"), person("3", "Robin")] }, audio: { mute: false, deaf: false } };
const alone = { ...talking, voice: undefined };
const sent: HostRequest[] = [];
let answers: Record<string, unknown>;
function pc(snapshot: Record<string, unknown> = {}) {
  fakeDeck.reset({ snapshot: { ...demo, discord: talking, discordSpeaking: ["2"], ...snapshot } as unknown as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => typeof answers[method] === "function" ? (answers[method] as (args: unknown) => unknown)(args) : answers[method]);
}
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([name]) => name === method).map(([, args]) => args);
/** The keys by their names: on most of them stands a symbol alone. */
const keyName = (key: HTMLElement) => key.title.split(" · ")[0], keys = () => [...document.querySelectorAll<HTMLElement>(".gm-key")].map(keyName);
const locked = () => [...document.querySelectorAll<HTMLElement>(".gm-key[data-locked]")].length;
const said = () => fakeDeck.actions.toast.mock.calls.at(-1)?.[0];
const captures = { now: 1000, screens: { "screen:main": { place: "only", number: 1 } }, shots: "ok", clips: "ok", replay: { state: "running", holds: 60, since: 0, place: null, number: null }, locked: false };

beforeEach(() => {
  sent.length = 0;
  answers = { "games.library": [{ id: "steam:1", title: "Testspiel", source: "Steam", lastPlayed: 1 }, { id: "steam:2", title: "Zweites Spiel", source: "Steam", lastPlayed: null }], "discord.action": (args: { action: string }) => args.action === "favorites" ? { channels: [{ id: "h1", name: "Spieleabend", guildName: "Testserver" }] } : true,
    "capture.read": captures, "steam.friends": { ready: true, friends: [{ id: "f1", name: "Kestrel", game: "Zweites Spiel" }] }, "display.list": { monitors: [], oledActive: false, oledTarget: null }, "audio.set": true, "dnd.set": true };
  pc();
  setTransport({ kind: "socket", send: (message) => { sent.push(message); }, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");
});
afterEach(() => { cleanup(); forgetOwnVoiceForTests(); forgetWayBackForTests(); vi.restoreAllMocks(); setLanguage("de"); });

describe("with every right", () => {
  it("has the frame rate, the parts of the PC, the people and the four keys of a call", async () => {
    await show();
    expect(document.querySelector(".gm-mega")!.textContent).toBe(String(Math.round(demo.fps!.value!)));
    expect([...document.querySelectorAll(".gm-part h2")].map((e) => e.textContent)).toEqual(["Grafikkarte", "Prozessor", "RAM"]);
    expect(nameOf(document.querySelector(".gm-people")!)).toBe("Testkanal, 3 im Gespräch, Spricht: Alex. Gespräch öffnen");
    expect(keys()).toEqual(["Mikro an", "Letzte 30 s", "Ton aus", "Verlassen"]);
    expect([locked(), document.querySelector(".gm-closed")]).toEqual([0, null]);
  });
  it("a PC without a value of its graphics card shows the processor to a device that may not see its games, as number and as line", async () => {
    pc({ sensors: demo.sensors.filter(({ group, name }) => !/gpu|grafik|graphics|radeon|geforce|arc/i.test(`${group} ${name}`)) });
    await show(without("games"));
    expect(document.querySelector(".gm-number")!.textContent).toMatch(/^\d+.*%.*Prozessor/);
    expect(calls("hardware.history").at(-1)).toEqual({ group: "cpu" });
  });
  it("the memory opens its own details in a sheet", async () => {
    await show();
    await click(getByRole("button", /^RAM: 58/));
    await settle();
    expect(document.querySelector(".widget-sheet h2")!.textContent).toBe("Arbeitsspeicher");
  });
  it("without a call: a picture of the screen and the first favourite, joined with the PC's handle", async () => {
    pc({ discord: alone });
    await show();
    expect(keys()).toEqual(["Mikro an", "Letzte 30 s", "Screenshot", "Spieleabend"]);
    await click(getByRole("button", /^Spieleabend/));
    expect(calls("discord.action")).toContainEqual({ action: "join", id: "h1" });
  });
  it("says nothing at all about Discord where it was never set up", async () => {
    pc({ discord: { ready: false, message: discordNotSetUp } });
    await show();
    expect(keys()).toEqual(["Mikro an", "Letzte 30 s", "Screenshot"]);
    expect(document.querySelector(".gaming-page")!.textContent).not.toMatch(/Discord|Gespräch/);
  });
  it("the microphone is the one of Windows, for every program, and a tap undoes what keeps the person silent", async () => {
    await show();
    await click(getByRole("button", /^Mikro an/));
    expect(calls("audio.set")).toHaveLength(1);
    expect(calls("audio.set")[0]).toMatchObject({ mute: true });
    expect(keys()[0]).toBe("Mikro stumm");
    cleanup();
    forgetOwnVoiceForTests();
    // Only Discord mutes: the key says so, and the tap is Discord's.
    pc({ discord: { ...talking, audio: { mute: true, deaf: false } } });
    await show();
    await click(getByRole("button", "Mikro stumm, nur in Discord"));
    expect([calls("audio.set"), calls("discord.action").filter((args) => (args as { action: string }).action === "mute")]).toEqual([[], [{ action: "mute" }]]);
  });
  it("without a game the last one waits with its cover, and who of the friends plays one of the others", async () => {
    pc({ game: null });
    await show();
    expect(document.querySelector(".gm-last h1")!.textContent).toBe("Testspiel");
    expect(document.querySelector(".gm-last")!.textContent).not.toMatch(/Stunden/);
    expect(getByRole("button", "Zweites Spiel starten, Kestrel spielt")).toBeTruthy();
    expect(calls("steam.friends")[0]).toEqual({ widget: "view-friends" });
    await click(getByRole("button", "Weiterspielen"));
    expect(sent.filter(({ method }) => method === "games.launch").map(({ args }) => args)).toEqual([{ id: "steam:1" }]);
  });
  it("a tablet switches “Nicht stören” and the OLED protection of the PC, the latter only where a screen can be covered", async () => {
    const displays = (target: string | null) => ({ monitors: [{ id: "h1", label: "Monitor 1", primary: true, panel: true }, { id: "h2", label: "Monitor 2", primary: false, panel: false }], oledActive: false, oledTarget: target });
    Object.assign(answers, { "display.list": displays("h2"), "oled.toggle": true });
    await show();
    await click(getByRole("button", "Nicht stören"));
    await click(getByRole("button", "OLED-Schutz, Monitor 2"));
    expect([calls("dnd.set"), calls("oled.toggle")]).toEqual([[{ widget: "view-dnd", on: true }], [{ widget: "view-oled" }]]);
    expect(fakeDeck.actions.worked).toHaveBeenCalledWith("OLED-Schutz am PC eingeschaltet.");
    cleanup();
    answers["display.list"] = displays(null);
    await show();
    expect(queryByRole("button", /^OLED-Schutz/)).toBeNull();
    cleanup();
    await show({ pcControl: false });
    expect(queryByRole("button", "Nicht stören")).toBeNull();
  });
  it("never asks for the wide picture, the playtime or a picture of a capture", async () => {
    for (const game of [demo.game, null]) { pc({ game }); await show(); cleanup(); }
    for (const method of ["games.hero", "games.owned", "capture.list", "capture.thumb"]) expect(calls(method)).toEqual([]);
  });
  it("only sends what a card of a device may send", async () => {
    const allowed = new Set<string>(remoteKinds(true).flatMap(([, entry]) => (entry.support === "live" ? entry.commands : [])));
    for (const game of [demo.game, null]) { pc({ game }); await show(); for (const button of allByRole("button")) await click(button); cleanup(); }
    const used = [...new Set([...fakeDeck.actions.run.mock.calls.map(([method]) => method as string), ...sent.map(({ method }) => method)])];
    expect(used.length).toBeGreaterThan(5);
    expect(used.filter((method) => method !== "init" && !allowed.has(method))).toEqual([]);
  });
});

describe("without a right", () => {
  it("“Nur ansehen”: every key stays, closed, and a tap says where to allow it instead of sending anything", async () => {
    await show({ tier: "view" });
    expect(locked()).toBe(4);
    for (const key of [...document.querySelectorAll<HTMLElement>(".gm-key")]) { expect(nameOf(key)).toContain("Nicht freigegeben"); fakeDeck.actions.toast.mockClear(); await click(key); expect(said(), keyName(key)).toBeTruthy(); }
    expect([calls("audio.set"), calls("capture.clip"), calls("discord.action")]).toEqual([[], [], []]);
  });
  it("without “PC-Steuerung” only the captures are closed", async () => {
    await show({ pcControl: false });
    expect([...document.querySelectorAll<HTMLElement>(".gm-key[data-locked]")].map(keyName)).toEqual(["Letzte 30 s"]);
    await click(getByRole("button", /^Letzte 30 s/));
    expect(said()).toContain("PC-Steuerung");
    expect(calls("capture.read")).toEqual([]);
  });
  it("without “Discord bedienen” the sound and leaving are closed, the microphone of Windows is not", async () => {
    await show({ discordControl: false });
    expect([...document.querySelectorAll<HTMLElement>(".gm-key[data-locked]")].map(keyName)).toEqual(["Ton aus", "Verlassen"]);
    await click(getByRole("button", "Gespräch verlassen, Nicht freigegeben"));
    expect(said()).toContain("Discord bedienen");
    expect(calls("discord.action")).toEqual([]);
  });
  it("without the data area “Discord-Sprachkanal” there is nothing about a call", async () => {
    await show(without("discordVoice"));
    expect(document.querySelector(".gm-people")).toBeNull();
    expect(keys()).toEqual(["Mikro an", "Letzte 30 s", "Screenshot"]);
  });
  it("without “Medien” the microphone has no key, but in a call it still says when Discord mutes it", async () => {
    pc({ discord: alone, audio: undefined });
    await show(without("media"));
    expect(keys()).not.toContain("Mikro an");
    cleanup();
    pc({ audio: undefined, discord: { ...talking, audio: { mute: true, deaf: false } } });
    await show(without("media"));
    expect(keys()[0]).toBe("Mikro stumm");
    cleanup();
    // Nothing known about Windows: no claim that the person is heard.
    pc({ audio: undefined });
    await show(without("media"));
    expect(keys()[0]).toBe("Mikrofon");
  });
  it("without “System” the values and the line go, without “Spiele” the game and its frame rate; one line says so, and a tap where it is allowed", async () => {
    await show(without("system"));
    expect([document.querySelectorAll(".gm-part").length, calls("hardware.history")]).toEqual([0, []]);
    await click(getByRole("button", /^System: nicht freigegeben/));
    expect(said()).toContain("System");
    cleanup();
    pc({ game: null, fps: null });
    await show(without("games"));
    expect(document.querySelector(".gaming-page")!.textContent).not.toContain(demo.game!.title);
    expect(document.querySelectorAll(".gm-part")).toHaveLength(3);
    expect(getByRole("button", /^Spiele: nicht freigegeben/)).toBeTruthy();
    expect(calls("games.library")).toEqual([]);
    // The line is the graphics card's, as the large number: the frame rate's needs both data areas.
    expect(calls("hardware.history").map((args) => (args as { group: string }).group)).not.toContain("fps");
    expect(calls("hardware.history")[0]).toEqual({ group: "gpu" });
  });
  it("without “Programme und Shortcuts starten” the last game stays to look at, and the key says the way", async () => {
    pc({ game: null });
    await show({ tier: "control" });
    await click(getByRole("button", "Weiterspielen"));
    expect(said()).toBeTruthy();
    expect(sent.filter(({ method }) => method === "games.launch")).toEqual([]);
  });
  it("without “Steam-Freunde” the covers say when a game was played", async () => {
    pc({ game: null });
    await show(without("friends"));
    expect(calls("steam.friends")).toEqual([]);
    expect(queryByRole("button", /Kestrel/)).toBeNull();
  });
});
