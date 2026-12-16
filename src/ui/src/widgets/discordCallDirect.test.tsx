// Discord's direct controls on a device (lane L9d, "Das Ding selbst ist der Knopf"): the device's card head and people
// (remote/RemoteWidgets.tsx DiscordCall) with the direct controls – tap another person = muted for you on the PC
// (Discord's local mute, host "userMute"), "+N" opens the sheet with everyone (the only place that scrolls), the small
// red leave button top right with the way back in the toast, the sound switch in the head, the PC's favourites as chips
// outside a call. A tablet card with room keeps the device's normal buttons (remote/DiscordControls.tsx); the PC's panel
// is unchanged. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile } from "../profile";
import { DiscordCall } from "../remote/RemoteWidgets";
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
const link = (discordControl: boolean, tier: LinkState["tier"] = "control"): RemoteLink => {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["discordVoice"], secure: false,
    tier, name: "Demo-Pixel", discordControl, lastConnected: null, everOpen: true, identify: null } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
};
const way = "Für dieses Gerät nicht freigegeben – am PC unter Geräte & Layouts → „Demo-Pixel“ → Rechte → Discord bedienen freigeben.";

/** The device's Discord card in a card of `width` × `height` px (every box measures that, happy-dom lays nothing out). */
async function card({ discord = inCall(three), role = "remote", form = "phone", granted = true, width = 320, height = 180, controlMode, answers = {} }:
  { discord?: DiscordState; role?: HostRole; form?: DeviceLayout["form"]; granted?: boolean; width?: number; height?: number;
    controlMode?: DeviceLayout["controlMode"]; answers?: Record<string, unknown> } = {}) {
  asRole(role);
  const profile = defaultProfile();
  profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), ...(controlMode ? { controlMode } : {}) }];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, discord, discordSpeaking: [] } as Snapshot });
  const replies: Record<string, unknown> = { favorites: { channels: [] }, ...answers };
  fakeDeck.actions.run.mockImplementation(async (_method: string, args?: unknown) => replies[(args as { action: string }).action]);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<RemoteLinkContext.Provider value={role === "panel" ? null : link(granted)}>
    <RefusalTextContext.Provider value={role === "panel" ? null : () => way}>
      <div className="app"><div className="grid-stack-item-content">{role === "panel" ? <DiscordWidget /> : <DiscordCall />}</div></div>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
}
const runs = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "discord.action").map(([, args]) => args)
  .filter((args) => (args as { action: string }).action !== "favorites");
