// Discord and the audio devices on a phone or tablet (user test 1, findings 9 and 10). The device has a Discord card of its
// own (DiscordCard.tsx): the call's people and three buttons with the right "Discord bedienen" (lane L8b: microphone,
// sound, leaving a call or joining a voice channel); without it the card says calmly and honestly how things are and has no
// buttons. Nothing on it scrolls, in no size. The menu its head line opens, with the servers and their channels:
// deviceDiscordSheet.test.tsx. Audio device names keep their whole words and their full name as the button's name.
// Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile } from "../profile";
import { setLanguage } from "../i18n";
import { fakeDeck } from "../test/fakeDeck";
import { emptySnapshot } from "../snapshotStore";
import { cssRules } from "../test/cssRules";
import { cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { asRole } from "../test/roles";
import { setTransport } from "../transport";
import type { DiscordState, Profile, Snapshot, Widget, WidgetKind } from "../types";
import { WidgetContent } from "../widgets";
import { deviceNameParts } from "../widgets/Audio";
import { forgetWayBackForTests } from "../widgets/DiscordCallDirect";
import { setSelfMuteFlip } from "../widgets/discordSelfMute";
import { clearRefused, WidgetFrame, WidgetGateContext } from "../widgetContext";
import { DiscordCard, forgetFavoritesForTests } from "./DiscordCard";
import { FINGER } from "./discordPlan";
import { forgetServersForTests } from "./DiscordSheet";
import { commandWay, refusedText } from "./grants";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteGate } from "./RemoteWidgets";
import { RemoteLinkContext } from "./useLink";
import type { Scope } from "./scopes";

function fakeLink(tier: LinkState["tier"], scopes: Scope[], discordControl = false): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes, secure: false, tier, name: "Demo-Pixel", discordControl,
    lastConnected: null, everOpen: true, identify: null } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
/** A link that moves on like the real one: `sessionAt` is another one with every session the PC opens (remoteLink.ts). */
function movingLink() {
  let state: LinkState = { ...fakeLink("control", ["discordVoice"], true).get(), sessionAt: 1_000 };
  const listeners = new Set<() => void>();
  const link: RemoteLink = { ...fakeLink("control", ["discordVoice"], true), get: () => state, subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; } };
  return { link, move: (patch: Partial<LinkState>) => act(async () => { state = { ...state, ...patch }; for (const fn of [...listeners]) fn(); }) };
}
const widget = (kind: WidgetKind): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 6, h: 4, config: {} });
const onPhone = (kind: WidgetKind, tier: LinkState["tier"], scopes: Scope[]) => render(
  <RemoteLinkContext.Provider value={fakeLink(tier, scopes)}>
    <WidgetGateContext.Provider value={RemoteGate}><WidgetFrame widget={widget(kind)}><WidgetContent widget={widget(kind)} /></WidgetFrame></WidgetGateContext.Provider>
  </RemoteLinkContext.Provider>);
const withDiscord = (discord: DiscordState | undefined) => fakeDeck.reset({ snapshot: { ...emptySnapshot, discord, discordSpeaking: [] } as Snapshot });
const signedIn: DiscordState = { ready: true, user: { id: "h1", username: "demo", global_name: "Demo" }, audio: { mute: true, deaf: false } };
const cardEl = () => document.querySelector<HTMLElement>(".remote-discord")!;
const says = () => cardEl().querySelector<HTMLElement>('[role="note"]')?.getAttribute("aria-label");

// happy-dom lays nothing out: the card's size is given here (0: not laid out yet).
const room = { width: 0, height: 0 };
const saved: Record<string, PropertyDescriptor | undefined> = {};
beforeAll(() => {
  for (const [name, side] of [["clientWidth", "width"], ["clientHeight", "height"]] as const) {
    saved[name] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get() { return room[side]; } });
  }
});
afterAll(() => { for (const [name, descriptor] of Object.entries(saved)) if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor); });
beforeEach(() => { clearRefused(); setSelfMuteFlip(null); forgetFavoritesForTests(); forgetServersForTests(); forgetWayBackForTests(); room.width = room.height = 0; });
afterEach(() => { cleanup(); setLanguage("de"); });

