// Discord's direct controls on a device (lane L9d, "Das Ding selbst ist der Knopf"): the people of the device's card
// (remote/DiscordCard.tsx) in every size – tap another person = muted for you on the PC (Discord's local mute, host
// "userMute"), "+N" opens the menu with everyone (the only place that scrolls), leaving shows its way back in the toast,
// the PC's favourites are tiles outside a call. With the setting „Knöpfe wie am PC“ the same three buttons, the people only
// show; the PC's panel is unchanged. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { setLanguage } from "../i18n";
import { ModePage } from "../ModePages";
import { defaultProfile } from "../profile";
import { DiscordCard, forgetFavoritesForTests } from "../remote/DiscordCard";
import { forgetServersForTests } from "../remote/DiscordSheet";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteLinkContext } from "../remote/useLink";
import { emptySnapshot } from "../snapshotStore";
import { cssRules } from "../test/cssRules";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DeviceLayout, DiscordState, DiscordVoiceMember, Snapshot } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { forgetHintsForTests } from "./direct/OnceHint";
import { DiscordWidget } from "./Discord";
import { forgetPersonFlipsForTests, forgetWayBackForTests } from "./DiscordCallDirect";
import { setSelfMuteFlip } from "./discordSelfMute";

const member = (id: string, name: string, extra: Partial<DiscordVoiceMember> = {}): DiscordVoiceMember =>
  ({ user: { id, username: name.toLowerCase(), global_name: name }, voice_state: { self_mute: false, self_deaf: false }, ...extra } as DiscordVoiceMember);
const three = [member("u-self", "Demo"), member("u-2", "Alex"), member("u-3", "Bea")];
const five = [...three, member("u-4", "Cem"), member("u-5", "Dana")];
const inCall = (people: DiscordVoiceMember[], deaf = false): DiscordState => ({ ready: true, user: { id: "u-self", username: "demo", global_name: "Demo" },
  audio: { mute: false, deaf }, voice: { id: "hc1", name: "Lounge", voice_states: people } });
const idle: DiscordState = { ready: true, user: { id: "u-self", username: "demo", global_name: "Demo" }, audio: { mute: false, deaf: false } };
const link = (discordControl: boolean, tier: LinkState["tier"] = "control", sessionAt?: number): RemoteLink => {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["discordVoice"], secure: false,
    tier, name: "Demo-Pixel", discordControl, lastConnected: null, everOpen: true, identify: null, sessionAt } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
};
const way = "Für dieses Gerät nicht freigegeben – am PC unter Handy & Tablet → „Demo-Pixel“ → Einstellungen → Rechte → Discord bedienen freigeben.";

/** The device's Discord card in a card of `width` × `height` px (every box measures that, happy-dom lays nothing out). */
async function card({ discord = inCall(three), role = "remote", form = "phone", granted = true, width = 320, height = 180, controlMode, speaking = [], answers = {}, session }:
  { discord?: DiscordState; role?: HostRole; form?: DeviceLayout["form"]; granted?: boolean; width?: number; height?: number; speaking?: string[];
    controlMode?: DeviceLayout["controlMode"]; answers?: Record<string, unknown>; session?: number } = {}) {
  asRole(role);
  const profile = defaultProfile();
  profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), ...(controlMode ? { controlMode } : {}) }];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, discord, discordSpeaking: speaking } as Snapshot });
  const replies: Record<string, unknown> = { favorites: { channels: [] }, ...answers };
  fakeDeck.actions.run.mockImplementation(async (_method: string, args?: unknown) => replies[(args as { action: string }).action]);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<RemoteLinkContext.Provider value={role === "panel" ? null : link(granted, "control", session)}>
    <RefusalTextContext.Provider value={role === "panel" ? null : () => way}>
      <div className="app"><div className="grid-stack-item-content">{role === "panel" ? <DiscordWidget /> : <DiscordCard />}</div></div>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
}
/** What was sent to the PC's Discord, without what the card and its menu only read. */
const runs = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "discord.action").map(([, args]) => args)
  .filter((args) => !["favorites", "servers"].includes((args as { action: string }).action));
