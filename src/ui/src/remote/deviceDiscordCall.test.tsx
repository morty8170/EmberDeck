// The people of a call on a phone or tablet (DiscordCard.tsx) in every size of the card: round faces, a tap on one = muted for you on
// the PC (Discord's local mute, host "userMute"), "+N" opens the menu with everyone (the only place that scrolls), leaving shows its
// way back in the toast, the PC's favourites are tiles outside a call. Your own picture is on the microphone's key; your face stands
// among the others only in the menu, and on the card while nobody else is there. All of it looks and works the same with the setting
// „Knöpfe wie am PC“. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { setLanguage } from "../i18n";
import { defaultProfile } from "../profile";
import { forgetWayBackForTests } from "../discord/calls";
import { forgetOwnVoiceForTests } from "../discord/ownVoice";
import { forgetPeopleForTests } from "../discord/people";
import { forgetSittingForTests } from "../discord/sitting";
import { forgetFavoritesForTests, forgetServersForTests } from "./deviceDiscord";
import { DiscordCard } from "./DiscordCard";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteLinkContext } from "./useLink";
import { emptySnapshot } from "../snapshotStore";
import { cssRules } from "../test/cssRules";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DeviceLayout, DiscordState, DiscordVoiceMember, Snapshot } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { forgetHintsForTests } from "../widgets/direct/OnceHint";

const member = (id: string, name: string, extra: Partial<DiscordVoiceMember> = {}): DiscordVoiceMember =>
  ({ user: { id, username: name.toLowerCase(), global_name: name }, voice_state: { self_mute: false, self_deaf: false }, ...extra } as DiscordVoiceMember);
const three = [member("u-self", "Demo"), member("u-2", "Alex"), member("u-3", "Bea")];
const crowd = [...three, ...["Cem", "Dana", "Eli", "Finn", "Gwen", "Hana", "Ivo", "Jule", "Kai"].map((name, i) => member(`u-${i + 4}`, name))];
const inCall = (people: DiscordVoiceMember[], deaf = false): DiscordState => ({ ready: true, user: { id: "u-self", username: "demo", global_name: "Demo" },
  audio: { mute: false, deaf }, voice: { id: "hc1", name: "Lounge", voice_states: people } });
const idle: DiscordState = { ready: true, user: { id: "u-self", username: "demo", global_name: "Demo" }, audio: { mute: false, deaf: false } };
const link = (discordControl: boolean, tier: LinkState["tier"] = "control", sessionAt?: number): RemoteLink => {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["discordVoice"], secure: false,
    tier, name: "Demo-Pixel", discordControl, lastConnected: null, everOpen: true, identify: null, sessionAt } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
};
const way = "Für dieses Gerät nicht freigegeben – am PC unter Handy & Tablet → „Demo-Pixel“ → Einstellungen → Rechte → Discord bedienen freigeben.";

/** The device's Discord card – low, so its people are faces beside the keys, unless it is given another size – in a card of `width` × `height` px (every box measures that, happy-dom lays nothing out). */
async function card({ discord = inCall(three), role = "remote", form = "phone", granted = true, width = 407, height = 65, controlMode, speaking = [], answers = {}, session }:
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
      <div className="app"><div className="grid-stack-item-content"><DiscordCard /></div></div>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
}
/** What was sent to the PC's Discord, without what the card and its menu only read. */
const runs = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "discord.action").map(([, args]) => args)
  .filter((args) => !["favorites", "servers"].includes((args as { action: string }).action));
const person = (name: string) => [...document.querySelectorAll<HTMLElement>(".dc-person")].find((li) => li.getAttribute("aria-label")?.startsWith(name))!;
const sheet = () => document.querySelector<HTMLElement>('[role="dialog"]');

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); forgetOwnVoiceForTests(); forgetPeopleForTests(); forgetSittingForTests(); forgetWayBackForTests(); forgetFavoritesForTests(); forgetServersForTests(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); setLanguage("de"); });