describe("Discord on a device outside a call", () => {
  it("shows the PC's microphone and sound and how a call appears – no switches without Bedienen", async () => {
    withDiscord(signedIn);
    await onPhone("discord", "view", ["discordVoice"]);
    expect(says()).toBe("Kein Gespräch, Mikro: stumm · Ton: an. Tritt am PC in Discord einem Sprachkanal bei – dann siehst du hier, wer im Gespräch ist.");
    expect(cardEl().querySelector("strong")?.textContent).toBe("Kein Gespräch");
    // (One line, or fewer words: nothing breaks inside it.)
    expect(cardEl().querySelector("small")?.textContent).toMatch(/^Mikro:\u00a0stumm(\u00a0·\u00a0Ton:\u00a0an)?$/);
    expect(cardEl().querySelectorAll("button")).toHaveLength(0);
    // No invented call: nobody in a voice channel.
    expect(document.querySelector(".device-voice, .voice-grid")).toBeNull();
    for (const [width, height] of [[145, 65], [162, 157], [336, 157], [220, 325]]) {
      cleanup(); room.width = width; room.height = height;
      await onPhone("discord", "view", ["discordVoice"]);
      expect(cardEl().querySelector(".solo-tile")?.getAttribute("data-state-lines"), `${width}×${height}`).toBe("1");
    }
  });

  it("offers no switches with Bedienen alone: they need the right “Discord bedienen”", async () => {
    withDiscord(signedIn);
    await onPhone("discord", "control", ["discordVoice"]);
    expect(says()).toMatch(/^Kein Gespräch, /);
    expect(cardEl().querySelectorAll("button")).toHaveLength(0);
    expect(fakeDeck.actions.run).not.toHaveBeenCalledWith("discord.action", expect.anything());
  });

  it("says honestly when Discord is not connected on the PC, on the smallest card too", async () => {
    for (const [width, height] of [[0, 0], [104, 100], [145, 65], [616, 218]]) {
      room.width = width; room.height = height;
      withDiscord({ ready: false, message: "Discord läuft nicht." });
      await onPhone("discord", "control", ["discordVoice"]);
      expect(says()).toBe("Discord, Nicht verbunden. Discord läuft nicht.");
      // An outage stays visible: what it is, and where there is room why.
      expect(cardEl().querySelector("strong")?.textContent).toBe("Discord");
      expect(cardEl().querySelector("small")?.textContent).toBe("Nicht verbunden");
      cleanup();
    }
    withDiscord(undefined);
    await onPhone("discord", "view", ["discordVoice"]);
    expect(says()).toBe("Discord, Nicht verbunden. Die Verbindung richtest du am PC ein.");
    expect(cardEl().querySelector("p")?.textContent).toBe("Die Verbindung richtest du am PC ein.");
  });

  it("still shows the people of a call", async () => {
    room.width = 320; room.height = 220;
    withDiscord({ ...signedIn, voice: { id: "c1", name: "Lounge", voice_states: [{ user: { id: "h2", username: "anna" } } as never] } });
    await onPhone("discord", "view", ["discordVoice"]);
    expect(says()).toBeUndefined();
    expect(cardEl().textContent).toContain("Lounge");
    expect(document.querySelectorAll(".voice-member")).toHaveLength(1);
    expect(document.querySelector(".discord-keys")).toBeNull();
  });
});

