// The Discord window of the PC (DiscordWindow.tsx): the page's parts in a window – the call, the servers with their voice channels
// and stars, Discord's own volumes, the stream tools – and with little room a tab for each. And how many channels a card names
// (Channels.tsx nearPlan). Invented servers and people.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { streamMovedEvent } from "../AgentDialogs";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, click, getByRole, key, nameOf, queryByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import type { DiscordState, DiscordVoiceMember, Snapshot } from "../types";
import { nearPlan } from "./Channels";
import { DiscordDialog } from "./DiscordWindow";
import { forgetOwnVoiceForTests } from "./ownVoice";
import { forgetGuildsForTests, wishServer } from "./panelDiscord";
import { forgetPeopleForTests } from "./people";
import { forgetSittingForTests } from "./sitting";

const user = { id: "u-self", username: "demo", global_name: "Demo" };
const people = [user, { id: "u-2", username: "alex", global_name: "Alex" }].map((one) => ({ user: one, voice_state: {} }) as DiscordVoiceMember);
const idle: DiscordState = { ready: true, user, audio: { mute: false, deaf: false, input: { volume: 80 }, output: { volume: 100 } } };
const inCall: DiscordState = { ...idle, voice: { id: "1001", name: "Lobby", guild_id: "2001", voice_states: people } };
const close = vi.fn(), root = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
let windows: unknown[] = [], refuses: string[] = [];
async function open(discord: DiscordState | undefined, { width = 0, height = 0, stream = false, favorites = [{ id: "1002", name: "Werkbank", guildId: "2002", guildName: "Werkstatt" }] } = {}) {
  const profile = defaultProfile();
  profile.settings.discordFavorites = favorites;
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, discord, monitors: [{ id: "m1", number: 1, width: 1280, height: 800, primary: true }], discordSpeaking: [] } as unknown as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    const { action, id } = (args ?? {}) as { action?: string; id?: string };
    if (refuses.includes(action ?? "")) return undefined;
    if (method === "discord.windows") return windows;
    if (method === "discord.move") return { onDashboard: true };
    if (method === "discord.members") return { channels: { 1002: { count: 1, people: [{ id: "x", name: "Kim" }] }, 1003: { count: 0, people: [] } } };
    if (action === "servers") return { guilds: [{ id: "2001", name: "Spieleabend", icon: null }, { id: "2002", name: "Werkstatt", icon: null }], iconsPending: false };
    if (action === "channels") return { channels: id === "2002" ? [{ id: "1002", name: "Werkbank", type: 2 }, { id: "1003", name: "Lesesaal", type: 2 }, { id: "1", name: "regeln", type: 0 }] : [{ id: "1001", name: "Lobby", type: 2 }] };
    return true;
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<div className="app"><DiscordDialog stream={stream} onClose={close} /></div>);
}
const asked = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "discord.action").map(([, args]) => args as { action: string }).filter(({ action }) => !["servers", "channels"].includes(action));
const tabs = () => allByRole("tab", root()).map((one) => [nameOf(one), one.getAttribute("aria-selected")].join(" "));

