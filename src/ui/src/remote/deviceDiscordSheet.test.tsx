// The Discord menu of a phone or tablet (DiscordSheet.tsx) and every way into it from the card (DiscordCard.tsx): the head line
// on every size, in a call too, the green button, „Alle Server“ and "+N". In it the servers, their voice channels, joining one,
// keeping one as a favourite, and what it says while it waits, where there is nothing and when the PC refuses. A stand-in for
// the PC answers like the host (RemoteCommands.Discord.cs): every id is a handle of one session. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import type { DiscordFavorite } from "../commands";
import { newDeviceLayout } from "../deviceLayouts";
import { setLanguage } from "../i18n";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { cssRules } from "../test/cssRules";
import { cleanup, click, focus, getByRole, key, queryByRole, render, type } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DiscordState, Profile, Snapshot } from "../types";
import { forgetWayBackForTests } from "../discord/calls";
import { forgetOwnVoiceForTests } from "../discord/ownVoice";
import { forgetSittingForTests } from "../discord/sitting";
import { forgetHintsForTests } from "../widgets/direct/OnceHint";
import { SHEET_BACK_EVENT } from "../widgets/sheet/WidgetSheet";
import { forgetFavoritesForTests, forgetServersForTests } from "./deviceDiscord";
import { DiscordCard } from "./DiscordCard";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteLinkContext } from "./useLink";

interface Server { id: string; name: string; icon?: string; channels: [id: string, name: string, type: number][] }
interface Asked { action: string; id?: string; on?: boolean }
const logo = "data:image/png;base64,iVBORw0KGgo=";

/** The PC and its Discord. `waits`: actions that get no answer yet, `refuses`: ones it refuses (the deck then has nothing). */
const pc = {
  session: 1_000, servers: [] as Server[], favorites: [] as { id: string; name: string; guildName: string }[], iconsPending: false,
  waits: new Set<string>(), refuses: new Set<string>(), asked: [] as Asked[], open: [] as (() => void)[],
  handle(id: string) { return `${id}@${this.session}`; },
  real(handle: string | undefined) { const [id, session] = (handle ?? "").split("@"); return Number(session) === this.session ? id : null; },
  list(): { channels: DiscordFavorite[] } { return { channels: this.favorites.map((favorite) => ({ ...favorite, id: this.handle(favorite.id) })) }; },
  answer({ action, id, on }: Asked): unknown {
    if (this.refuses.has(action)) return undefined;
    const own = this.real(id), server = this.servers.find((one) => one.id === own), at = this.servers.find((one) => one.channels.some(([channel]) => channel === own));
    switch (action) {
      case "servers": return { guilds: this.servers.map((one) => ({ id: this.handle(one.id), name: one.name, icon: this.iconsPending ? null : one.icon ?? null })), iconsPending: this.iconsPending };
      case "channels": return server && { channels: server.channels.map(([channel, name, kind]) => ({ id: this.handle(channel), name, type: kind })) };
      case "favorites": return this.list();
      case "favorite":
        this.favorites = this.favorites.filter((favorite) => favorite.id !== own);
        if (on && at) this.favorites.push({ id: own!, name: at.channels.find(([channel]) => channel === own)![1], guildName: at.name });
        return this.list();
      case "join": return !!at || this.favorites.some((favorite) => favorite.id === own) || undefined;
      default: return true;
    }
  },
  ask(asked: Asked): Promise<unknown> {
    this.asked.push(asked);
    if (!this.waits.has(asked.action)) return Promise.resolve(this.answer(asked));
    return new Promise((done) => { this.open.push(() => done(this.answer(asked))); });
  },
  /** Answers what waited, and waits no more. */
  go: () => act(async () => { pc.waits.clear(); for (const done of pc.open.splice(0)) done(); }),
  sent(...actions: string[]) { return this.asked.filter(({ action }) => actions.includes(action)); },
};

const idle: DiscordState = { ready: true, user: { id: "u-self", username: "demo", global_name: "Demo" }, audio: { mute: false, deaf: false } };
const person = (id: string, name: string) => ({ user: { id, username: name.toLowerCase(), global_name: name }, voice_state: { self_mute: false, self_deaf: false } }) as never;
/** In a call in „Lobby“ on the server „Spieleabend“. */
const inCall = (): DiscordState => ({ ...idle, voice: { id: pc.handle("c11"), name: "Lobby", voice_states: [person("u-self", "Demo"), person("u-2", "Alex"), person("u-3", "Bea")] } });

