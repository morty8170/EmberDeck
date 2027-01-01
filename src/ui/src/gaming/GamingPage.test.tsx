// The Gaming page on the PC: what stands there in every state, what each key does, that somebody who never set up Discord reads nothing about
// it, and that the saved choices keep their meaning. The DeckContext hooks read a fake; invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { demoSnapshot } from "../../showcase/demo-data";
import { forgetWayBackForTests } from "../discord/calls";
import { forgetOwnVoiceForTests } from "../discord/ownVoice";
import { forgetGuildsForTests } from "../discord/panelDiscord";
import { setLanguage } from "../i18n";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, click, getByRole, nameOf, queryByRole, render, settle } from "../test/dom";
import type { GamingStat, PageOptions, Snapshot } from "../types";
import { GamingPage } from "./GamingPage";
import { discordNotSetUp, lookingForDiscord } from "./keyRow";
const details = vi.hoisted(() => vi.fn());
vi.mock("../widgets/hardware/detailTarget", async (original) => ({ ...(await original<object>()), openHardwareDetail: details }));

const demo = { ...emptySnapshot, ...demoSnapshot(true) } as unknown as Snapshot;
const person = (id: string, name: string) => ({ nick: name, user: { id, username: name }, voice_state: { self_mute: false, self_deaf: false } });
const talking = { ready: true, message: null, user: { id: "1" }, voice: { id: "c1", name: "Testkanal", voice_states: [person("1", "Demo"), person("2", "Alex")] }, audio: { mute: false, deaf: false } };
const alone = { ...talking, voice: undefined }, replay = { mode: "always", asked: true, state: "running", holds: 60, memory: 0, since: 0 };
const capture = (more = {}) => ({ shots: "ok", clips: "ok", screens: [{ id: "s1", place: "only", number: 1, main: true, deck: false }], missing: [], replay: { ...replay, ...more }, game: true, busy: null, result: null, waiting: null, last: null, since: 1, count: 0 });
const opened = vi.fn();
let answers: Record<string, unknown>;
function pc(snapshot: Record<string, unknown> = {}, pages?: PageOptions, favorites: { id: string; name: string; guildId: string; guildName: string }[] = [{ id: "2001", name: "Spieleabend", guildId: "3001", guildName: "Testserver" }]) {
  fakeDeck.reset({ snapshot: { ...demo, discord: talking, discordSpeaking: [], capture: capture(), ...snapshot } as unknown as Snapshot });
  Object.assign(fakeDeck.profile.settings, { pages, discordFavorites: favorites });
  fakeDeck.actions.run.mockImplementation(async (method: string) => answers[method]);
}
const show = async () => { await render(<GamingPage onOpen={opened} />); await settle(); };
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([name]) => name === method).map(([, args]) => args);
/** The keys by their names: on most of them stands a symbol alone. */
const keys = () => [...document.querySelectorAll<HTMLElement>(".gm-key")].map((key) => key.title.split(" · ")[0]);
const note = () => document.querySelector(".gm-keynote")!.textContent;
const sent = (action: string) => calls("discord.action").filter((args) => (args as { action: string }).action === action);
const text = () => document.querySelector(".gaming-page")!.textContent!.replace(/\s/g, " ");

beforeEach(() => {
  opened.mockClear();
  details.mockClear();
  answers = { "games.library": [{ id: "steam:1", title: "Testspiel", source: "Steam", lastPlayed: 1 }, { id: "steam:2", title: "Zweites Spiel", source: "Steam", lastPlayed: null }],
    "games.owned": { ready: true, games: [{ id: "steam:1", title: "Testspiel", playtime: 2760 }] }, "steam.friends": { ready: true, friends: [] }, "discord.action": true, "audio.set": true, "games.launch": true };
  pc();
});
afterEach(() => { cleanup(); forgetGuildsForTests(); forgetOwnVoiceForTests(); forgetWayBackForTests(); vi.restoreAllMocks(); setLanguage("de"); });