describe("Discord buttons with the right “Discord bedienen” (lane L8b)", () => {
  type Call = [string, unknown?, unknown?];
  /** The deck's run (DeckContext words refusals with the way, R43): the host's answers by action. */
  let answers: Record<string, unknown> = {};
  const card = (discord: DiscordState | undefined, tier: LinkState["tier"] = "control", granted = true, favorites?: Profile["settings"]["discordFavorites"],
    link = fakeLink(tier, ["discordVoice"], granted)) => {
    const profile = defaultProfile();
    profile.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
    if (favorites) profile.settings.discordFavorites = favorites;
    fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, discord, discordSpeaking: [] } as Snapshot });
    fakeDeck.actions.run.mockImplementation(async (_method: string, args?: unknown) => answers[(args as { action: string }).action]);
    return render(<RemoteLinkContext.Provider value={link}><div className="app"><div className="grid-stack-item-content"><DiscordCard /></div></div></RemoteLinkContext.Provider>);
  };
  const calls = () => (fakeDeck.actions.run.mock.calls as Call[]).map(([method, args]) => ({ method, args }));
  const reads = () => calls().filter((c) => (c.args as { action: string }).action === "favorites").length;
  const joins = () => calls().filter((c) => (c.args as { action: string }).action === "join").map((c) => (c.args as { id: string }).id);
  const switches = () => [...document.querySelectorAll<HTMLButtonElement>(".discord-key")];
  const lounge = { ...signedIn, voice: { id: "hA1", name: "Lounge", voice_states: [] } };
  beforeEach(() => {
    room.width = 336; room.height = 325;
    answers = { favorites: { channels: [] }, mute: true, deafen: true, leave: true, join: true };
    setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");
  });

  it("show nothing without the right, below Bedienen or without Discord on the PC", async () => {
    for (const [tier, granted] of [["control", false], ["view", true], ["launch", false]] as const) {
      await card(signedIn, tier, granted);
      expect([tier, granted, document.querySelector("button")]).toEqual([tier, granted, null]);
      expect(calls()).toEqual([]);
      cleanup();
    }
    await card({ ready: false, message: "Discord läuft nicht." });
    expect(document.querySelector("button")).toBeNull();
    expect(calls()).toEqual([]);
  });

  it("DiscordMuteNeedsDiscordControl: switch the PC's microphone and sound, shown as they are", async () => {
    await card(signedIn);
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
    await card(signedIn);
    await click(getByRole("button", "Ton aus"));
    expect(calls().at(-1)).toEqual({ method: "discord.action", args: { action: "deafen" } });
    // Without favourites their place is the way to the servers, on a small card too: nobody is sent to the PC.
    const main = () => [...document.querySelectorAll(".discord-main button")].map((b) => b.getAttribute("aria-label"));
    expect(main()).toEqual(["Alle Server – Kanal wählen"]);
    cleanup(); room.width = 145; room.height = 141;
    await card(signedIn);
    expect(main()).toEqual(["Alle Server – Kanal wählen"]);
  });

  it("join one of the PC's favourites by its handle, leave a call", async () => {
    answers.favorites = { channels: [{ id: "hA1", name: "Lounge", guildName: "Demo-Server" }, { id: "hB2", name: "Spiele", guildName: "Demo-Server" }] };
    await card(signedIn);
    await click(getByRole("button", "Lounge auf Demo-Server beitreten"));
    expect(calls().at(-1)).toEqual({ method: "discord.action", args: { action: "join", id: "hA1" } });
    cleanup();
    await card(lounge);
    // In a call: no favourites to read, "leave" instead.
    expect(calls()).toEqual([]);
    await click(getByRole("button", "Gespräch verlassen"));
    expect(calls()).toEqual([{ method: "discord.action", args: { action: "leave" } }]);
  });

  it("open the menu with the favourites from the third button where the card has no room for them", async () => {
    room.width = 145; room.height = 65;
    answers.favorites = { channels: [{ id: "hA1", name: "Lounge", guildName: "Demo-Server" }, { id: "hB2", name: "Montagsfrühstück", guildName: "Demo-Server" }] };
    await card(signedIn);
    expect([...document.querySelectorAll("button")].slice(1).map((b) => b.getAttribute("aria-label"))).toEqual(["Mikro stumm", "Ton aus", "Einem Sprachkanal beitreten"]);
    await click(getByRole("button", "Einem Sprachkanal beitreten"));
    const sheet = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(sheet.querySelector(".widget-sheet-title")?.textContent).toBe("Discord");
    // Every name stands whole there: the tiles are as wide as the longest word (EvenTiles.tsx, deviceTiles.css).
    const told = (name: string) => parseFloat(sheet.querySelector<HTMLElement>(".even-sheet")!.style.getPropertyValue(name));
    expect(told("--tile-word")).toBeGreaterThan(7);
    expect(told("--tile-wide")).toBe(told("--tile-word"));
    await click(getByRole("button", "Lounge auf Demo-Server beitreten", sheet));
    expect(calls().at(-1)).toEqual({ method: "discord.action", args: { action: "join", id: "hA1" } });
    // Chosen: the sheet is gone.
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    // Without any it says how to get one, on the device itself.
    cleanup(); forgetFavoritesForTests();
    answers.favorites = { channels: [] };
    await card(signedIn);
    await click(getByRole("button", "Einem Sprachkanal beitreten"));
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Noch keine Favoriten. Öffne einen Server und tippe beim Sprachkanal auf den Stern.");
  });

  it("say calmly when the favourites could not be read – never as „no favourites“ – and read them again on a tap", async () => {
    answers.favorites = undefined;
    await card(signedIn);
    const retry = getByRole("button", "Favoriten nicht geladen – erneut versuchen");
    answers.favorites = { channels: [{ id: "hA1", name: "Lounge", guildName: "Demo-Server" }] };
    const before = reads();
    await click(retry);
    expect(reads()).toBe(before + 1);
    expect(getByRole("button", "Lounge auf Demo-Server beitreten")).not.toBeNull();
    expect(queryByRole("button", "Favoriten nicht geladen – erneut versuchen")).toBeNull();
  });

  describe("the favourites' handles, good for one session with the PC", () => {
    const favorite = (id: string, name: string) => ({ id, name, guildName: "Demo-Server" });
    const lounge1 = { channels: [favorite("hOld", "Lounge")] };
    const tile = (name: string) => getByRole("button", `${name} auf Demo-Server beitreten`);

    it("are read again in every new one (back from the lock screen, another network), with what the PC saved since", async () => {
      const { link, move } = movingLink();
      answers.favorites = lounge1;
      await card(signedIn, "control", true, undefined, link);
      const before = reads();
      // Back in front with the same session: nothing to read, the handles are still good.
      await move({ state: "connecting" });
      await move({ state: "open" });
      expect(reads()).toBe(before);
      await click(tile("Lounge"));
      expect(joins()).toEqual(["hOld"]);
      answers.favorites = { channels: [favorite("hNew", "Lounge"), favorite("hNew2", "Spiele")] };
      await move({ state: "closed" });
      await move({ state: "connecting" });
      await move({ state: "open", sessionAt: 2_000 });
      expect(reads()).toBe(before + 1);
      await click(tile("Spiele"));
      await click(tile("Lounge"));
      expect(joins()).toEqual(["hOld", "hNew2", "hNew"]);
      expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    });

    it("never go to the PC while the link comes back: a tap says so, the tiles stay where they are", async () => {
      const { link, move } = movingLink();
      answers.favorites = lounge1;
      await card(signedIn, "control", true, undefined, link);
      const connecting = [["Verbinde …"]];
      await move({ state: "connecting" });
      await click(tile("Lounge"));
      expect(fakeDeck.actions.toast.mock.calls).toEqual(connecting);
      // The new session is there, its list not yet.
      let answer: (value: unknown) => void = () => undefined;
      answers.favorites = new Promise((done) => { answer = done; });
      await move({ state: "open", sessionAt: 2_000 });
      await click(tile("Lounge"));
      expect(fakeDeck.actions.toast.mock.calls).toEqual([...connecting, ...connecting]);
      expect(joins()).toEqual([]);
      await act(async () => { answer({ channels: [favorite("hNew", "Lounge")] }); });
      await click(tile("Lounge"));
      expect(joins()).toEqual(["hNew"]);
    });

    it("of an older session neither come back late nor stand in for a list that could not be read", async () => {
      const { link, move } = movingLink();
      let late: (value: unknown) => void = () => undefined;
      answers.favorites = new Promise((done) => { late = done; });
      await card(signedIn, "control", true, undefined, link);
      answers.favorites = { channels: [favorite("hNew", "Musik")] };
      await move({ sessionAt: 2_000 });
      await act(async () => { late(lounge1); });
      expect(document.querySelectorAll(".discord-main .deck-tile:not(.discord-all)")).toHaveLength(1);
      expect(tile("Musik")).not.toBeNull();
      // A card that comes back in the next session shows the last list at once, without sending from it.
      cleanup();
      await move({ sessionAt: 3_000 });
      answers.favorites = new Promise(() => undefined);
      await card(signedIn, "control", true, undefined, link);
      await click(tile("Musik"));
      expect(joins()).toEqual([]);
      cleanup();
      answers.favorites = undefined;
      await card(signedIn, "control", true, undefined, link);
      expect(queryByRole("button", "Musik auf Demo-Server beitreten")).toBeNull();
      expect(getByRole("button", "Favoriten nicht geladen – erneut versuchen")).not.toBeNull();
    });

    it("are read again when the sheet opens, so a device that stays connected finds new ones; the list stays when that fails", async () => {
      answers.favorites = lounge1;
      await card(signedIn);
      answers.favorites = { channels: [...lounge1.channels, favorite("hB2", "Spiele")] };
      await click(getByRole("button", "Einem Sprachkanal beitreten"));
      const sheet = () => [...document.querySelectorAll('[role="dialog"] .even-sheet button')].map((b) => b.getAttribute("aria-label"));
      const both = ["Lounge auf Demo-Server beitreten", "Spiele auf Demo-Server beitreten"];
      expect(sheet()).toEqual(both);
      cleanup();
      await card(signedIn);
      answers.favorites = undefined;
      await click(getByRole("button", "Einem Sprachkanal beitreten"));
      expect(sheet()).toEqual(both);
    });
  });

  it("take the flipped state back when the PC refused (the deck said why)", async () => {
    answers.mute = undefined;
    await card(signedIn);
    await click(getByRole("button", "Mikro stumm"));
    expect(getByRole("button", "Mikro stumm").getAttribute("aria-pressed")).toBe("true");
    // The favourites are read quietly: a failure there never puts up a message.
    expect((fakeDeck.actions.run.mock.calls as Call[]).find(([, args]) => (args as { action: string }).action === "favorites")?.[2]).toEqual({ quiet: true });
  });

  it("show the switches in the device centre's preview, with the PC's favourites, but never send", async () => {
    setTransport({ kind: "preview", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "preview");
    await card(signedIn, "control", true, [{ id: "1001", name: "Lounge", guildId: "2001", guildName: "Demo-Server" }]);
    await click(getByRole("button", "Mikro stumm"));
    await click(getByRole("button", "Lounge auf Demo-Server beitreten"));
    expect(calls()).toEqual([]);
  });

  it("name the right “Discord bedienen” for a refused button, then the voice channel's data area", () => {
    const state = (discordControl: boolean, scopes: string[]) => ({ tier: "control", name: "Demo-Pixel", discordControl, scopes } as unknown as LinkState);
    expect(commandWay("discord.action", state(false, ["discordVoice"]))).toEqual(["Discord bedienen"]);
    expect(commandWay("discord.action", state(true, []))).toEqual(["Discord-Sprachkanal"]);
    expect(refusedText(state(false, ["discordVoice"]), commandWay("discord.action", state(false, ["discordVoice"]))))
      .toBe("Für dieses Gerät nicht freigegeben – am PC unter Handy & Tablet → „Demo-Pixel“ → Einstellungen → Rechte → Discord bedienen freigeben.");
  });

  it("give every button a finger's size, without Chromium-only styles (Safari on iPhone and iPad)", async () => {
    // The smallest card of a turned phone, a flat and a high one, a tablet's.
    for (const [width, height] of [[145, 65], [162, 100], [278, 100], [336, 157], [336, 662], [616, 218], [700, 400]]) for (const discord of [signedIn, lounge]) {
      room.width = width; room.height = height;
      await card(discord);
      const style = document.querySelector<HTMLElement>(".discord-card")!.style;
      expect(switches(), `${width}×${height}`).toHaveLength(3);
      for (const side of ["--key-w", "--key-h"]) expect(parseFloat(style.getPropertyValue(side)), `${width}×${height} ${side}`).toBeGreaterThanOrEqual(FINGER);
      cleanup();
    }
    const rules = cssRules(readFileSync(join(__dirname, "discordCard.css"), "utf8"));
    const key = rules.find((r) => r.selector === ".discord-key")?.declarations ?? [];
    expect(key).toEqual(expect.arrayContaining([{ prop: "width", value: "var(--key-w)", important: false }, { prop: "height", value: "var(--key-h)", important: false }]));
    expect(rules.flatMap((r) => r.declarations.map((d) => d.prop)).filter((p) => p.startsWith("-webkit-") || p.startsWith("-ms-"))).toEqual([]);
    // Nothing on the card wraps out of it or scrolls.
    expect(rules.flatMap((r) => r.declarations.filter((d) => d.prop.startsWith("overflow") && /auto|scroll/.test(d.value)))).toEqual([]);
    expect(rules.find((r) => r.selector === ".remote-discord")?.declarations).toContainEqual({ prop: "overflow", value: "hidden", important: false });
    // The one-time hint is words in the head line: its rule outweighs the pill the designs give it, with room to spare.
    const pill = (file: string) => cssRules(readFileSync(join(__dirname, file), "utf8")).find((r) => r.selector.endsWith(".hint-chip-pill"))!;
    const weight = (selector: string) => selector.replace(/:is\((\[[^\]]+\])[^)]*\)/g, "$1").match(/[.:[][\w-]+/g)!.length;
    expect(pill("discordCard.css").declarations).toContainEqual({ prop: "background", value: "none", important: false });
    expect(weight(pill("discordCard.css").selector)).toBeGreaterThan(weight(pill("mobileDesign.css").selector));
  });

  it("drop the visible words of narrow switches instead of leaving „…“, their names stay (fit FF2)", async () => {
    // All three words or none, so the row never looks uneven.
    room.width = 162; room.height = 100;
    await card(lounge);
    const named = [["Mikro stumm", "Mikro stumm"], ["Ton aus", "Ton aus"], ["Gespräch verlassen", "Gespräch verlassen"]];
    expect(switches().map((b) => [b.getAttribute("aria-label"), b.getAttribute("title")])).toEqual(named);
    expect(switches().map((b) => b.textContent)).toEqual(["", "", ""]);
    cleanup();
    room.width = 336; room.height = 662;
    await card(lounge);
    expect(switches().map((b) => [b.getAttribute("aria-label"), b.getAttribute("title")])).toEqual(named);
    expect(switches().map((b) => b.textContent)).toEqual(["Mikro", "Ton", "Verlassen"]);
  });

  it("stay on their places in and outside a call, the focus with them", async () => {
    const words: boolean[] = [];
    for (const [width, height] of [[145, 65], [407, 65], [220, 141], [220, 157], [162, 325], [336, 325], [616, 218]]) {
      room.width = width; room.height = height;
      const look: (string | null | undefined)[] = [], said: string[] = [];
      for (const discord of [signedIn, lounge]) {
        await card(discord);
        look.push(document.querySelector(".discord-card")?.getAttribute("style")); said.push(switches().map((b) => b.textContent).join(" "));
        cleanup();
      }
      // (A short name; a long one may take a second line from the people, never from the buttons: discordPlan.test.ts.)
      expect(look[0], `${width}×${height}`).toBe(look[1]);
      // Their words, too: below all three of both or of neither.
      expect([["Mikro Ton Beitreten", "Mikro Ton Verlassen"], ["  ", "  "]], `${width}×${height}`).toContainEqual(said);
      words.push(said[0] !== "  ");
    }
    // (Not on the smallest card, on a flat one, where people stand beside narrow buttons, and on a narrow one.)
    expect(words).toEqual([false, false, true, true, false, true, true]);
  });
});