/** A link that moves on like the real one (remoteLink.ts): `sessionAt` is another one with every session. */
let state: LinkState;
const listeners = new Set<() => void>();
const link: RemoteLink = { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, pair: () => undefined, forget: () => undefined };
const move = (patch: Partial<LinkState>) => act(async () => { state = { ...state, ...patch }; for (const fn of [...listeners]) fn(); });

const sizes = [[145, 65], [162, 100], [170, 170], [213, 350], [278, 84], [360, 200], [616, 65], [616, 218], [336, 662]] as const;
async function card({ discord = idle, role = "remote", granted = true, size: [width, height] = [213, 350], profile = defaultProfile() }:
  { discord?: DiscordState; role?: HostRole; granted?: boolean; size?: readonly [number, number]; profile?: Profile } = {}) {
  asRole(role);
  state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["discordVoice"], secure: false, tier: "control", name: "Demo-Pixel",
    discordControl: granted, lastConnected: null, everOpen: true, identify: null, sessionAt: pc.session } as unknown as LinkState;
  profile.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, discord, discordSpeaking: [] } as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => method === "discord.action" ? pc.ask(args as Asked) : undefined);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  // The page's root is there before a sheet opens, as on the real page.
  const app = document.createElement("div");
  app.className = "app";
  document.body.append(app);
  app.append(await render(<RemoteLinkContext.Provider value={link}><div className="grid-stack-item-content"><DiscordCard /></div></RemoteLinkContext.Provider>));
}
const head = () => document.querySelector<HTMLButtonElement>(".info-cover");
const menu = () => document.querySelector<HTMLElement>('[role="dialog"]');
const title = () => [".widget-sheet-title", ".widget-sheet-subtitle"].map((part) => menu()?.querySelector(part)?.textContent);
const serverRows = () => [...menu()!.querySelectorAll<HTMLButtonElement>(".discord-part li:not(.dc-channel) > .dc-row-button")];
const serverNames = () => serverRows().map((row) => row.textContent);
const server = (name: string) => serverRows().find((row) => row.textContent === name)!;
/** The channels of a server, what each row says („Lobby Beitreten“) and its star. */
const rows = () => [...menu()!.querySelectorAll<HTMLButtonElement>('[data-level="2"] .dc-row-button')];
const row = (name: string) => rows().find((one) => one.querySelector("strong")!.textContent === name)!;
const says = (one: HTMLElement) => [...one.querySelectorAll("strong, small, em")].map((e) => e.textContent).join(" ");
const star = (name: string) => getByRole("button", `${name} als Favorit merken`, menu()!);
const favorites = () => [...menu()!.querySelectorAll<HTMLButtonElement>(".discord-part .dc-channel .dc-row-button")].map((tile) => tile.getAttribute("aria-label"));
const toasts = () => fakeDeck.actions.toast.mock.calls.map(([text]) => text);
/** The menu, opened from the head line, or already with a server's channels. */
async function openMenu(name?: string) { await click(head()!); if (name) await click(server(name)); }

beforeEach(() => {
  localStorage.clear(); forgetHintsForTests(); forgetOwnVoiceForTests(); forgetSittingForTests(); forgetWayBackForTests(); forgetFavoritesForTests(); forgetServersForTests();
  Object.assign(pc, { session: 1_000, iconsPending: false, asked: [], open: [], waits: new Set(), refuses: new Set(),
    favorites: [{ id: "c21", name: "Werkbank", guildName: "Werkstatt" }],
    servers: [
      { id: "s1", name: "Spieleabend", icon: logo, channels: [["c11", "Lobby", 2], ["c12", "Quizrunde", 2], ["t1", "ankündigungen", 0], ["c13", "Turnier", 13]] },
      { id: "s2", name: "Werkstatt", channels: [["c21", "Werkbank", 2]] },
      { id: "s3", name: "Lesekreis", channels: [["t3", "bücher", 0]] },
    ] satisfies Server[] });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); asRole("panel"); setLanguage("de"); });