beforeEach(() => { localStorage.clear(); close.mockReset(); asRole("panel"); windows = []; refuses = []; for (const forget of [forgetGuildsForTests, forgetSittingForTests, forgetOwnVoiceForTests, forgetPeopleForTests]) forget(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("the Discord window", () => {
  it("has the call as on the page, beside it the favourites and the servers, and how loud Discord itself is", async () => {
    await open(inCall);
    expect(root().querySelector(".dc-head strong")?.textContent).toBe("Lobby");
    expect(allByRole("slider", root()).map(nameOf)).toEqual(["Mikrofon (Eingang)", "Lautsprecher (Ausgang)"]);
    expect([...root().querySelectorAll(".dc-person button")].map((one) => nameOf(one as HTMLElement))).toEqual([expect.stringMatching(/^Mikro stumm – /), "Alex für dich stummschalten"]);
    expect(["Mikro stumm", "Ton aus", "Gespräch verlassen"].map((name) => !!queryByRole("button", name, root()))).toEqual([true, true, true]);
    expect([...root().querySelectorAll(".dc-win-side h3")].map((h) => h.textContent)).toEqual(["Favoriten", "Server"]);
    expect(getByRole("button", "Werkbank auf Werkstatt beitreten", root()).getAttribute("aria-description")).toBe("Kim");
    await key(getByRole("slider", "Lautsprecher (Ausgang)", root()), "ArrowUp");
    await key(getByRole("slider", "Mikrofon (Eingang)", root()), "ArrowDown");
    expect(asked().map(({ action }) => action)).toEqual(["outputVolume", "inputVolume"]);
    expect((asked()[0] as unknown as { value: number }).value).toBeGreaterThan(100);
  });

  it("has the star beside every favourite, in a call and outside one: one whose channel is gone can be taken away", async () => {
    for (const state of [inCall, idle]) {
      await open(state);
      const star = () => queryByRole("button", "Werkbank als Favorit merken", root());
      expect(star()?.getAttribute("aria-pressed")).toBe("true");
      const before = fakeDeck.profile.settings.discordFavorites;
      await click(star()!);
      expect(fakeDeck.profile.settings.discordFavorites).toEqual([]);
      // Its row is gone, so the message has the way back.
      const [said, back] = fakeDeck.actions.toast.mock.calls.at(-1)!;
      expect([said, back?.label]).toEqual(["Werkbank aus den Favoriten entfernt.", "Rückgängig"]);
      await act(async () => { back!.run(); });
      expect(fakeDeck.profile.settings.discordFavorites).toEqual(before);
      cleanup();
    }
  });

  it("says that twelve favourites are full instead of dropping the thirteenth and calling it saved", async () => {
    await open(inCall, { favorites: Array.from({ length: 12 }, (_, i) => ({ id: String(5000 + i), name: `Kanal ${i}`, guildId: "2001", guildName: "Spieleabend" })) });
    await click(getByRole("button", "Werkstatt", root()));
    await click(getByRole("button", "Lesesaal als Favorit merken", root()));
    expect(fakeDeck.profile.settings.discordFavorites).toHaveLength(12);
    expect(fakeDeck.profile.settings.discordFavorites!.some(({ name }) => name === "Lesesaal")).toBe(false);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Es sind schon 12 Favoriten gemerkt. Entferne zuerst einen.");
    expect(fakeDeck.actions.worked).not.toHaveBeenCalled();
  });

  it("opens a server in the same place: its voice channels with who is there, joined with a tap, kept with the star", async () => {
    await open(inCall);
    await click(getByRole("button", "Werkstatt", root()));
    const rows = () => [...root().querySelectorAll(".dc-win-side .dc-channel")].map((row) => [...row.querySelectorAll("strong, small, em")].map((e) => e.textContent).join(" "));
    // (Voice channels only. The server's name stands above them, so below each is who is there.)
    expect(rows()).toEqual(["Werkbank Kim", "Lesesaal leer"]);
    const star = (name: string) => getByRole("button", `${name} als Favorit merken`, root());
    expect([star("Werkbank").getAttribute("aria-pressed"), star("Lesesaal").getAttribute("aria-pressed")]).toEqual(["true", "false"]);
    await click(star("Lesesaal"));
    expect(star("Lesesaal").getAttribute("aria-pressed")).toBe("true");
    await click(getByRole("button", "Lesesaal auf Werkstatt beitreten", root()));
    expect(asked()).toEqual([{ action: "join", id: "1003" }]);
    await click(getByRole("button", "Zurück", root()));
    expect(queryByRole("button", /^Spieleabend/, root())).not.toBeNull();
  });

  it("says when Discord did not name the servers or a server's channels, never that there are none, and asks again on a tap", async () => {
    refuses = ["servers", "channels"];
    await open(inCall);
    const side = () => root().querySelector(".dc-win-side")!.textContent;
    expect(side()).toContain("Discord hat die Server gerade nicht geliefert.");
    expect(side()).not.toContain("Discord meldet keine Server.");
    // (It says so itself: no message of the deck over it.)
    expect((fakeDeck.actions.run.mock.calls as unknown[][]).filter(([, args]) => (args as { action?: string })?.action === "servers").every(([, , how]) => (how as { quiet?: boolean })?.quiet)).toBe(true);
    refuses = ["channels"];
    await click(getByRole("button", "Erneut versuchen", root()));
    await click(getByRole("button", "Werkstatt", root()));
    expect(side()).toContain("Discord hat die Kanäle gerade nicht geliefert.");
    expect(side()).not.toContain("Keine Sprachkanäle sichtbar.");
    refuses = [];
    await click(getByRole("button", "Erneut versuchen", root()));
    expect(getByRole("button", "Lesesaal auf Werkstatt beitreten", root())).not.toBeNull();
  });

  it("opens with the server the page asked for, once", async () => {
    wishServer("2002");
    await open(inCall);
    expect(root().querySelector(".dc-level-head h3")?.textContent).toBe("Werkstatt");
    cleanup();
    await open(inCall);
    expect(root().querySelector(".dc-level-head")).toBeNull();
  });

  it("has a tab for each part where there is little room; who came for a server sees the servers first", async () => {
    await open(inCall, { width: 700, height: 360 });
    expect(tabs()).toEqual(["Sprachkanal true", "Server false", "Stream false"]);
    // Its people are of one size and the window scrolls.
    expect(root().querySelector(".dc-stage[data-flows] .dc-persons[data-flow]")?.children).toHaveLength(2);
    await click(getByRole("tab", "Server", root()));
    expect([!!root().querySelector(".dc-persons"), !!queryByRole("button", "Werkstatt", root())]).toEqual([false, true]);
    cleanup();
    wishServer();
    await open(inCall, { width: 700, height: 360 });
    expect(tabs()).toEqual(["Sprachkanal false", "Server true", "Stream false"]);
  });

  it("leads to the setup without a connection; the stream tools work without one", async () => {
    await open({ ready: false, message: "Discord läuft nicht." });
    expect(root().querySelector(".dc-connect")?.textContent).toContain("Discord läuft nicht.");
    expect(getByRole("button", "Anleitung und Einrichtung", root())).not.toBeNull();
    expect([allByRole("tab", root()), !!root().querySelector(".dc-streams")]).toEqual([[], true]);
  });
});

describe("the stream tools", () => {
  it("lay a popped-out window over the dashboard and close, or put it back", async () => {
    const moved: boolean[] = [], on = (event: Event) => { moved.push((event as CustomEvent<boolean>).detail); };
    window.addEventListener(streamMovedEvent, on);
    try {
      windows = [{ id: "w1", title: "Testspiel – Alex", process: "Discord", minimized: false, moved: false }];
      await open(inCall, { stream: true });
      await click(getByRole("button", /^Testspiel – Alex/, root()));
      expect(fakeDeck.actions.run.mock.calls.find(([method]) => method === "discord.move")?.[1]).toMatchObject({ id: "w1", monitorId: "m1" });
      expect([moved, close.mock.calls.length]).toEqual([[true], 1]);
      await click(getByRole("button", "Stream zurücklegen", root()));
      expect(moved).toEqual([true, false]);
      await act(async () => { await Promise.resolve(); });
    } finally { window.removeEventListener(streamMovedEvent, on); }
  });
});

describe("the channels on a card", () => {
  it("fill whole rows inside their room, each a finger high, the last place leads to all with how many more there are", () => {
    for (const count of [0, 1, 2, 5, 12]) for (const width of [110, 167, 230, 344, 460, 712, 1406]) for (const height of [44, 57, 92, 150, 236, 420]) {
      const { shown, more, cols, last, high } = nearPlan({ width, height }, count), at = `${count} in ${width}x${height}`, rows = (shown + last) / cols;
      expect([at, Number.isInteger(rows), shown + more, last >= 1 && last <= cols]).toEqual([at, true, count, true]);
      expect(rows * high + (rows - 1) * 6, at).toBeLessThanOrEqual(height + .01);
      expect(high, at).toBeGreaterThanOrEqual(Math.min(44, height));
    }
  });
});