describe("while a game runs", () => {
  it("in a call: the microphone first and the one that ends something last; all faces are one button to the Discord window", async () => {
    await show();
    expect(keys()).toEqual(["Mikro an", "Letzte 30 s", "Ton aus", "Verlassen"]);
    await click(document.querySelector<HTMLElement>(".gm-people")!);
    expect(opened).toHaveBeenCalledWith("discord");
    await click(getByRole("button", "Gespräch verlassen"));
    expect(sent("leave")).toHaveLength(1);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Gespräch „Testkanal“ verlassen.", expect.objectContaining({ label: "Wieder beitreten" }));
  });
  it("the values are as wide as their longest words and the keys have the rest, in every state", async () => {
    const wide = (name: string) => document.querySelector<HTMLElement>(".gaming-page")!.style.getPropertyValue(name).split(" ").filter(Boolean).map(parseFloat), sum = (all: number[]) => all.reduce((a, b) => a + b, 0);
    await show();
    // (Before it is measured the page is planned for 1252 × 693.)
    const cols = wide("--cols"), call = wide("--keys");
    expect([cols.length, call.length, new Set(call).size]).toEqual([3, 4, 1]);
    expect(sum(cols) + sum(call)).toBeGreaterThan(1252 * .8);
    // Full load, a hot part and more memory in use move nothing.
    cleanup(); pc({ sensors: demo.sensors.map((sensor) => (sensor.id.includes("load") ? { ...sensor, value: 100 } : sensor.id.includes("temperature") ? { ...sensor, value: 97 } : sensor)) });
    await show();
    expect([wide("--cols"), wide("--keys")]).toEqual([cols, call]);
    // Nor does the end of the call.
    cleanup(); pc({ discord: alone });
    await show();
    expect([wide("--cols"), wide("--keys").length]).toEqual([cols, 4]);
  });
  it.each([["never set up", { ready: false, message: discordNotSetUp }], ["not known yet", { ready: false, message: lookingForDiscord }], ["not there", undefined]])("says nothing about Discord: %s", async (_, discord) => {
    pc({ discord });
    await show();
    expect(keys()).toEqual(["Mikro an", "Letzte 30 s", "Screenshot"]);
    expect(text()).not.toMatch(/Discord|Gespräch|Sprachkanal/);
  });
  it("a Discord that was set up and does not answer has one calm key", async () => {
    pc({ discord: { ready: false, message: "Die lokale Discord-Verbindung ist momentan nicht erreichbar." } });
    await show();
    expect(keys().at(-1)).toBe("Discord");
    expect(nameOf(document.querySelector('.gm-key[data-tone="rest"]')!)).toContain("Nicht verbunden");
  });
  it("without a call: a screenshot and the first favourite; without a favourite the way to the channels", async () => {
    pc({ discord: alone });
    await show();
    expect(keys()).toEqual(["Mikro an", "Letzte 30 s", "Screenshot", "Spieleabend"]);
    await click(getByRole("button", "Spieleabend auf Testserver beitreten"));
    expect(sent("join")).toEqual([{ action: "join", id: "2001" }]);
    cleanup();
    pc({ discord: alone }, undefined, []);
    await show();
    await click(getByRole("button", /^Sprachkanal/));
    expect(opened).toHaveBeenCalledWith("discord");
  });
  it("the microphone claims nothing before its state is read", async () => {
    pc({ audio: undefined, discord: alone });
    await show();
    expect(nameOf(document.querySelector(".gm-key")!)).toMatch(/^Mikrofon.*Wird gelesen/);
    await click(document.querySelector<HTMLElement>(".gm-key")!);
    expect([calls("audio.set"), fakeDeck.actions.toast.mock.calls]).toEqual([[], []]);
  });
  it("graphics card, processor and memory say what is measured, and each opens its hardware details", async () => {
    await show();
    const said = [...document.querySelectorAll<HTMLElement>("button.gm-part")].map((part) => nameOf(part).replace(/\s/g, " "));
    expect(said).toEqual([expect.stringMatching(/^Grafikkarte: 97 %, 68 °C, Speicher 8,5 von 12 GB\. Details zeigen$/), expect.stringMatching(/^Prozessor: 41 %, 64 °C, \d,\d GHz\. Details zeigen$/), "RAM: 58 %, 18,6 von 32 GB. Details zeigen"]);
    for (const part of document.querySelectorAll<HTMLElement>("button.gm-part")) await click(part);
    expect(details.mock.calls).toEqual([[{ section: "gpu" }], [{ section: "cpu" }], [{ section: "ram" }]]);
  });
  it("marks a high temperature in words as well, and leaves out what the PC does not measure", async () => {
    const change = (id: RegExp, value: number | null) => demo.sensors.flatMap((sensor) => (!id.test(sensor.id) ? sensor : value === null ? [] : { ...sensor, value }));
    pc({ sensors: change(/^\/intelcpu\/0\/temperature/, 91) });
    await show();
    expect(nameOf(getByRole("button", /^Prozessor/))).toContain("91 °C, hohe Temperatur");
    expect([...document.querySelectorAll(".heat[data-hot]")].map((e) => [e.textContent!.replace(/\s/g, " "), e.querySelector("svg") !== null, e.getAttribute("title")])).toEqual([["91 °C, hohe Temperatur", true, "Ab 88 °C rot"]]);
    cleanup();
    pc({ sensors: change(/temperature|clock|vram/, null) });
    await show();
    expect([...document.querySelectorAll(".gm-part")].map((part) => part.textContent!.replace(/\s/g, " "))).toEqual(["Grafikkarte97%", "Prozessor41%", "RAM58%18,6 von 32 GB"]);
    cleanup();
    // Nothing of a part: it is not there, never an empty one.
    pc({ sensors: demo.sensors.filter(({ id }) => !/gpu/.test(id)) });
    await show();
    expect([...document.querySelectorAll(".gm-part h2")].map((e) => e.textContent)).toEqual(["Prozessor", "RAM"]);
  });
  it("has the 1 % low beside the frame rate, and no word about how good it is", async () => {
    await show();
    expect(document.querySelector(".gm-say")!.textContent!.replace(/\s/g, " ")).toBe("1 % Low 118");
    expect(text()).not.toMatch(/rund|unruhig|Stockt|Wenig|ausgelastet|Luft|Vollster|Kern/);
  });
  it("the line below the keys says whether one is heard, and for a moment what a tap did", async () => {
    await show();
    expect(note()).toBe("Mikro anfür alle Programme");
    await click(getByRole("button", "Mikro an, für alle Programme"));
    expect([note(), getByRole("button", /^Mikro stumm/).getAttribute("aria-pressed")]).toEqual(["Mikro stummfür alle Programme", "true"]);
    cleanup(); forgetOwnVoiceForTests();
    pc({ capture: { ...capture(), result: { key: "clip:30", at: Date.now(), error: "failed" } } });
    await show();
    expect(note()).toBe("Letzte 30 sHat nicht geklappt");
  });
  it("the call and a favourite channel have their server's logo, and without one their name alone", async () => {
    const icon = "data:image/png;base64,AAAA", logo = (at: string) => document.querySelector(`${at} .gm-logo`)?.getAttribute("src");
    pc({ discord: { ...talking, voice: { ...talking.voice, guild: { id: "3001", name: "Testserver", icon } } } });
    await show();
    expect([logo(".gm-call"), document.querySelector(".gm-call .gm-logo")!.getAttribute("alt")]).toEqual([icon, "Testserver"]);
    cleanup();
    pc();
    await show();
    expect([logo(".gm-call"), document.querySelector(".gm-call")!.textContent]).toEqual([undefined, "Testkanal"]);
    cleanup(); forgetGuildsForTests();
    pc({ discord: alone });
    answers["discord.action"] = { guilds: [{ id: "3001", name: "Testserver", icon }] };
    await show();
    expect(logo('.gm-key[title^="Spieleabend"]')).toBe(icon);
    cleanup(); forgetGuildsForTests();
    answers["discord.action"] = true;
    await show();
    const key = document.querySelector('.gm-key[title^="Spieleabend"]')!;
    expect([key.querySelector("img, svg"), key.textContent]).toEqual([null, "SpieleabendBeitreten"]);
  });
  it("without the permission: a button for it, and the graphics card's load as the large number and the line", async () => {
    pc({ fps: { value: null, needsPermission: true, status: null } });
    await show();
    expect(getByRole("button", "FPS freischalten")).toBeTruthy();
    expect(document.querySelector(".gm-number")!.textContent).toMatch(/%.*Grafikkarte/);
    expect(calls("hardware.history")[0]).toEqual({ group: "gpu" });
  });
  it("without a frame rate and without a value of the graphics card the processor is the number and the line, never an empty one", async () => {
    const sensors = demo.sensors.filter(({ group, name }) => !/gpu|grafik|graphics|radeon|geforce|arc/i.test(`${group} ${name}`)), number = () => document.querySelector(".gm-number")!.textContent;
    pc({ sensors, fps: { value: null, needsPermission: true, status: null } });
    await show();
    expect(number()).toMatch(/^\d+.*%.*Prozessor/);
    expect(calls("hardware.history").at(-1)).toEqual({ group: "cpu" });
    // Nothing of either: the graphics card's place, as before.
    cleanup();
    pc({ sensors: [], fps: { value: null, needsPermission: true, status: null } });
    await show();
    expect(number()).toMatch(/^–.*%.*Grafikkarte/);
  });
  it("the key for the last seconds stays quiet until it was used here: the PC keeps nothing for a page nobody uses", async () => {
    pc({ capture: capture({ holds: 15 }) });
    await show();
    expect(fakeDeck.actions.update).not.toHaveBeenCalled();
    await click(getByRole("button", /^Letzte 30 s/));
    expect(fakeDeck.profile.settings.pages?.gamingClip).toBe(true);
    expect([calls("capture.clip"), fakeDeck.actions.toast.mock.calls]).toEqual([[], []]);
  });
});