const person = (name: string) => [...document.querySelectorAll<HTMLElement>(".device-voice .voice-member")].find((li) => li.getAttribute("aria-label")?.startsWith(name))!;
const cardEl = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const sheet = () => document.querySelector<HTMLElement>('[role="dialog"]');

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); setSelfMuteFlip(null); forgetPersonFlipsForTests(); forgetWayBackForTests(); forgetFavoritesForTests(); forgetServersForTests(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); setLanguage("de"); });

describe("Discord on the PC's panel", () => {
  it("is unchanged: no person switches, no small red leave button, nothing marked", async () => {
    await card({ role: "panel" });
    expect(document.querySelector(".direct-person, .direct-leave, .discord-key, .plus-chip")).toBeNull();
    expect(queryByRole("button", "Alex für dich stummschalten")).toBeNull();
    expect(cardEl().dataset.controlStyle).toBeUndefined();
  });

  it.each([["de", "Gespräch", "3 im Sprachkanal"], ["en", "Call", "3 in the voice channel"]] as const)("has words for a call Discord gives no name, on its card and its page (%s)", async (language, name, count) => {
    setLanguage(language);
    asRole("panel");
    fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot, discord: { ...inCall(three), voice: { id: "hc1", name: null, voice_states: three } }, discordSpeaking: [] } as Snapshot });
    await render(<ModePage mode="discord" onOpen={() => undefined} />);
    expect(document.querySelector(".discord-profile strong")?.textContent).toBe(name);
    expect(document.querySelector(".discord-status-card .stat-detail")?.textContent).toBe(count);
  });

  it("shows the time of the call from its beginning, whenever the page opens and however often it is left", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-22T20:00:00Z") });
    try {
      const time = () => document.querySelector(".discord-status-card .stat-value")?.textContent;
      const page = async (since?: string) => {
        cleanup();
        asRole("panel");
        const voice = { id: "hc1", name: "Lounge", voice_states: three, ...(since ? { since } : {}) };
        fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot, discord: { ...inCall(three), voice }, discordSpeaking: [] } as Snapshot });
        await render(<ModePage mode="discord" onOpen={() => undefined} />);
      };
      await page("2026-12-22T19:47:26+00:00");
      expect(time()).toBe("12:34");
      await act(async () => { vi.advanceTimersByTime(2000); });
      expect(time()).toBe("12:36");
      // Another view in between: the time went on.
      cleanup();
      vi.advanceTimersByTime(60_000);
      await page("2026-12-22T19:47:26+00:00");
      expect(time()).toBe("13:36");
      await page("2026-12-22T18:30:00+00:00");
      expect(time()).toBe("1:31:02");
      // A PC that does not say since when (an older one): no invented time.
      await page();
      expect(time()).toBe("—");
    } finally { vi.useRealTimers(); }
  });
});