describe("Discord with the direct controls on a phone", () => {
  it("mutes another person for you with a tap, flipped at once, and back with a second tap", async () => {
    await card();
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    const alex = getByRole("button", "Alex für dich stummschalten");
    expect(alex.getAttribute("aria-pressed")).toBe("false");
    await click(alex);
    expect(runs()).toEqual([{ action: "userMute", id: "u-2", mute: true }]);
    expect(getByRole("button", "Alex für dich stummschalten").getAttribute("aria-pressed")).toBe("true");
    expect(person("Alex").getAttribute("aria-label")).toBe("Alex, für dich stumm");
    expect(person("Alex").querySelectorAll(".dc-badge")).toHaveLength(1);
    // The own picture is on the microphone's key, not among the others; nothing else changed.
    expect([queryByRole("button", "Mikro stumm – Demo (du)"), getByRole("button", "Mikro stumm").getAttribute("aria-pressed"), !!getByRole("button", "Mikro stumm").querySelector(".dc-face")]).toEqual([null, "false", true]);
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
    await card({ discord: inCall(crowd), width: 162, height: 157 });
    const shown = document.querySelectorAll(".dc-stage .dc-person:not(:has(.dc-plus))").length;
    expect(shown).toBeGreaterThan(0);
    // (Eleven others: you are on the key.)
    const more = getByRole("button", `${11 - shown} weitere anzeigen`);
    // It shows while somebody behind it speaks.
    expect(more.querySelector("[data-speaking]")).toBeNull();
    await click(more);
    const dialog = sheet()!;
    expect(dialog.getAttribute("aria-labelledby")).toBeTruthy();
    expect(dialog.querySelector(".widget-sheet-title")?.textContent).toBe("Lounge");
    const rows = [...dialog.querySelectorAll<HTMLButtonElement>(".dc-person button")];
    expect(rows.map((b) => b.getAttribute("aria-label"))).toEqual(["Mikro stumm – Demo (du)", ...crowd.slice(1).map((m) => `${m.user.global_name} für dich stummschalten`)]);
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    await click(rows[4]);
    expect(runs()).toEqual([{ action: "userMute", id: "u-5", mute: true }]);
    expect(dialog.querySelectorAll<HTMLButtonElement>(".dc-person button")[4].getAttribute("aria-pressed")).toBe("true");
    // The leave button is in the sheet's head too.
    expect(dialog.querySelector(".widget-sheet-head .dc-leave")).not.toBeNull();
    cleanup();
    await card({ discord: inCall(crowd), width: 162, height: 157, speaking: ["u-12"] });
    expect(getByRole("button", `${11 - shown} weitere anzeigen`).querySelector("[data-speaking]")).not.toBeNull();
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
    expect(document.querySelector(".dc-near .dc-row-button")).toBe(back);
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

  it("switches the sound, flipped at once, on your own face too", async () => {
    await card({ discord: inCall(three.slice(0, 1)) });
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    const sound = getByRole("button", "Ton aus");
    expect(sound.getAttribute("aria-pressed")).toBe("false");
    expect(person("Demo").getAttribute("aria-label")).toBe("Demo (du)");
    await click(sound);
    expect(runs()).toEqual([{ action: "deafen" }]);
    expect(getByRole("button", "Ton aus").getAttribute("aria-pressed")).toBe("true");
    expect(person("Demo").getAttribute("aria-label")).toBe("Demo (du), Ton aus");
  });

  it("flips the microphone's key and your own face together, whichever is tapped", async () => {
    const alone = three.slice(0, 1);
    await card({ discord: inCall(alone) });
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    const pressed = () => ["Mikro stumm", "Mikro stumm – Demo (du)"].map((name) => getByRole("button", name).getAttribute("aria-pressed"));
    expect(pressed()).toEqual(["false", "false"]);
    await click(getByRole("button", "Mikro stumm"));
    expect(pressed()).toEqual(["true", "true"]);
    expect(person("Demo").getAttribute("aria-label")).toBe("Demo (du), stumm");
    // The PC says the switch first and the person's state a moment later: nothing flips back in between.
    await act(async () => { fakeDeck.actions.patchSnapshot({ discord: { ...inCall(alone), audio: { mute: true, deaf: false } } }); });
    expect(pressed()).toEqual(["true", "true"]);
    await click(getByRole("button", "Mikro stumm – Demo (du)"));
    expect(pressed()).toEqual(["false", "false"]);
    expect(runs()).toEqual([{ action: "mute" }, { action: "mute" }]);
  });

  it("hints once at the other people in the head line, until one of them or the hint is tapped", async () => {
    const hinted = () => document.querySelector<HTMLElement>(".hint-chip"), high = { width: 320, height: 180 };
    await card({ ...high, answers: { userMute: true } });
    // Short words on the card, the whole sentence as its name.
    expect(hinted()!.textContent).toBe("Tippen: für dich stumm");
    expect(hinted()!.getAttribute("aria-label")).toBe("Tippen: für dich stumm. Tippe auf eine andere Person, um sie für dich stummzuschalten.");
    // It stands below the channel's name, in the place of how many are there.
    expect(hinted()!.closest(".remote-call-head")?.querySelector(".remote-call-name")?.textContent).toBe("Lounge");
    expect(document.querySelector(".remote-call-count")).toBeNull();
    await click(getByRole("button", "Alex für dich stummschalten"));
    expect(hinted()).toBeNull();
    expect(document.querySelector(".remote-call-count")).not.toBeNull();
    cleanup(); localStorage.clear(); forgetHintsForTests(); forgetPeopleForTests();
    await card(high);
    await click(hinted()!);
    expect(hinted()).toBeNull();
    expect([runs(), sheet()]).toEqual([[], null]);
    // Whoever opens the menu has found more than it says: the hint is done.
    cleanup(); localStorage.clear(); forgetHintsForTests();
    await card(high);
    expect(hinted()).not.toBeNull();
    await click(document.querySelector(".info-cover")!);
    expect([!!sheet(), hinted()]).toEqual([true, null]);
    // Alone there is nobody to mute, without the right it would promise too much, and a narrow head line has no room.
    for (const other of [{ ...high, discord: inCall(three.slice(0, 1)) }, { ...high, granted: false }, { width: 162, height: 157 }]) {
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
    const tiles = [...document.querySelectorAll<HTMLButtonElement>(".discord-main .dc-channel button")];
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.length).toBeLessThan(12);
    await click(getByRole("button", "Lounge auf Demo-Server beitreten"));
    expect(runs()).toEqual([{ action: "join", id: "hf0" }]);
    const all = getByRole("button", "Alle Server – Kanal wählen");
    expect(all.textContent).toBe(`Alle Server +${12 - tiles.length}`);
    await click(all);
    expect([...sheet()!.querySelectorAll(".discord-part .dc-channel .dc-row-button")].map((b) => b.getAttribute("aria-label")))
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

  it("can all be tapped, on a large card as on a small one, and look the same with „Knöpfe wie am PC“", async () => {
    for (const [form, width, height] of sizes) for (const controlMode of [undefined, "buttons"] as const) {
      const at = `${form} ${width}×${height} ${controlMode}`;
      await card({ form, width, height, controlMode });
      expect(names(), at).toEqual(expect.arrayContaining(["Alex für dich stummschalten", "Bea für dich stummschalten", "Mikro stumm", "Ton aus", "Gespräch verlassen"]));
      cleanup();
      // Without the right they stay, and a tap names the way to it.
      await card({ form, width, height, controlMode, granted: false });
      expect(document.querySelector(".discord-keys"), at).toBeNull();
      await click(getByRole("button", "Alex für dich stummschalten"));
      expect(runs(), at).toEqual([]);
      expect(fakeDeck.actions.toast, at).toHaveBeenCalledWith(way);
      cleanup();
    }
  });

  it("have no volume of their own, however large the card is", async () => {
    await card({ width: 776, height: 560 });
    expect(allByRole("slider")).toEqual([]);
    expect([...document.querySelectorAll(".dc-person-words strong")].map((name) => name.textContent)).toEqual(["Alex", "Bea"]);
  });
});

describe("the stylesheet of the shared parts", () => {
  it("gives the leave button a finger's size and never lets a card scroll", () => {
    const rules = cssRules(readFileSync(join(__dirname, "../discord/discord.css"), "utf8")), target = rules.find((r) => r.selector === ".app .dc-leave")!.declarations;
    for (const side of ["width", "height"]) expect(parseFloat(target.find((d) => d.prop === side)!.value)).toBeGreaterThanOrEqual(44);
    // (The list of channels on the page, and the people where their place has no room for all: neither is ever on a card.)
    expect(rules.filter((r) => r.declarations.some((d) => d.prop.startsWith("overflow") && /auto|scroll/.test(d.value))).map((r) => r.selector).filter((one) => !/^\.dc-tree\b|^\.dc-persons\[data-flow\]/.test(one))).toEqual([]);
    expect(rules.flatMap((r) => r.declarations.map((d) => d.prop)).filter((p) => p.startsWith("-webkit-") || p.startsWith("-ms-"))).toEqual([]);
  });
});