describe("the way into the Discord menu", () => {
  it("is the head line of the card, on every size and in a call too, with a „›“ to see it by; the focus comes back to it", async () => {
    for (const size of sizes) for (const discord of [idle, inCall()]) {
      const at = `${size.join("×")} ${discord.voice ? "in a call" : "idle"}`;
      await card({ discord, size });
      expect(document.querySelector(".remote-call-head > .info-cue"), at).not.toBeNull();
      expect(head()!.getAttribute("aria-label"), at).toMatch(discord.voice ? /^Lobby, .*3 im Kanal · Alle Server$/ : /^Kein Gespräch aktiv.* · Alle Server$/);
      expect(head()!.getAttribute("aria-haspopup"), at).toBe("dialog");
      expect(document.querySelectorAll(".dc-key"), at).toHaveLength(3);
      await click(head()!);
      expect(serverNames(), at).toEqual(["Spieleabend", "Werkstatt", "Lesekreis"]);
      await click(getByRole("button", "Schließen", menu()!));
      expect(menu(), at).toBeNull();
      expect(document.activeElement, at).toBe(head());
      cleanup();
    }
  });

  it("is the green button and „Alle Server“ outside a call, each with the focus back on it", async () => {
    pc.favorites = Array.from({ length: 12 }, (_, i) => ({ id: `c9${i}`, name: `Kanal ${i}`, guildName: "Werkstatt" }));
    const ways: [string, () => HTMLElement, DiscordFavorite[]?][] = [["green", () => getByRole("button", "Einem Sprachkanal beitreten")], ["more", () => getByRole("button", "Alle Server – Kanal wählen")],
      ["all", () => getByRole("button", "Alle Server – Kanal wählen"), []]];
    for (const [name, way, own] of ways) {
      if (own) { pc.favorites = own; forgetFavoritesForTests(); }
      await card({ size: [170, 170] });
      await click(way());
      expect([name, title(), serverRows().length]).toEqual([name, ["Discord", "Kein Gespräch aktiv"], 3]);
      await key(document.activeElement!, "Escape");
      expect([name, menu()]).toEqual([name, null]);
      expect(document.activeElement, name).toBe(way());
      cleanup();
    }
  });

  it("stays the people alone on a device without the right, and only where they have no room on the card", async () => {
    await card({ discord: inCall(), granted: false });
    expect([head(), document.querySelector(".info-cue")]).toEqual([null, null]);
    cleanup();
    await card({ discord: inCall(), granted: false, size: [145, 65] });
    await click(getByRole("button", "Lobby, 3 im Kanal · Alle zeigen"));
    expect(menu()!.querySelectorAll(".dc-person")).toHaveLength(3);
    expect(menu()!.querySelector(".discord-part, .dc-row-button, .dc-leave")).toBeNull();
    cleanup();
    await card({ granted: false });
    expect(document.querySelector("button")).toBeNull();
    expect(pc.asked).toEqual([]);
  });

  it("closes the menu when the right is taken away, and does not open it again by itself", async () => {
    await card();
    await openMenu();
    await move({ discordControl: false });
    expect(menu()).toBeNull();
    await move({ discordControl: true });
    expect(menu()).toBeNull();
  });
});

