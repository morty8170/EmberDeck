// The Discord page of the PC (discord/PanelPage.tsx, DiscordPage.tsx): the people of a call as faces that a tap mutes, the channels with
// who sits in them, the chat, the large microphone key and leaving, and outside a call or without a connection what one can do
// instead – never a guess about who is where. Without the chat the mixer stands there: a fader and a mute button for the output,
// every running app and the microphone, "+N" opens the large mixer; below it what plays and two keys. happy-dom lays nothing out, so
// the page's and the mixer's sizes are given here. The same page on a phone or tablet: remote/deviceViews.test.tsx. Invented devices,
// apps and people.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { forgetWayBackForTests } from "./discord/calls";
import { forgetOwnVoiceForTests } from "./discord/ownVoice";
import { forgetGuildsForTests } from "./discord/panelDiscord";
import { forgetPeopleForTests } from "./discord/people";
import { forgetSittingForTests } from "./discord/sitting";
import { forgetTextChannelForTests } from "./DiscordText";
import { setLanguage } from "./i18n";
import { ModePage } from "./ModePages";
import { emptySnapshot } from "./snapshotStore";
import { defaultProfile, newWidget } from "./profile";
import { appSet, MIC, sets, testAudio } from "./test/audioCard";
import { allByRole, cleanup, click, getByRole, key, nameOf, queryByRole, render } from "./test/dom";
import { fakeDeck } from "./test/fakeDeck";
import { asRole } from "./test/roles";
import type { DiscordRoom, DiscordState, DiscordVoiceMember, Snapshot } from "./types";

const onOpen = vi.fn();
const mixer = () => document.querySelector<HTMLElement>(".dp-mix")!;
const faders = () => allByRole("slider", mixer()).map(nameOf);
/** Every box is `width` px wide, but the page itself is that of a PC (1280 × 800), or as large as `size` says. */
function sized(width: number, size: readonly [number, number] = [1256, 712]) {
  const box = (at: 0 | 1, other: number) => function (this: HTMLElement) { return this.classList.contains("discord-page") ? size[at] : other; };
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(box(0, width));
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(box(1, 240));
}
/** The page with `width` px for the mixer's channels. */
async function page(width: number, audio = testAudio()) {
  fakeDeck.reset({ snapshot: { ...emptySnapshot, audio, discord: { ready: true } } as unknown as Snapshot });
  sized(width);
  await render(<div className="app"><ModePage mode="discord" onOpen={onOpen} /></div>);
}

beforeEach(() => { localStorage.clear(); onOpen.mockReset(); asRole("panel"); for (const forget of [forgetWayBackForTests, forgetOwnVoiceForTests, forgetGuildsForTests, forgetPeopleForTests, forgetSittingForTests, forgetTextChannelForTests]) forget(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); setLanguage("de"); });

describe("the mixer on the PC's Discord page", () => {
  it("sets and mutes every running app on its own, beside the overall volume and the microphone", async () => {
    // 1280 × 720.
    await page(514);
    expect(faders()).toEqual(["Ausgabe, Testgerät", "Testspiel Lautstärke", "Discord Lautstärke", "Firefox Lautstärke", "Spotify Lautstärke", "Mikrofon-Lautstärke"]);
    await key(getByRole("slider", "Discord Lautstärke", mixer()), "ArrowUp");
    await click(getByRole("button", "Spotify stummschalten", mixer()));
    await click(getByRole("button", "Mikro stummschalten", mixer()));
    expect(sets()).toEqual([
      appSet("hSESSIONCHAT00003", 0.91),
      appSet("hSESSIONMUSIK0002", { mute: true }),
      { deviceId: MIC, mute: true },
    ]);
  });

  it("opens the large mixer from “+N” where not every channel fits", async () => {
    // 800 × 480.
    await page(274);
    expect(faders()).toEqual(["Ausgabe, Testgerät", "Testspiel Lautstärke", "Mikrofon-Lautstärke"]);
    await click(getByRole("button", "3 weitere im Mixer öffnen", mixer()));
    expect(onOpen).toHaveBeenCalledWith("audio");
  });

  it("shows the programs chosen on the mixer card", async () => {
    await page(514);
    const profile = defaultProfile();
    profile.layouts.standard[0].widgets = [{ ...newWidget("mixer", 0, 0), config: { mixerHidden: ["Discord", "Firefox"] } }];
    fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, audio: testAudio(), discord: { ready: true } } as unknown as Snapshot });
    await render(<div className="app"><ModePage mode="discord" onOpen={onOpen} /></div>);
    expect(faders()).toEqual(["Ausgabe, Testgerät", "Testspiel Lautstärke", "Spotify Lautstärke", "Mikrofon-Lautstärke"]);
  });

  it("keeps a muted channel out of the page's rule for calm lines of text (“.mode-card .muted”), which once laid it out as a line", async () => {
    const audio = testAudio();
    audio.devices[0].mute = audio.sessions[3].mute = true;
    await page(514, audio);
    const muted = [...document.querySelectorAll(".discord-page .fader[data-muted]")];
    expect(muted.map((el) => [...el.classList].find((name) => /^kind-|^volume-/.test(name)))).toEqual(["kind-output", "kind-app"]);
    expect(muted.every((el) => el.querySelector(".fader-name") && !el.matches(".muted") && !el.querySelector(".muted"))).toBe(true);
  });
});