describe("Discord in a call fits its card on a device (A3, E8)", () => {
  const people = (n: number) => Array.from({ length: n }, (_, i) => ({ user: { id: `p${i}`, username: `demo${i}`, global_name: `Demo ${String.fromCharCode(65 + i)}` } }) as never);
  const inCall = (n: number) => withDiscord({ ...signedIn, voice: { id: "c1", name: "Lounge", voice_states: people(n) } });
  const shown = () => document.querySelectorAll(".device-voice .voice-member").length;

  it("discordShowsPlusNWhenMembersDoNotFit", async () => {
    // Room for a few people only: the rest is "+N", never a scrolling list.
    room.width = 200; room.height = 100;
    inCall(8);
    await onPhone("discord", "view", ["discordVoice"]);
    expect(shown()).toBeGreaterThan(0);
    const more = getByRole("button", `${8 - shown()} weitere anzeigen`);
    expect(more.textContent).toBe(`+${8 - shown()}`);
    // It opens the list with everybody, also on a device that may only look.
    await click(more);
    expect([...document.querySelectorAll('[role="dialog"] .direct-person-name')].map((e) => e.textContent)).toEqual("ABCDEFGH".split("").map((c) => `Demo ${c}`));
    cleanup();
    // A large room: everybody with the name, no "+N".
    room.width = 600; room.height = 300;
    inCall(8);
    await onPhone("discord", "view", ["discordVoice"]);
    expect(shown()).toBe(8);
    expect(document.querySelector(".plus-chip")).toBeNull();
    expect([...document.querySelectorAll(".voice-name")].map((e) => e.textContent)).toEqual("ABCDEFGH".split("").map((c) => `Demo ${c}`));
  });

  it("discordNeverScrollsOnPhone", async () => {
    room.width = 300; room.height = 160;
    inCall(4);
    await onPhone("discord", "view", ["discordVoice"]);
    const card = cardEl();
    // Never the panel's three-row raster (".discord-panel.compact:has(>.discord-room)": 52px minmax(100px,1fr) 64px) or
    // its scrolling room.
    expect(card.classList.contains("discord-panel")).toBe(false);
    expect(card.querySelector(".discord-room")).toBeNull();
    // One head line: the channel and "4 im Sprachkanal".
    const head = card.querySelector<HTMLElement>(".remote-call-head")!;
    expect(head.querySelector(".remote-call-name")?.textContent).toBe("Lounge");
    expect(head.querySelector(".remote-call-count")?.getAttribute("aria-label")).toBe("4 im Sprachkanal");
  });

  it.each([["de", "Gespräch"], ["en", "Call"]] as const)("shows the people of a call Discord gives no name (a private one), in every size, with words where a name is needed (%s)", async (language, word) => {
    setLanguage(language);
    for (const name of [undefined, null, ""]) for (const [width, height] of [[145, 65], [162, 100], [278, 84], [300, 160], [162, 325], [600, 300]]) {
      const at = `${JSON.stringify(name)} ${width}×${height}`;
      room.width = width; room.height = height;
      withDiscord({ ...signedIn, voice: { id: "c1", name, voice_states: people(3) } });
      await render(<RemoteLinkContext.Provider value={fakeLink("control", ["discordVoice"], true)}><DiscordCard /></RemoteLinkContext.Provider>);
      expect(document.querySelectorAll(".discord-key"), at).toHaveLength(3);
      expect(document.querySelector(".remote-call-head .remote-call-name")?.textContent, at).toBe(word);
      if (height >= 160) expect(shown(), at).toBe(3);
      // The menu has a title, too.
      await click(document.querySelector(".info-cover")!);
      expect(document.querySelector('[role="dialog"] .widget-sheet-title')?.textContent, at).toBe(word);
      expect(document.querySelectorAll('[role="dialog"] .direct-person-row'), at).toHaveLength(3);
      cleanup();
    }
  });

  it("says how many are there and who speaks where the people have no room, and lists them on a tap", async () => {
    fakeDeck.reset({ snapshot: { ...emptySnapshot, discord: { ...signedIn, voice: { id: "c1", name: "Lounge", voice_states: people(3) } }, discordSpeaking: ["p1"] } as Snapshot });
    // Also on a device that may only look (without buttons the people have room much sooner); they are all it opens there.
    for (const [granted, leads, width, height] of [[true, "Server & Kanäle", 278, 84], [false, "Alle zeigen", 145, 65]] as const) {
      room.width = width; room.height = height;
      await render(<RemoteLinkContext.Provider value={fakeLink("control", ["discordVoice"], granted)}><DiscordCard /></RemoteLinkContext.Provider>);
      expect(shown()).toBe(0);
      expect(document.querySelector(".remote-call-head .remote-call-count")?.textContent).toBe("Spricht: Demo B");
      await click(getByRole("button", `Lounge, Spricht: Demo B, 3 im Sprachkanal · ${leads}`));
      expect(document.querySelectorAll('[role="dialog"] .direct-person-row')).toHaveLength(3);
      expect(!!document.querySelector('[role="dialog"] .discord-menu')).toBe(granted);
      cleanup();
    }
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

  const twoOutputs = () => fakeDeck.reset({ snapshot: { ...emptySnapshot, audio: { sessions: [], devices: [
      { id: "a1", name: "Lautsprecher (Demo Gaming Headset)", flow: "Render", volume: 1, mute: false, active: true },
      { id: "a2", name: "Demo Digital Output (2- Demo(R) Audio)", flow: "Render", volume: .5, mute: false, active: false },
    ] } } as unknown as Snapshot });
  const full = ["Lautsprecher (Demo Gaming Headset)", "Demo Digital Output (2- Demo(R) Audio)"];

  it("keeps the full name as the tile's name and tooltip, and marks the active one", async () => {
    twoOutputs();
    asRole("remote");
    await onPhone("audiodevices", "control", ["media"]);
    const tiles = [...document.querySelectorAll<HTMLButtonElement>(".device-card .pick")];
    expect(tiles.map((b) => b.getAttribute("aria-label"))).toEqual(full);
    expect(tiles.map((b) => b.title)).toEqual(full);
    expect(tiles.map((b) => b.querySelector(".pick-name")?.textContent)).toEqual(["Lautsprecher", "Demo Digital Output"]);
    expect(tiles.map((b) => b.getAttribute("aria-checked"))).toEqual(["true", "false"]);
  });

  it("on the panel shows the name with its device in at most two whole lines, and the active marker", async () => {
    twoOutputs();
    asRole("panel");
    await render(<WidgetContent widget={widget("audiodevices")} />);
    const buttons = [...document.querySelectorAll<HTMLButtonElement>(".audio-devices > button")];
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(full);
    expect(buttons.map((b) => b.title)).toEqual(full);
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
  });
});