describe("without a game", () => {
  beforeEach(() => pc({ game: undefined }));
  it("the last one waits with how long it was played, and starts with one tap", async () => {
    await show();
    expect(document.querySelector(".gm-last")!.textContent).toMatch(/^Testspiel.*insgesamt 46 Stunden/);
    await click(getByRole("button", "Weiterspielen"));
    expect(calls("games.launch")).toEqual([{ id: "steam:1" }]);
  });
  it("measures nothing for a line nobody sees", async () => {
    await show();
    expect(calls("hardware.history")).toEqual([]);
  });
  it("an empty library says where games come from, and how to add one", async () => {
    answers["games.library"] = [];
    await show();
    expect(document.querySelector(".gm-last h1")!.textContent).toBe("Keine Spiele gefunden");
    expect(getByRole("button", "Spiel hinzufügen")).toBeTruthy();
  });
});

describe("the saved choices", () => {
  const values = async (gamingStats: GamingStat[], more: PageOptions = {}) => { cleanup(); pc({}, { gamingStats, ...more }); await show(); return { parts: [...document.querySelectorAll(".gm-part h2")].map((e) => e.textContent), small: document.querySelector(".gm-small")?.textContent?.replace(/\s/g, " ") ?? "" }; };
  it("a chosen value never disappears: it stands in its part or small below the name", async () => {
    expect((await values(["gpu", "gputemp"])).parts).toEqual(["Grafikkarte"]);
    expect((await values(["cputemp"])).parts).toEqual(["Prozessor"]);
    expect((await values(["ram"])).parts).toEqual(["RAM"]);
    // Who took the memory off does not get it back with its larger place.
    expect((await values(["fps", "cpu", "gpu"])).parts).toEqual(["Grafikkarte", "Prozessor"]);
    expect((await values(["fps", "ping", "frametime"])).small).toMatch(/^0,1 % Low \d+Ping .* msBildzeit .* ms$/);
  });
  it("the switches and the covers follow theirs", async () => {
    await values(["fps"], { gamingQuick: false });
    expect(queryByRole("button", "Nicht stören")).toBeNull();
    await values(["fps"], { gamingQuick: true });
    expect(getByRole("button", "Nicht stören")).toBeTruthy();
    cleanup();
    pc({ game: undefined }, { gamingLibrary: false });
    await show();
    expect(document.querySelectorAll(".gm-cover:not(.gm-all)")).toHaveLength(0);
  });
});