describe("the PC's Discord page", () => {
  const guild = { id: "2001", name: "Spieleabend", icon: null };
  const user = { id: "u-self", username: "demo", global_name: "Demo" };
  const member = (id: string, name: string, state: DiscordVoiceMember["voice_state"] = {}, more: Partial<DiscordVoiceMember> = {}) => ({ user: { id, username: name.toLowerCase(), global_name: name }, voice_state: state, ...more }) as DiscordVoiceMember;
  const people = [member("u-self", "Demo"), member("u-2", "Alex"), member("u-3", "Bea", { suppress: true })];
  const idle: DiscordState = { ready: true, user, audio: { mute: false, deaf: false } };
  const call = (members = people, more = {}): DiscordState => ({ ...idle, voice: { id: "1001", name: "Lobby", guild_id: "2001", guild, voice_states: members, ...more } });
  const favorites = [{ id: "1001", name: "Lobby", guildId: "2001", guildName: "Spieleabend" }, { id: "1002", name: "Werkbank", guildId: "2002", guildName: "Werkstatt" }, { id: "1003", name: "Lesesaal", guildId: "2002", guildName: "Werkstatt" }];
  const sits = (...names: string[]): DiscordRoom => ({ count: names.length, people: names.map((name) => ({ id: name, name })) }) as unknown as DiscordRoom;
  /** What Discord tells about the channels: nobody in one, somebody in another, nothing about a third. */
  let rooms: Record<string, DiscordRoom | null> = {}, refused = false;
  const asked = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "discord.action").map(([, args]) => args as { action: string }).filter(({ action }) => action !== "servers" && action !== "channels");
  async function show(discord: DiscordState | undefined, settings: Partial<ReturnType<typeof defaultProfile>["settings"]> = {}, all?: () => Promise<unknown>) {
    const profile = defaultProfile();
    Object.assign(profile.settings, { discordFavorites: favorites }, settings);
    fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, audio: testAudio(), discord, discordSpeaking: ["u-2"] } as unknown as Snapshot });
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
      if (method === "discord.members") return { channels: Object.fromEntries((args as { ids: string[] }).ids.map((id) => [id, rooms[id] ?? null])) };
      const { action } = (args ?? {}) as { action?: string };
      if (refused && (action === "servers" || action === "channels")) return undefined;
      if (action === "channels" && all) return all();
      if (action === "channels") return { channels: [{ id: "1001", name: "Lobby", type: 2 }, { id: "1004", name: "Werkraum", type: 2 }, { id: "1", name: "regeln", type: 0 }] };
      return action === "servers" ? { guilds: [{ id: "2001", name: "Spieleabend", icon: null }, { id: "2002", name: "Werkstatt", icon: null }], iconsPending: false } : action === "textFavorites" ? undefined : true;
    });
    await render(<div className="app"><ModePage mode="discord" onOpen={onOpen} /></div>);
  }
  const text = (selector: string) => [...document.querySelectorAll(selector)].map((e) => e.textContent);
  beforeEach(() => { refused = false; rooms = { 1002: sits("Kim", "Noa"), 1003: sits() }; });

  it("shows everybody of the call as a face, you as your microphone, says who speaks and who is muted, and a tap mutes somebody for you", async () => {
    await show(call());
    expect(document.querySelector(".dc-head strong")?.textContent).toBe("Lobby");
    expect(document.querySelector(".dc-head small")?.textContent).toBe("Spieleabend, 3 im Kanal");
    // (A listener on a stage has no microphone there either.)
    const people = () => text(".dc-stage .dc-person-words");
    expect(people()).toEqual(["DuMikro an", "Alexspricht", "BeaMikro aus"]);
    await click(getByRole("button", "Bea für dich stummschalten"));
    expect([people()[2], getByRole("button", "Bea für dich stummschalten").getAttribute("aria-pressed")]).toEqual(["Beafür dich stumm", "true"]);
    await click(getByRole("button", "Bea für dich stummschalten"));
    expect(people()[2]).toBe("BeaMikro aus");
    await click(getByRole("button", "Mikro stumm – Demo (du)"));
    expect(asked()).toEqual([{ action: "userMute", id: "u-3", mute: true }, { action: "userMute", id: "u-3", mute: false }, { action: "mute" }]);
    // Nobody has a volume of their own any more.
    expect(document.querySelector('.dc-stage [role="slider"]')).toBeNull();
  });

  it("keeps what was tapped while Discord still says how it was, and takes it back at once when Discord refuses", async () => {
    vi.useFakeTimers();
    const muted = () => getByRole("button", "Alex für dich stummschalten").getAttribute("aria-pressed"), push = (mute: boolean) => act(async () => { fakeDeck.actions.patchSnapshot({ discord: call([people[0], { ...people[1], mute }, people[2]]) }); });
    await show(call());
    // Two quick taps: Discord tells the first one while the second already counts. Nothing flickers.
    await click(getByRole("button", "Alex für dich stummschalten"));
    await click(getByRole("button", "Alex für dich stummschalten"));
    expect(muted()).toBe("false");
    await push(true);
    expect(muted()).toBe("false");
    await push(false);
    expect(muted()).toBe("false");
    await click(getByRole("button", "Alex für dich stummschalten"));
    await push(false);
    expect(muted()).toBe("true");
    await push(true);
    await act(async () => { vi.advanceTimersByTime(1600); });
    expect(muted()).toBe("true");
    // Discord never said so: after a moment it is as Discord has it.
    await click(getByRole("button", "Alex für dich stummschalten"));
    expect(muted()).toBe("false");
    await act(async () => { vi.advanceTimersByTime(1600); });
    expect(muted()).toBe("true");
    fakeDeck.actions.run.mockResolvedValue(undefined);
    await click(getByRole("button", "Alex für dich stummschalten"));
    expect(muted()).toBe("true");
  });

  it("draws only the person and their line in the list again when somebody else speaks", async () => {
    await show(call());
    const changed: string[] = [], observer = new MutationObserver((records) => { for (const { type, target } of records) { const e = target instanceof Element ? target : target.parentElement!; changed.push(`${type} ${e.closest(".dc-person, .dc-sits") ? "person" : e.className}`); } });
    observer.observe(document.querySelector(".discord-page")!, { subtree: true, childList: true, attributes: true, characterData: true });
    await act(async () => { fakeDeck.actions.patchSnapshot({ discordSpeaking: ["u-3"] }); });
    await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
    observer.disconnect();
    expect(changed.length).toBeGreaterThan(0);
    expect(changed.filter((one) => !one.endsWith(" person"))).toEqual([]);
  });

  /** The channels in the list, each with what stands beside and below it. */
  const channels = () => [...document.querySelectorAll(".dc-tree-channel")].map((one) => [...one.querySelectorAll(".dc-tree-line > :is(strong, em), .dc-sits > span:not(.dc-face)")].map((e) => e.textContent).join(" "));
  it("has all channels of the call's server with who sits in them, then the favourites of other servers, and a tap goes there", async () => {
    rooms = { 1002: sits("Kim", "Noa"), 1003: null, 1004: sits() };
    await show(call());
    expect(text(".dc-tree-name")).toEqual(["Spieleabend", "Werkstatt"]);
    // (Voice channels only. Where Discord says nothing it offers to change; that nobody is there is said only to who asks.)
    expect(channels()).toEqual(["Lobby Du Alex Bea", "Werkraum", "Werkbank Kim Noa", "Lesesaal Wechseln"]);
    const row = (name: string) => getByRole("button", new RegExp(`^${name} auf`));
    expect([row("Werkbank"), row("Werkraum"), row("Lesesaal")].map((one) => one.getAttribute("aria-description"))).toEqual(["Kim und Noa", "Gerade niemand da", null]);
    // The channel one is in is marked and leads nowhere.
    expect([queryByRole("button", /^Lobby auf/), document.querySelector(".dc-tree-channel[data-connected]")?.textContent]).toEqual([null, expect.stringContaining("Lobby")]);
    await click(row("Werkraum"));
    expect(asked()).toEqual([{ action: "join", id: "1004" }]);
  });

  it("has every channel of a large server to join, and calls none empty that nobody has asked about yet", async () => {
    const answer = async () => ({ channels: Array.from({ length: 20 }, (_, i) => ({ id: i ? String(3000 + i) : "1001", name: i ? `Raum ${i}` : "Lobby", type: 2 })) });
    rooms = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [String(3000 + i), i === 1 ? sits("Kim") : sits()]));
    await show(call(), {}, answer);
    const row = (name: string) => getByRole("button", new RegExp(`^${name} auf`)), says = (name: string) => [row(name).getAttribute("aria-description"), row(name).querySelector("em")?.textContent ?? null];
    expect(channels().length).toBe(22);
    expect([says("Raum 1"), says("Raum 2"), says("Raum 19")]).toEqual([["Kim", null], ["Gerade niemand da", null], [null, "Wechseln"]]);
    await click(row("Raum 19"));
    expect(asked()).toEqual([{ action: "join", id: "3019" }]);
  });

  it("asks at most twelve channels for their people, and never the own one", async () => {
    await show(call());
    const ids = fakeDeck.actions.run.mock.calls.filter(([method]) => method === "discord.members").flatMap(([, args]) => (args as { ids: string[] }).ids);
    expect([new Set(ids).size <= 12, ids.includes("1001"), ids.slice(0, 3)]).toEqual([true, false, ["1002", "1003", "1004"]].map((one, i) => i === 2 ? expect.arrayContaining(["1002", "1003"]) : one));
  });

  it("outside a call says so and has large tiles to join, and no guess where Discord tells nothing", async () => {
    await show(idle);
    expect(text(".dc-lobby-head")).toEqual(["Du bist in keinem GesprächTippe auf einen Kanal, um beizutreten."]);
    expect([...document.querySelectorAll(".dc-join")].map((one) => [one.getAttribute("aria-label"), one.getAttribute("aria-description"), one.querySelectorAll(".dc-face").length])).toEqual([["Lobby auf Spieleabend beitreten", null, 0], ["Werkbank auf Werkstatt beitreten", "Kim und Noa", 2], ["Lesesaal auf Werkstatt beitreten", "Gerade niemand da", 0]]);
    expect(queryByRole("button", "Gespräch verlassen")).toBeNull();
    await click(document.querySelector(".dc-join")!);
    expect(asked()).toEqual([{ action: "join", id: "1001" }]);
    cleanup(); forgetSittingForTests();
    rooms = {};
    await show(idle);
    expect(document.querySelector(".discord-page")!.textContent).not.toMatch(/niemand|leer/);
    expect(text(".dc-join em")).toEqual(["Beitreten", "Beitreten", "Beitreten"]);
  });

  it("says below the channels when Discord did not name those of the server, and asks again on a tap", async () => {
    refused = true;
    await show(call());
    expect(channels().map((one) => one.split(" ")[0])).toEqual(["Lobby", "Werkbank", "Lesesaal"]);
    expect(document.querySelector(".dp-tree")!.textContent).toContain("Discord hat die Kanäle gerade nicht geliefert.");
    refused = false;
    await click(getByRole("button", "Erneut versuchen"));
    expect(channels().map((one) => one.split(" ")[0])).toEqual(["Lobby", "Werkraum", "Werkbank", "Lesesaal"]);
  });

  it("has a tab for each part on a narrow screen and for the channels and the chat on a low one, and all beside each other else", async () => {
    const at = async (width: number, height: number, settings = {}) => {
      cleanup(); sized(300, [width, height]); await show(call(), settings);
      return [document.querySelector<HTMLElement>(".discord-page")!.dataset.form, text('[role="tab"]'), ["call", "tree", "mix", "media", "chat"].filter((part) => document.querySelector(`.dp-${part}`))];
    };
    expect(await at(1256, 712)).toEqual(["wide", [], ["call", "tree", "mix", "media"]]);
    expect(await at(1256, 712, { discordText: true })).toEqual(["wide", [], ["call", "tree", "chat"]]);
    expect(await at(776, 1190, { discordText: true })).toEqual(["tall", [], ["call", "tree", "chat"]]);
    expect(await at(776, 392)).toEqual(["low", ["Kanäle2", "Chat"], ["call", "tree"]]);
    expect(await at(456, 712)).toEqual(["phone", ["Gespräch", "Kanäle2", "Chat"], ["call"]]);
    await click(getByRole("tab", /^Kanäle/));
    expect([document.querySelector(".dp-call"), !!document.querySelector(".dp-tree")]).toEqual([null, true]);
    // The keys stay whatever shows.
    expect(getByRole("button", "Mikro stumm")).not.toBeNull();
    expect(await at(456, 1830)).toEqual(["long", [], ["call", "tree", "mix", "media"]]);
  });

  it("has the programs lying below the faces only where the mixer is not on the page: the most important first, the output last", async () => {
    const lying = () => allByRole("slider", document.querySelector<HTMLElement>(".dc-levels") ?? document.createElement("div")).map(nameOf);
    sized(590); await show(call(), { discordText: true });
    expect(lying()).toEqual(["Testspiel Lautstärke", "Discord Lautstärke", "Firefox Lautstärke", "Ausgabe, Testgerät"]);
    cleanup(); await show(call());
    expect(lying()).toEqual([]);
  });

  it("switches the chat on in the mixer's line, and has „Nicht stören“ beside it", async () => {
    await show(call());
    expect(document.querySelector(".dp-quick")!.textContent).toBe("Nicht störenNicht stören");
    await click(getByRole("button", "Nicht stören"));
    expect([fakeDeck.profile.settings.dnd, getByRole("button", "Nicht stören").getAttribute("aria-pressed")]).toEqual([true, "true"]);
    await click(getByRole("button", "Chat einschalten"));
    expect([fakeDeck.profile.settings.discordText, document.querySelector(".dp-mix"), !!document.querySelector(".dp-chat .discord-text")]).toEqual([true, null, true]);
  });

  it("keeps at most twelve text channels for quick access, says so, and takes one away beside itself", async () => {
    const quick = Array.from({ length: 12 }, (_, i) => ({ id: String(7000 + i), name: `kanal-${i}`, guildId: "2002", guildName: "Werkstatt" }));
    await show(call(), { discordText: true, discordTextFavorites: quick });
    const answer = fakeDeck.actions.run.getMockImplementation()!;
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
      const { action } = (args ?? {}) as { action?: string };
      return action === "textChannels" ? { channels: [{ id: "8000", name: "neu", type: 0 }] } : action === "messages" ? { id: "7000", messages: [] } : answer(method, args);
    });
    await click(getByRole("button", "Anderen Textkanal wählen, offen: #kanal-0"));
    await click(document.querySelector(".discord-servers button")!);
    await click(getByRole("button", "#neu als Schnellzugriff"));
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Es sind schon 12 Favoriten gemerkt. Entferne zuerst einen.");
    expect(fakeDeck.profile.settings.discordTextFavorites).toEqual(quick);
    await click(getByRole("button", "#kanal-3 als Schnellzugriff"));
    expect(fakeDeck.profile.settings.discordTextFavorites).toEqual(quick.filter((_, i) => i !== 3));
    await click(getByRole("button", "#neu als Schnellzugriff"));
    expect(fakeDeck.profile.settings.discordTextFavorites!.at(-1)!.name).toBe("neu");
  });

  it("leads to the setup without a connection, and the large key is the microphone of Windows then", async () => {
    await show({ ready: false, message: "Discord läuft nicht." });
    expect(document.querySelector(".dc-connect")!.textContent).toContain("Discord läuft nicht.");
    expect([getByRole("button", "Anleitung und Einrichtung"), getByRole("button", "Discord öffnen")]).toHaveLength(2);
    expect(queryByRole("button", "Ton aus")).toBeNull();
    await click(getByRole("button", "Mikro stumm"));
    expect(fakeDeck.actions.run.mock.calls.filter(([method]) => method === "audio.set").map(([, args]) => args)).toEqual([expect.objectContaining({ deviceId: MIC, mute: true })]);
    expect(asked()).toEqual([]);
  });

  it("offers the way back after leaving, and leaving stands apart from the microphone", async () => {
    await show(call());
    const keys = [...document.querySelectorAll(".discord-page > .dp-keys button")].map(nameOf);
    expect(keys).toEqual(["Mikro stumm", "Ton aus", "Gespräch verlassen"]);
    await click(getByRole("button", "Gespräch verlassen"));
    const [told, again] = fakeDeck.actions.toast.mock.calls.at(-1) as [string, { label: string; run: () => void }];
    expect([told, again.label]).toEqual(["Gespräch „Lobby“ verlassen.", "Wieder beitreten"]);
    await act(async () => { again.run(); });
    expect(asked()).toEqual([{ action: "leave" }, { action: "join", id: "1001" }]);
  });

  it("keeps the ways to every server and to a stream on the panel", async () => {
    await show(call());
    await click(getByRole("button", "Alle Server"));
    await click(getByRole("button", "Stream aufs Panel"));
    expect(onOpen.mock.calls).toEqual([["discord"], ["discord-stream"]]);
  });

  it("shows the time of the call from its beginning, whenever the page opens and however often it is left", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-22T20:00:00Z") });
    const time = () => document.querySelector(".dc-head .dc-time")?.textContent;
    await show(call(people, { since: "2026-12-22T19:47:26+00:00" }));
    expect(time()).toBe("12:34");
    await act(async () => { vi.advanceTimersByTime(2000); });
    expect(time()).toBe("12:36");
    cleanup();
    vi.advanceTimersByTime(60_000);
    await show(call(people, { since: "2026-12-22T18:30:00+00:00" }));
    expect(time()).toBe("1:31:02");
    // A PC that does not say since when: no invented time.
    cleanup();
    await show(call());
    expect(time()).toBeUndefined();
  });

  it.each([["de", "Gespräch", "3 im Kanal"], ["en", "Call", "3 in the channel"]] as const)("has words for a call Discord gives no name (%s)", async (language, name, count) => {
    setLanguage(language);
    await show(call(people, { name: null, guild_id: undefined, guild: null }));
    expect([document.querySelector(".dc-head strong")?.textContent, document.querySelector(".dc-head small")?.textContent]).toEqual([name, count]);
    // No server is known, so no logo stands there as if it were one.
    expect(document.querySelector(".dc-head .dc-server")).toBeNull();
  });

  it("is whole in English", async () => {
    setLanguage("en");
    // (Names of the invented devices are German.)
    const german = /[äöüß]|\b(und|ist|der|die|das|nicht|Kein|Kanal|Kanäle|Mikro|Stumm|spricht|Alle|Andere|weitere|leer)\b/;
    for (const discord of [call(), idle, { ready: false }] as DiscordState[]) {
      await show(discord, { discordText: true });
      const root = document.querySelector(".discord-page")!, said = [...root.querySelectorAll("*")].flatMap((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent!).concat(["aria-label", "title", "aria-description"].map((a) => e.getAttribute(a) ?? "")));
      expect(said.filter((one) => german.test(one)).filter((one) => !/Lautsprecher|Testgerät/.test(one)), discord.ready ? discord.voice ? "call" : "idle" : "off").toEqual([]);
      cleanup();
    }
  });
});

describe("many people in a call", () => {
  const crowd = (n: number) => Array.from({ length: n }, (_, i) => ({ user: { id: `p${i}`, username: `gast${i}`, global_name: `Gast ${String(i).padStart(2, "0")}` }, voice_state: {} }) as DiscordVoiceMember);
  const state = (n: number): DiscordState => ({ ready: true, user: { id: "p0", username: "gast0" }, audio: { mute: false, deaf: false }, voice: { id: "c1", name: "Lobby", voice_states: crowd(n) } });
  it.each([1, 2, 7, 25, 60])("all have a face to tap, you first (%i)", async (n) => {
    fakeDeck.reset({ snapshot: { ...emptySnapshot, discord: state(n), discordSpeaking: [] } as unknown as Snapshot });
    await render(<div className="app"><ModePage mode="discord" onOpen={onOpen} /></div>);
    const faces = [...document.querySelectorAll(".dc-stage .dc-person")];
    expect([faces.length, faces[0].querySelector("strong")?.textContent, faces.every((one) => one.querySelector("button"))]).toEqual([n, "Du", true]);
  });
});