describe("the first level", () => {
  it("says there is no call, then has the favourites and the servers with their logos", async () => {
    await card();
    await openMenu();
    expect(title()).toEqual(["Discord", "Kein Gespräch aktiv"]);
    expect([...menu()!.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Favoriten", "Server"]);
    expect(favorites()).toEqual(["Werkbank auf Werkstatt beitreten"]);
    expect(serverRows().map((one) => one.querySelector("img")?.getAttribute("src") ?? null)).toEqual([logo, null, null]);
    // Only a few: no field to search them.
    expect(queryByRole("textbox")).toBeNull();
    expect(queryByRole("button", "Zurück")).toBeNull();
  });

  it("has the people of the call and the way out of it first, the channel one is in marked among the favourites", async () => {
    pc.favorites.push({ id: "c11", name: "Lobby", guildName: "Spieleabend" });
    await card({ discord: inCall() });
    await openMenu();
    expect(title()).toEqual(["Lobby", "3 im Kanal"]);
    expect([...menu()!.querySelectorAll(".dc-person-words strong")].map((name) => name.textContent)).toEqual(["Du", "Alex", "Bea"]);
    expect(favorites()).toEqual(["Werkbank auf Werkstatt beitreten", "Lobby, Verbunden"]);
    const here = getByRole("button", "Lobby, Verbunden", menu()!) as HTMLButtonElement;
    expect([here.disabled, !!here.closest("[data-connected]"), here.querySelector("small")?.textContent]).toEqual([true, true, "Verbunden"]);
    await click(getByRole("button", "Gespräch verlassen", menu()!));
    expect([pc.sent("leave").length, menu()]).toEqual([1, null]);
  });

  it("joins a favourite and closes", async () => {
    await card();
    await openMenu();
    await click(getByRole("button", "Werkbank auf Werkstatt beitreten", menu()!));
    expect(pc.sent("join")).toEqual([{ action: "join", id: "c21@1000" }]);
    expect(menu()).toBeNull();
  });

  it("says when it waits, when there is nothing, and lets one try again after a failure", async () => {
    pc.favorites = [];
    pc.waits.add("servers");
    await card();
    await openMenu();
    expect(menu()!.textContent).toContain("Noch keine Favoriten. Öffne einen Server und tippe beim Sprachkanal auf den Stern.");
    expect(menu()!.querySelector('[role="status"]')?.textContent).toBe("Server werden geladen …");
    pc.refuses.add("servers");
    await pc.go();
    expect(menu()!.querySelector('[role="alert"] span')?.textContent).toBe("Discord hat die Server gerade nicht geliefert.");
    // Read quietly: no message over the menu, which says it itself.
    expect(toasts()).toEqual([]);
    expect(fakeDeck.actions.run.mock.calls.filter(([, args]) => (args as Asked).action === "servers").map((call) => (call as unknown[])[2])).toContainEqual({ quiet: true });
    pc.refuses.clear();
    await click(getByRole("button", "Erneut versuchen", menu()!));
    expect(serverNames()).toEqual(["Spieleabend", "Werkstatt", "Lesekreis"]);
    cleanup(); forgetServersForTests();
    pc.servers = [];
    await card();
    await openMenu();
    expect(menu()!.textContent).toContain("Discord meldet keine Server.");
  });

  it("shows the last servers at once when it opens again, also when reading them once more fails", async () => {
    await card();
    await openMenu();
    await click(getByRole("button", "Schließen", menu()!));
    pc.waits.add("servers");
    await openMenu();
    expect(serverNames()).toHaveLength(3);
    pc.refuses.add("servers");
    await pc.go();
    expect(serverNames()).toHaveLength(3);
    expect(queryByRole("button", "Erneut versuchen", menu()!)).toBeNull();
  });

  it("reads the servers again every 3 s while the PC fetches their logos, at most 12 times, never after it closed", async () => {
    vi.useFakeTimers();
    const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    pc.iconsPending = true;
    // (In a call the card itself shows no server, so only the menu asks.)
    await card({ discord: inCall() });
    await openMenu();
    // (StrictMode runs the effect twice, so the count starts from here.)
    let before = pc.sent("servers").length;
    await pass(2_900);
    expect(pc.sent("servers").length).toBe(before);
    await pass(200);
    expect(pc.sent("servers").length).toBe(before + 1);
    pc.iconsPending = false;
    await pass(3_000);
    expect(serverRows()[0].querySelector("img")).not.toBeNull();
    before = pc.sent("servers").length;
    await pass(30_000);
    expect(pc.sent("servers").length).toBe(before);
    // Never without an end.
    cleanup(); pc.iconsPending = true;
    await card({ discord: inCall() });
    await openMenu();
    before = pc.sent("servers").length;
    await pass(120_000);
    expect(pc.sent("servers").length).toBe(before + 12);
    cleanup();
    await card({ discord: inCall() });
    await openMenu();
    await click(getByRole("button", "Schließen", menu()!));
    before = pc.sent("servers").length;
    await pass(30_000);
    expect(pc.sent("servers").length).toBe(before);
  });

  describe("with many servers", () => {
    const many = (n: number) => { pc.servers = Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: i === 4 ? "Reparaturcafé Nord" : `Server ${i + 1}`, channels: [] })); };
    const field = () => getByRole("textbox", "Server suchen", menu()!) as HTMLInputElement;

    it("has a field from the 13th on; the phone's keyboard comes only with a tap on it", async () => {
      many(12);
      await card();
      await openMenu();
      expect(queryByRole("textbox")).toBeNull();
      cleanup(); many(13);
      await card();
      await openMenu();
      expect(field().type).toBe("search");
      expect(document.activeElement).not.toBe(field());
    });

    it("finds a server by a part of its name, without capitals and accents, and says when there is none", async () => {
      many(13);
      await card();
      await openMenu();
      await focus(field());
      await type(field(), "cafe NORD");
      expect(serverNames()).toEqual(["Reparaturcafé Nord"]);
      // What was found stands alone: no favourites in between.
      expect([...menu()!.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Server"]);
      await type(field(), "xyz");
      expect(serverRows()).toHaveLength(0);
      expect(menu()!.querySelector('[role="status"]')?.textContent).toBe("Kein Server mit „xyz“.");
      await click(getByRole("button", "Suchtext löschen", menu()!));
      expect([field().value, serverRows().length, document.activeElement === field()]).toEqual(["", 13, true]);
      // Escape clears first, Enter puts the keyboard away.
      await type(field(), "13");
      await key(field(), "Escape");
      expect([field().value, !!menu()]).toEqual(["", true]);
      await key(field(), "Enter");
      expect(document.activeElement).not.toBe(field());
    });

    it("keeps what was typed while one looks into a server", async () => {
      many(13);
      await card();
      await openMenu();
      await type(field(), "cafe");
      await click(server("Reparaturcafé Nord"));
      await click(getByRole("button", "Zurück", menu()!));
      expect([field().value, serverNames()]).toEqual(["cafe", ["Reparaturcafé Nord"]]);
    });
  });
});

describe("a server's voice channels", () => {
  it("open in the same sheet, voice channels and stages only, with a clear way back to where one was", async () => {
    await card();
    await openMenu();
    const from = server("Spieleabend");
    await click(from);
    expect(title()).toEqual(["Spieleabend", "Sprachkanäle"]);
    expect(pc.sent("channels").at(-1)).toEqual({ action: "channels", id: "s1@1000" });
    expect(rows().map(says)).toEqual(["Lobby Beitreten", "Quizrunde Beitreten", "Turnier Beitreten"]);
    expect(document.activeElement).toBe(getByRole("button", "Zurück", menu()!));
    // The button, Escape and the phone's own back: all lead to the servers first, onto the row one came from.
    for (const back of [() => click(getByRole("button", "Zurück", menu()!)), () => key(document.activeElement!, "Escape"), () => act(async () => { window.dispatchEvent(new Event(SHEET_BACK_EVENT, { cancelable: true })); })]) {
      if (title()[0] === "Discord") await click(from);
      await back();
      expect([title()[0], document.activeElement === from]).toEqual(["Discord", true]);
    }
    await key(document.activeElement!, "Escape");
    expect(menu()).toBeNull();
  });

  it("join with a tap, and the menu closes; while the PC is on its way a second tap sends nothing", async () => {
    await card();
    await openMenu("Spieleabend");
    pc.waits.add("join");
    await click(row("Quizrunde"));
    expect([says(row("Quizrunde")), !!row("Quizrunde").querySelector(".spin"), row("Lobby").disabled]).toEqual(["Quizrunde", true, true]);
    await click(row("Quizrunde"));
    await click(row("Lobby"));
    expect(pc.sent("join")).toEqual([{ action: "join", id: "c12@1000" }]);
    expect(menu()).not.toBeNull();
    await pc.go();
    expect(menu()).toBeNull();
  });

  it("stay when the PC refused to join (the deck says why), ready for another try", async () => {
    await card();
    await openMenu("Spieleabend");
    pc.refuses.add("join");
    await click(row("Lobby"));
    expect([title()[0], says(row("Lobby")), row("Lobby").disabled]).toEqual(["Spieleabend", "Lobby Beitreten", false]);
    pc.refuses.clear();
    await click(row("Lobby"));
    expect([pc.sent("join").length, menu()]).toEqual([2, null]);
  });

  it("say „Wechseln“ in a call, and which one it is in", async () => {
    await card({ discord: inCall() });
    await openMenu("Spieleabend");
    expect(rows().map((one) => [says(one), one.disabled, one.getAttribute("aria-current")])).toEqual([["Lobby Verbunden", true, "true"], ["Quizrunde Wechseln", false, null], ["Turnier Wechseln", false, null]]);
    // The way out of the call belongs to the first level.
    expect(queryByRole("button", "Gespräch verlassen", menu()!)).toBeNull();
    await click(row("Quizrunde"));
    expect(pc.sent("join")).toEqual([{ action: "join", id: "c12@1000" }]);
  });

  it("say when they load, when there are none, and offer another try after a failure", async () => {
    await card();
    pc.waits.add("channels");
    await openMenu("Spieleabend");
    expect(menu()!.querySelector('[data-level="2"] [role="status"]')?.textContent).toBe("Kanäle werden geladen …");
    pc.refuses.add("channels");
    await pc.go();
    expect(menu()!.querySelector('[role="alert"] span')?.textContent).toBe("Discord hat die Kanäle gerade nicht geliefert.");
    pc.refuses.clear();
    await click(getByRole("button", "Erneut versuchen", menu()!));
    expect(rows()).toHaveLength(3);
    await click(getByRole("button", "Zurück", menu()!));
    await click(server("Lesekreis"));
    expect(menu()!.querySelector('[data-level="2"]')?.textContent).toBe("Keine Sprachkanäle sichtbar.");
  });
});

describe("the star", () => {
  const pressed = (name: string) => star(name).getAttribute("aria-pressed");

  it("keeps a channel as a favourite of the PC and takes it away again, shown at once", async () => {
    await card();
    await openMenu("Spieleabend");
    expect([pressed("Lobby"), pressed("Quizrunde")]).toEqual(["false", "false"]);
    pc.waits.add("favorite");
    await click(star("Quizrunde"));
    expect(pressed("Quizrunde")).toBe("true");
    // Not twice while the PC saves it.
    await click(star("Quizrunde"));
    expect(pc.sent("favorite")).toEqual([{ action: "favorite", id: "c12@1000", on: true }]);
    await pc.go();
    expect([pressed("Quizrunde"), toasts()]).toEqual(["true", []]);
    await click(getByRole("button", "Zurück", menu()!));
    expect(favorites()).toEqual(["Werkbank auf Werkstatt beitreten", "Quizrunde auf Spieleabend beitreten"]);
    await click(server("Spieleabend"));
    await click(star("Quizrunde"));
    expect(pc.sent("favorite").at(-1)).toEqual({ action: "favorite", id: "c12@1000", on: false });
    expect(pressed("Quizrunde")).toBe("false");
    // The card has the new list, too.
    await click(getByRole("button", "Schließen", menu()!));
    expect(queryByRole("button", "Quizrunde auf Spieleabend beitreten")).toBeNull();
    expect(getByRole("button", "Werkbank auf Werkstatt beitreten")).not.toBeNull();
  });

  it("stands beside every favourite: one whose channel or server is gone can still be taken away", async () => {
    pc.favorites.push({ id: "c99", name: "Alter Kanal", guildName: "Server von früher" });
    await card();
    await openMenu();
    expect([pressed("Werkbank"), pressed("Alter Kanal")]).toEqual(["true", "true"]);
    await click(star("Alter Kanal"));
    expect(pc.sent("favorite")).toEqual([{ action: "favorite", id: "c99@1000", on: false }]);
    expect(favorites()).toEqual(["Werkbank auf Werkstatt beitreten"]);
  });

  it("goes back to what it was when the PC refused: the deck has said why, the menu adds nothing", async () => {
    await card();
    await openMenu("Spieleabend");
    pc.refuses.add("favorite");
    await click(star("Lobby"));
    expect([pressed("Lobby"), toasts(), !!menu()]).toEqual(["false", [], true]);
    // Not quietly: the PC's own words reach the person ("Es sind schon 12 Favoriten gemerkt. …").
    expect((fakeDeck.actions.run.mock.calls.at(-1) as unknown[])[2]).toBeUndefined();
    await click(getByRole("button", "Zurück", menu()!));
    await click(server("Werkstatt"));
    await click(star("Werkbank"));
    expect(pressed("Werkbank")).toBe("true");
  });

  it("says itself that the list is full when the PC answers with a list that has no room for it", async () => {
    await card();
    await openMenu("Spieleabend");
    vi.spyOn(pc, "answer").mockReturnValue({ channels: [] });
    await click(star("Lobby"));
    expect([pressed("Lobby"), toasts()]).toEqual(["false", ["Es sind schon 12 Favoriten gemerkt. Entferne zuerst einen."]]);
  });
});

describe("the link to the PC", () => {
  it("opened a new session: the server on show is found by its name, and nothing is asked with a handle of the old one", async () => {
    await card();
    await openMenu("Spieleabend");
    await move({ state: "connecting" });
    pc.session = 2_000;
    pc.asked = [];
    await move({ state: "open", sessionAt: 2_000 });
    expect([title()[0], rows().length]).toEqual(["Spieleabend", 3]);
    expect(pc.sent("channels")).toEqual([{ action: "channels", id: "s1@2000" }]);
    expect(pc.asked.filter(({ id }) => id?.endsWith("@1000"))).toEqual([]);
    await click(row("Lobby"));
    expect(pc.sent("join")).toEqual([{ action: "join", id: "c11@2000" }]);
  });

  it("opened a new one without that server: the servers show again", async () => {
    await card();
    await openMenu("Spieleabend");
    pc.session = 2_000;
    pc.servers = pc.servers.slice(1);
    await move({ sessionAt: 2_000 });
    expect([title(), serverNames()]).toEqual([["Discord", "Kein Gespräch aktiv"], ["Werkstatt", "Lesekreis"]]);
  });

  it("is away: what is there stays, a tap says „Verbinde …“ and sends nothing", async () => {
    await card();
    await openMenu();
    await move({ state: "connecting" });
    pc.asked = [];
    await click(server("Spieleabend"));
    await click(getByRole("button", "Werkbank auf Werkstatt beitreten", menu()!));
    expect(title()[0]).toBe("Discord");
    await move({ state: "open" });
    await click(server("Spieleabend"));
    await move({ state: "connecting" });
    pc.asked = [];
    await click(row("Lobby"));
    await click(star("Lobby"));
    expect([toasts(), pc.asked, star("Lobby").getAttribute("aria-pressed")]).toEqual([Array(4).fill("Verbinde …"), [], "false"]);
  });

  it("is away before the servers were read: it says so in their place", async () => {
    await card({ discord: inCall() });
    await move({ state: "connecting" });
    await openMenu();
    expect([...menu()!.querySelectorAll('.discord-part [role="status"]')].map((e) => e.textContent)).toContain("Verbinde …");
    await move({ state: "open" });
    expect(serverNames()).toHaveLength(3);
  });
});

describe("in the device centre's preview on the PC", () => {
  it("shows the menu with the PC's favourites and says where the servers stand, but asks for nothing and sends nothing", async () => {
    const profile = defaultProfile();
    profile.settings.discordFavorites = [{ id: "1001", name: "Lobby", guildId: "2001", guildName: "Spieleabend" }];
    await card({ role: "preview", profile });
    await openMenu();
    expect(menu()!.textContent).toContain("Auf dem Gerät stehen hier deine Discord-Server.");
    expect(menu()!.querySelector(".discord-part li:not(.dc-channel), .discord-part [role=\"status\"]")).toBeNull();
    await click(getByRole("button", "Lobby auf Spieleabend beitreten", menu()!));
    expect(menu()).toBeNull();
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
  });
});

describe("the menu's words and styles", () => {
  it("are whole in English", async () => {
    setLanguage("en");
    pc.favorites = [];
    await card();
    expect(getByRole("button", "All servers – Choose channel")).not.toBeNull();
    await openMenu();
    expect(menu()!.textContent).toContain("No favourites yet. Open a server and tap the star next to a voice channel.");
    expect([...menu()!.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Favourites", "Servers"]);
    await click(server("Spieleabend"));
    expect([title(), says(row("Lobby"))]).toEqual([["Spieleabend", "Voice channels"], "Lobby Join"]);
  });

  it("give every row a finger's size, letters Safari does not enlarge the page for, and scroll nowhere themselves", () => {
    const rules = cssRules(readFileSync(join(__dirname, "discordSheet.css"), "utf8"));
    const value = (selector: string, prop: string) => rules.find((r) => r.selector === selector)?.declarations.find((d) => d.prop === prop)?.value ?? "";
    for (const selector of ['.app .discord-search > input[type="search"]']) expect(parseFloat(value(selector, "min-height")), selector).toBeGreaterThanOrEqual(44);
    for (const side of ["width", "height"]) expect(value(".discord-search > button", side)).toBe("44px");
    expect(value('.app .discord-search > input[type="search"]', "font-size")).toMatch(/^max\(16px,/);
    expect(rules.flatMap((r) => r.declarations.filter((d) => d.prop.startsWith("overflow") && /auto|scroll|hidden/.test(d.value)))).toEqual([]);
    for (const rule of rules.filter((r) => r.declarations.some((d) => d.prop.startsWith("animation")))) {
      expect(rule.context).toContain("@media (prefers-reduced-motion: no-preference)");
      expect(rule.selector).toContain(".app:not(.reduce-motion)");
    }
  });
});