describe("Discord with the direct controls on a phone", () => {
  it("mutes another person for you with a tap, flipped at once, and back with a second tap", async () => {
    await card();
    expect(cardEl().dataset.controlStyle).toBe("direct");
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    const alex = getByRole("button", "Alex für dich stummschalten");
    expect(alex.getAttribute("aria-pressed")).toBe("false");
    await click(alex);
    expect(runs()).toEqual([{ action: "userMute", id: "u-2", mute: true }]);
    expect(getByRole("button", "Alex für dich stummschalten").getAttribute("aria-pressed")).toBe("true");
    expect(person("Alex").getAttribute("aria-label")).toBe("Alex, für dich stumm");
    expect(person("Alex").querySelectorAll(".voice-badge")).toHaveLength(1);
    // Only the own avatar is the microphone; nobody else changed.
    expect(getByRole("button", "Mikro stumm – Demo (du)").getAttribute("aria-pressed")).toBe("false");
    expect(person("Bea").getAttribute("aria-label")).toBe("Bea");
  });

  it("follows the PC's local mute and unmutes with the next tap", async () => {
    await card({ discord: inCall([three[0], member("u-2", "Alex", { mute: true }), three[2]]), answers: { userMute: true } });
    expect(person("Alex").getAttribute("aria-label")).toBe("Alex, für dich stumm");
    await click(getByRole("button", "Alex für dich stummschalten"));
    expect(runs()).toEqual([{ action: "userMute", id: "u-2", mute: false }]);
  });

  it("takes the flip back when the PC refused, and names the way without the right instead of sending", async () => {
    await card();
    await click(getByRole("button", "Bea für dich stummschalten"));
    expect(runs()).toEqual([{ action: "userMute", id: "u-3", mute: true }]);
    expect(getByRole("button", "Bea für dich stummschalten").getAttribute("aria-pressed")).toBe("false");
    cleanup();
    await card({ granted: false });
    await click(getByRole("button", "Bea für dich stummschalten"));
    expect(runs()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way);
    // No buttons without the right (the card stays calm); the people still say why.
    expect(queryByRole("button", "Gespräch verlassen")).toBeNull();
    expect(queryByRole("button", "Ton aus")).toBeNull();
  });

  it("shows the people that fit and \"+N\" for the rest; the sheet lists everyone with the same taps", async () => {
    await card({ discord: inCall(five), width: 336, height: 120 });
    const shown = document.querySelectorAll(".device-voice .voice-member").length;
    expect(shown).toBeGreaterThan(0);
    const more = getByRole("button", `${5 - shown} weitere anzeigen`);
    // It shows while somebody behind it speaks.
    expect(more.closest("li")!.hasAttribute("data-speaking")).toBe(false);
    await click(more);
    const dialog = sheet()!;
    expect(dialog.getAttribute("aria-labelledby")).toBeTruthy();
    expect(dialog.querySelector(".widget-sheet-title")?.textContent).toBe("Lounge");
    const rows = [...dialog.querySelectorAll<HTMLButtonElement>(".direct-person-row button")];
    expect(rows.map((b) => b.getAttribute("aria-label"))).toEqual(["Mikro stumm – Demo (du)", "Alex für dich stummschalten", "Bea für dich stummschalten",
      "Cem für dich stummschalten", "Dana für dich stummschalten"]);
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    await click(rows[4]);
    expect(runs()).toEqual([{ action: "userMute", id: "u-5", mute: true }]);
    expect(dialog.querySelectorAll<HTMLButtonElement>(".direct-person-row button")[4].getAttribute("aria-pressed")).toBe("true");
    // The leave button is in the sheet's head too.
    expect(dialog.querySelector(".widget-sheet-head .direct-leave")).not.toBeNull();
    cleanup();
    await card({ discord: inCall(five), width: 336, height: 120, speaking: ["u-5"] });
    expect(getByRole("button", `${5 - shown} weitere anzeigen`).closest("li")!.hasAttribute("data-speaking")).toBe(true);
  });

  it("gives a line of people the width they need, however their own is rounded", async () => {
    await card({ discord: inCall([...three, member("u-4", "Cem")]), width: 336, height: 269 });
    const { style } = document.querySelector<HTMLElement>(".device-voice")!, cell = parseFloat(style.getPropertyValue("--cell")), gap = parseFloat(style.columnGap), width = parseFloat(style.width);
    expect(Math.floor((width + gap) / (cell + gap))).toBe(4);
    const rule = cssRules(readFileSync(join(__dirname, "../remote/discordCard.css"), "utf8")).find(({ selector }) => selector === ".discord-main > .device-voice")!;
    expect(rule.declarations).toContainEqual(expect.objectContaining({ prop: "flex", value: "none" }));
  });

  it("leaves with the red button, once however often it is tapped, the way back in the toast", async () => {
    await card({ answers: { leave: true, join: true } });
    const leave = getByRole("button", "Gespräch verlassen");
    expect(leave.dataset.kind).toBe("leave");
    let left: (value: unknown) => void = () => undefined;
    fakeDeck.actions.run.mockImplementationOnce(() => new Promise((done) => { left = done; }));
    await click(leave);
    await click(leave);
    expect(runs()).toEqual([{ action: "leave" }]);
    await act(async () => { left(true); });
    const [text, action] = fakeDeck.actions.toast.mock.calls.at(-1) as [string, { label: string; run: () => void }];
    expect([text, action.label]).toEqual(["Gespräch „Lounge“ verlassen.", "Wieder beitreten"]);
    action.run();
    expect(runs().at(-1)).toEqual({ action: "join", id: "hc1" });
  });

  it("keeps „Wieder beitreten“ on the idle card for the rest of the minute the PC allows, not only in the short notice", async () => {
    const start = Date.now();
    await card({ answers: { leave: true, join: true } });
    await click(getByRole("button", "Gespräch verlassen"));
    cleanup();
    // The PC left the call: the card offers the way back as its first favourite.
    vi.spyOn(Date, "now").mockReturnValue(start + 40_000);
    await card({ discord: idle, width: 336, height: 180, answers: { join: true, favorites: { channels: [{ id: "hf0", name: "Musik", guildName: "Demo-Server" }] } } });
    const back = getByRole("button", "Lounge wieder beitreten");
    expect(back.parentElement!.firstElementChild).toBe(back);
    await click(back);
    expect(runs()).toEqual([{ action: "join", id: "hc1" }]);
    // Used once: gone.
    expect(queryByRole("button", "Lounge wieder beitreten")).toBeNull();
    // After the minute the PC allows it is not offered any more.
    cleanup();
    await card({ answers: { leave: true } });
    await click(getByRole("button", "Gespräch verlassen"));
    cleanup();
    vi.spyOn(Date, "now").mockReturnValue(start + 40_000 + 61_000);
    await card({ discord: idle, width: 336, height: 180 });
    expect(queryByRole("button", "Lounge wieder beitreten")).toBeNull();
  });

  it("offers the way back only in the session that left: the PC keeps it for that one", async () => {
    const left = async () => { await card({ session: 1_000, answers: { leave: true } }); await click(getByRole("button", "Gespräch verlassen")); cleanup(); };
    const offered = async (session: number) => { await card({ discord: idle, width: 336, height: 180, session }); const back = queryByRole("button", "Lounge wieder beitreten"); cleanup(); return !!back; };
    await left();
    expect(await offered(1_000)).toBe(true);
    // The phone was locked for a moment: the PC opened another session and refuses the old handle.
    expect(await offered(2_000)).toBe(false);
  });

  it.each([["de", "Gespräch verlassen", "Gespräch verlassen.", "Gespräch wieder beitreten"], ["en", "Leave call", "Left the call.", "Rejoin Call"]] as const)("leaves a call Discord gives no name with words of its own (%s)", async (language, leave, told, back) => {
    setLanguage(language);
    await card({ discord: { ...inCall(three), voice: { id: "hc1", name: null, voice_states: three } }, answers: { leave: true } });
    await click(getByRole("button", leave));
    expect(fakeDeck.actions.toast.mock.calls.at(-1)?.[0]).toBe(told);
    cleanup();
    await card({ discord: idle, width: 336, height: 180, answers: { join: true } });
    await click(getByRole("button", back));
    expect(runs()).toEqual([{ action: "join", id: "hc1" }]);
  });

  it("switches the sound, flipped at once, on your own avatar too", async () => {
    await card();
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    const sound = getByRole("button", "Ton aus");
    expect(sound.getAttribute("aria-pressed")).toBe("false");
    expect(person("Demo").getAttribute("aria-label")).toBe("Demo (du)");
    await click(sound);
    expect(runs()).toEqual([{ action: "deafen" }]);
    expect(getByRole("button", "Ton aus").getAttribute("aria-pressed")).toBe("true");
    expect(person("Demo").getAttribute("aria-label")).toBe("Demo (du), Ton aus");
  });

  it("flips the microphone's button and your own avatar together, whichever is tapped", async () => {
    await card();
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    const pressed = () => ["Mikro stumm", "Mikro stumm – Demo (du)"].map((name) => getByRole("button", name).getAttribute("aria-pressed"));
    expect(pressed()).toEqual(["false", "false"]);
    await click(getByRole("button", "Mikro stumm"));
    expect(pressed()).toEqual(["true", "true"]);
    expect(person("Demo").getAttribute("aria-label")).toBe("Demo (du), stumm");
    // The PC says the switch first and the person's state a moment later: nothing flips back in between.
    await act(async () => { fakeDeck.actions.patchSnapshot({ discord: { ...inCall(three), audio: { mute: true, deaf: false } } }); });
    expect(pressed()).toEqual(["true", "true"]);
    await click(getByRole("button", "Mikro stumm – Demo (du)"));
    expect(pressed()).toEqual(["false", "false"]);
    expect(runs()).toEqual([{ action: "mute" }, { action: "mute" }]);
  });

  it("hints once at the other people in the head line, until one of them or the hint is tapped", async () => {
    const hinted = () => document.querySelector<HTMLElement>(".hint-chip");
    await card({ answers: { userMute: true } });
    // Short words on the card, the whole sentence as its name.
    expect(hinted()!.textContent).toBe("Tippen: für dich stumm");
    expect(hinted()!.getAttribute("aria-label")).toBe("Tippen: für dich stumm. Tippe auf eine andere Person, um sie für dich stummzuschalten.");
    // It stands below the channel's name, in the place of how many are there.
    expect(hinted()!.closest(".remote-call-head")?.querySelector(".remote-call-name")?.textContent).toBe("Lounge");
    expect(document.querySelector(".remote-call-count")).toBeNull();
    await click(getByRole("button", "Alex für dich stummschalten"));
    expect(hinted()).toBeNull();
    expect(document.querySelector(".remote-call-count")).not.toBeNull();
    cleanup(); localStorage.clear(); forgetHintsForTests();
    await card();
    await click(hinted()!);
    expect(hinted()).toBeNull();
    expect([runs(), sheet()]).toEqual([[], null]);
    // Whoever opens the menu has found more than it says: the hint is done.
    cleanup(); localStorage.clear(); forgetHintsForTests();
    await card();
    expect(hinted()).not.toBeNull();
    await click(document.querySelector(".info-cover")!);
    expect([!!sheet(), hinted()]).toEqual([true, null]);
    // Alone there is nobody to mute, without the right it would promise too much, and a narrow head line has no room.
    for (const other of [{ discord: inCall(three.slice(0, 1)) }, { granted: false }, { width: 162, height: 157 }]) {
      cleanup(); localStorage.clear(); forgetHintsForTests();
      await card(other);
      expect(hinted()).toBeNull();
    }
  });

  it("shows everything in the device centre's preview but never sends", async () => {
    await card({ role: "preview" });
    await click(getByRole("button", "Alex für dich stummschalten"));
    await click(getByRole("button", "Gespräch verlassen"));
    await click(getByRole("button", "Ton aus"));
    expect(runs()).toEqual([]);
  });

  it("offers the PC's favourites as tiles outside a call; a tap joins, \"+N\" shows all of them in the menu", async () => {
    const channels = ["Lounge", "Spiele", "Musik", "Lernen", "Kino", "Schach", "Technik", "Ruhe", "Kochen", "Sport", "Reisen", "Kunst"]
      .map((name, i) => ({ id: `hf${i}`, name, guildName: "Demo-Server" }));
    // (Every box here measures 162 × 141, the tiles' room too.)
    await card({ discord: idle, width: 162, height: 141, answers: { favorites: { channels }, join: true } });
    const tiles = [...document.querySelectorAll<HTMLButtonElement>(".discord-main .deck-tile")];
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.length).toBeLessThan(12);
    await click(getByRole("button", "Lounge auf Demo-Server beitreten"));
    expect(runs()).toEqual([{ action: "join", id: "hf0" }]);
    await click(getByRole("button", `${12 - tiles.length} weitere anzeigen`));
    expect([...sheet()!.querySelectorAll(".even-sheet button")].map((b) => b.getAttribute("aria-label")))
      .toEqual(channels.map((c) => `${c.name} auf Demo-Server beitreten`));
    // The microphone and the sound stay switchable outside a call.
    expect(getByRole("button", "Mikro stumm").getAttribute("aria-pressed")).toBe("false");
    expect(getByRole("button", "Ton aus")).not.toBeNull();
  });

  it("says calmly when the favourites could not be read – never that there are none – and reads them again", async () => {
    await card({ discord: idle, width: 336, height: 180, answers: { favorites: undefined } });
    await click(document.querySelector(".info-cover")!);
    expect(sheet()!.textContent).toContain("Favoriten nicht geladen");
    expect(sheet()!.textContent).not.toContain("Noch keine Favoriten");
    await click(getByRole("button", "Schließen", sheet()!));
    const channels = [{ id: "hf0", name: "Lounge", guildName: "Demo-Server" }];
    fakeDeck.actions.run.mockImplementation(async (_method: string, args?: unknown) =>
      (args as { action: string }).action === "favorites" ? { channels } : undefined);
    await click(getByRole("button", "Favoriten nicht geladen – erneut versuchen"));
    expect(getByRole("button", "Lounge auf Demo-Server beitreten")).not.toBeNull();
    expect(queryByRole("button", "Favoriten nicht geladen – erneut versuchen")).toBeNull();
  });
});