const person = (name: string) => [...document.querySelectorAll<HTMLElement>(".device-voice .voice-member")].find((li) => li.getAttribute("aria-label")?.startsWith(name))!;
const cardEl = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const sheet = () => document.querySelector<HTMLElement>('[role="dialog"]');

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); setSelfMuteFlip(null); forgetPersonFlipsForTests(); forgetWayBackForTests(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("Discord on the PC's panel", () => {
  it("is unchanged: no person switches, no small red leave button, nothing marked", async () => {
    await card({ role: "panel" });
    expect(document.querySelector(".direct-person, .direct-leave, .direct-sound, .plus-chip")).toBeNull();
    expect(queryByRole("button", "Alex für dich stummschalten")).toBeNull();
    expect(cardEl().dataset.controlStyle).toBeUndefined();
  });
});

describe("Discord with the direct controls on a phone", () => {
  it("mutes another person for you with a tap, flipped at once, and back with a second tap", async () => {
    await card();
    expect(cardEl().dataset.controlStyle).toBe("direct");
    // The direct level has no row of buttons: the head and the people are the controls.
    expect(document.querySelector(".remote-call-controls")).toBeNull();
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
    // No head switches without the right (the card stays calm); the people still say why.
    expect(queryByRole("button", "Gespräch verlassen")).toBeNull();
    expect(queryByRole("button", "Ton aus")).toBeNull();
  });

  it("shows the people that fit and \"+N\" for the rest; the sheet lists everyone with the same taps", async () => {
    await card({ discord: inCall(five), width: 160, height: 60 });
    const shown = document.querySelectorAll(".device-voice .voice-member").length;
    expect(shown).toBeGreaterThan(0);
    const more = getByRole("button", `${5 - shown} weitere anzeigen`);
    // Never a scrolling list on the card.
    expect(document.querySelector(".device-voice-room")).not.toBeNull();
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
  });

  it("leaves with the small red button top right, the way back in the toast", async () => {
    await card({ answers: { leave: true, join: true } });
    const leave = getByRole("button", "Gespräch verlassen");
    expect(leave.closest(".remote-call-head")).not.toBeNull();
    expect(leave.classList.contains("direct-leave")).toBe(true);
    await click(leave);
    expect(runs()).toEqual([{ action: "leave" }]);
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
    // The PC left the call: the idle card offers the way back first in its chips' row.
    vi.spyOn(Date, "now").mockReturnValue(start + 40_000);
    await card({ discord: idle, width: 400, height: 44, answers: { join: true } });
    const back = getByRole("button", "Lounge wieder beitreten");
    expect(back.closest(".direct-chips")).not.toBeNull();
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
    await card({ discord: idle, width: 400, height: 44 });
    expect(queryByRole("button", "Lounge wieder beitreten")).toBeNull();
  });

  it("switches the sound with the head's 🎧, flipped at once", async () => {
    await card();
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    const sound = getByRole("button", "Ton aus");
    expect(sound.closest(".remote-call-head")).not.toBeNull();
    expect(sound.getAttribute("aria-pressed")).toBe("false");
    await click(sound);
    expect(runs()).toEqual([{ action: "deafen" }]);
    expect(getByRole("button", "Ton aus").getAttribute("aria-pressed")).toBe("true");
  });

  it("hints once at the other people, after the own hint, in the head line's count", async () => {
    await card({ answers: { userMute: true } });
    await click(getByRole("button", "Tippe auf dich, um dein Mikrofon stummzuschalten."));
    const hint = getByRole("button", "Tippe auf eine andere Person, um sie für dich stummzuschalten.");
    expect(hint.closest(".remote-call-head")).not.toBeNull();
    await click(getByRole("button", "Alex für dich stummschalten"));
    expect(queryByRole("button", "Tippe auf eine andere Person, um sie für dich stummzuschalten.")).toBeNull();
    expect(document.querySelector(".remote-call-count")).not.toBeNull();
  });

  it("lets the count and the hint yield before the head's two 44 px buttons, never the channel (text 1.4, fit FF2)", async () => {
    // At text 1.4 the full count ("5 in voice channel") or the hint pushed 🎧 and the leave button 21–29 px out of the card
    // and squeezed the channel's name away (FIT report). Now the slot after the name takes only the room left (basis 0, so
    // the name keeps its text first): the short count (symbol and number) where it fits, else nothing (its name stays).
    await card();
    const head = document.querySelector<HTMLElement>(".remote-call-head")!;
    expect([...head.children].slice(1).map((e) => e.className)).toEqual(["remote-call-name", "hint-chip", "direct-call-actions"]);
    const rules = cssRules(readFileSync(join(__dirname, "discordCallDirect.css"), "utf8"));
    const decl = (selector: string, context: string[] = []) =>
      rules.find((r) => r.selector === selector && JSON.stringify(r.context) === JSON.stringify(context))?.declarations.map((d) => `${d.prop}: ${d.value}`) ?? [];
    expect(decl(".remote-call[data-direct] .remote-call-head > :is(.remote-call-count,.hint-chip)"))
      .toEqual(["flex: 9 1 0", "min-width: 0", "overflow: hidden", "container-type: inline-size"]);
    expect(decl(".direct-call-actions")).toContain("flex: none");
    expect(decl(".remote-call[data-direct] .remote-call-count-full")).toEqual(["display: none"]);
    expect(decl(".remote-call[data-direct] .remote-call-count-short")).toEqual(["display: inline-flex"]);
    // The slot's own width decides (em: its text size, so text 1.4 counts): nothing below 2.6em.
    expect(decl(".remote-call[data-direct] :is(.remote-call-count-short,.hint-chip-pill)", ["@container (width < 2.6em)"])).toEqual(["visibility: hidden"]);
    // The count keeps its whole sentence as its name.
    await click(getByRole("button", "Tippe auf dich, um dein Mikrofon stummzuschalten."));
    await click(getByRole("button", "Tippe auf eine andere Person, um sie für dich stummzuschalten."));
    expect(head.querySelector(".remote-call-count")?.getAttribute("aria-label")).toBe("3 im Sprachkanal");
  });

  it("shows everything in the device centre's preview but never sends", async () => {
    await card({ role: "preview" });
    await click(getByRole("button", "Alex für dich stummschalten"));
    await click(getByRole("button", "Gespräch verlassen"));
    await click(getByRole("button", "Ton aus"));
    expect(runs()).toEqual([]);
  });

  it("offers the PC's favourites as chips outside a call; a tap joins, \"+N\" shows all", async () => {
    const channels = ["Lounge", "Spiele", "Musik", "Lernen", "Kino"].map((name, i) => ({ id: `hf${i}`, name, guildName: "Demo-Server" }));
    // The chips' row is one line of 44 px (discordCallDirect.css); every box here measures 300 × 44.
    await card({ discord: idle, width: 300, height: 44, answers: { favorites: { channels }, join: true } });
    const chips = [...document.querySelectorAll<HTMLButtonElement>(".direct-chip")];
    expect(chips.length).toBeGreaterThan(0);
    expect(chips.length).toBeLessThan(5);
    await click(getByRole("button", "Lounge auf Demo-Server beitreten"));
    expect(runs()).toEqual([{ action: "join", id: "hf0" }]);
    await click(getByRole("button", `${5 - chips.length} weitere anzeigen`));
    expect([...sheet()!.querySelectorAll(".direct-chip-row button")].map((b) => b.getAttribute("aria-label")))
      .toEqual(channels.map((c) => `${c.name} auf Demo-Server beitreten`));
    // The microphone and the sound stay switchable outside a call.
    expect(getByRole("button", "Mikro stumm").getAttribute("aria-pressed")).toBe("false");
    expect(getByRole("button", "Ton aus")).not.toBeNull();
  });

  it("says calmly when the favourites could not be read – never „Favoriten merkst du am PC.“ – and reads them again", async () => {
    await card({ discord: idle, width: 300, height: 44, answers: { favorites: undefined } });
    expect(document.querySelector(".direct-chips small")).toBeNull();
    const channels = [{ id: "hf0", name: "Lounge", guildName: "Demo-Server" }];
    fakeDeck.actions.run.mockImplementation(async (_method: string, args?: unknown) =>
      (args as { action: string }).action === "favorites" ? { channels } : undefined);
    await click(getByRole("button", "Favoriten nicht geladen – erneut versuchen"));
    expect(getByRole("button", "Lounge auf Demo-Server beitreten")).not.toBeNull();
    expect(queryByRole("button", "Favoriten nicht geladen – erneut versuchen")).toBeNull();
  });
});

describe("Discord with the normal controls on a device", () => {
  it("keeps the device's button row on a tablet card with room (DiscordControls.tsx), in and outside a call", async () => {
    await card({ form: "tablet", width: 420, height: 260 });
    expect(cardEl().dataset.controlStyle).toBe("normal");
    expect(document.querySelector(".remote-call-controls .discord-controls")).not.toBeNull();
    expect(allByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Mikro stumm", "Ton aus", "Gespräch verlassen"]);
    expect(document.querySelector(".direct-person, .direct-leave")).toBeNull();
    cleanup();
    await card({ discord: idle, form: "tablet", width: 420, height: 260 });
    expect(document.querySelector(".discord-idle .discord-controls")).not.toBeNull();
  });

  it("keeps the read-only card without the right", async () => {
    await card({ form: "tablet", width: 420, height: 260, granted: false });
    expect(document.querySelector(".discord-controls")).toBeNull();
    expect(allByRole("button")).toEqual([]);
  });
});

describe("the direct parts' stylesheet", () => {
  it("gives the head's switches a finger's size and never lets the card scroll", () => {
    const rules = cssRules(readFileSync(join(__dirname, "discordCallDirect.css"), "utf8"));
    const target = rules.find((r) => r.selector.includes(".direct-call-actions > button"))?.declarations ?? [];
    expect(target).toEqual(expect.arrayContaining([{ prop: "width", value: "44px", important: false }, { prop: "height", value: "44px", important: false }]));
    expect(rules.flatMap((r) => r.declarations.filter((d) => d.prop.startsWith("overflow") && /auto|scroll/.test(d.value)))).toEqual([]);
    expect(rules.flatMap((r) => r.declarations.map((d) => d.prop)).filter((p) => p.startsWith("-webkit-") || p.startsWith("-ms-"))).toEqual([]);
  });

  it("lets a favourite chip shrink beside \"+N\" in a row narrower than one chip (fitCount keeps one, lane L9l)", () => {
    const rules = cssRules(readFileSync(join(__dirname, "discordCallDirect.css"), "utf8"));
    const of = (selector: string) => rules.find((r) => r.selector.trim() === selector)?.declarations ?? [];
    expect(of(".direct-chip")).toEqual(expect.arrayContaining([{ prop: "flex", value: "0 1 124px", important: false }, { prop: "min-width", value: "0", important: false }]));
    expect(of(".direct-chips > .plus-chip")).toEqual([{ prop: "flex", value: "none", important: false }]);
  });
});