describe("the people on a card of any size", () => {
  const sizes = [["phone", 162, 213], ["phone", 336, 325], ["phone", 336, 662], ["phone", 616, 218], ["tablet", 382, 177], ["tablet", 420, 260], ["tablet", 776, 560]] as const;
  const names = () => allByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);

  it("can all be tapped, on a large card as on a small one, each on a finger's place", async () => {
    for (const [form, width, height] of sizes) {
      const at = `${form} ${width}×${height}`;
      await card({ form, width, height });
      expect(cardEl().dataset.controlStyle, at).toBe("direct");
      expect(names(), at).toEqual(expect.arrayContaining(["Mikro stumm – Demo (du)", "Alex für dich stummschalten", "Bea für dich stummschalten", "Mikro stumm", "Ton aus", "Gespräch verlassen"]));
      const { style } = document.querySelector<HTMLElement>(".device-voice")!;
      for (const side of ["--cell", "--cell-high"]) expect(parseFloat(style.getPropertyValue(side)), `${at} ${side}`).toBeGreaterThan(43.5);
      cleanup();
      // Without the right they stay, and a tap names the way to it.
      await card({ form, width, height, granted: false });
      expect(document.querySelector(".discord-keys"), at).toBeNull();
      await click(getByRole("button", "Alex für dich stummschalten"));
      expect(runs(), at).toEqual([]);
      expect(fakeDeck.actions.toast, at).toHaveBeenCalledWith(way);
      cleanup();
    }
  });

  it("only show with the setting „Knöpfe wie am PC“; the three buttons stay, in and outside a call", async () => {
    for (const [form, width, height] of sizes) {
      const at = `${form} ${width}×${height}`, look = { form, width, height, controlMode: "buttons" } as const;
      await card(look);
      expect(cardEl().dataset.controlStyle, at).toBe("normal");
      expect(document.querySelectorAll(".voice-member"), at).toHaveLength(3);
      expect(names(), at).toEqual(["Lounge, 3 im Sprachkanal · Server & Kanäle", "Mikro stumm", "Ton aus", "Gespräch verlassen"]);
      expect(document.querySelector(".direct-person, .direct-leave"), at).toBeNull();
      cleanup();
      await card({ ...look, discord: idle });
      expect(names()[0], at).toMatch(/^Kein Gespräch aktiv(, Demo)? · Server & Kanäle$/);
      expect(names().slice(1), at).toEqual(["Alle Server – Kanal wählen", "Mikro stumm", "Ton aus", "Einem Sprachkanal beitreten"]);
      cleanup();
      await card({ ...look, granted: false });
      expect(names(), at).toEqual([]);
      cleanup();
    }
  });
});

describe("the direct parts' stylesheet", () => {
  it("gives the sheet's leave button a finger's size and never lets the card scroll", () => {
    const rules = cssRules(readFileSync(join(__dirname, "discordCallDirect.css"), "utf8"));
    const target = rules.find((r) => r.selector === ".direct-leave")?.declarations ?? [];
    expect(target).toEqual(expect.arrayContaining([{ prop: "width", value: "44px", important: false }, { prop: "height", value: "44px", important: false }]));
    expect(rules.flatMap((r) => r.declarations.filter((d) => d.prop.startsWith("overflow") && /auto|scroll/.test(d.value)))).toEqual([]);
    expect(rules.flatMap((r) => r.declarations.map((d) => d.prop)).filter((p) => p.startsWith("-webkit-") || p.startsWith("-ms-"))).toEqual([]);
  });
});
