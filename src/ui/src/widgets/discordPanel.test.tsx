// The Discord card on the PC (DiscordPanel.tsx) and its way to the Discord window with the servers and channels, in a call and
// outside one, on every size and without the card's title row. Where its parts stand: discordDeck.test.ts. Invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, click, nameOf, queryByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import type { DiscordState, Snapshot } from "../types";
import { forgetGuildsForTests } from "../discord/panelDiscord";
import { forgetPeopleForTests } from "../discord/people";
import { forgetSittingForTests } from "../discord/sitting";
import { DiscordWidget } from "./Discord";

const idle: DiscordState = { ready: true, user: { id: "u-self", username: "demo", global_name: "Demo" }, audio: { mute: false, deaf: false } };
const person = (id: string, name: string) => ({ user: { id, username: name.toLowerCase(), global_name: name }, voice_state: {} }) as never;
const inCall: DiscordState = { ...idle, voice: { id: "c1", name: "Lounge", voice_states: [person("u-self", "Demo"), person("u-2", "Alex")] } };
/** Rooms of the card in the windows of small and large panels (px): stacked, beside each other, low, and a bar's. */
const sizes = [[460, 339], [267, 188], [1206, 188], [167, 107], [734, 92], [167, 64], [438, 89], [317, 50], [559, 36], [1406, 36]] as const;
const open = vi.fn();
/** `leads`: the card has a window to open, as on a page of the PC (Grid.tsx). */
async function card(discord: DiscordState, [width, height]: readonly [number, number], leads = true) {
  fakeDeck.reset({ snapshot: { ...emptySnapshot, discord, discordSpeaking: ["u-2"] } as Snapshot });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<DiscordWidget onOpen={leads ? open : undefined} />);
}
const asked = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "discord.action").map(([, args]) => (args as { action?: string } | undefined)?.action).filter((action) => action !== "servers");

beforeEach(() => { open.mockClear(); forgetGuildsForTests(); forgetSittingForTests(); asRole("panel"); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("the Discord card on the PC leads to the window with the servers", () => {
  it.each([["in a call", inCall], ["outside one", idle]] as const)("%s, on every size", async (_, discord) => {
    for (const size of sizes) {
      const at = size.join("×");
      await card(discord, size);
      const ways = allByRole("button").filter((button) => /(Kanal wählen( \+\d+)?|Discord-Fenster öffnen)$/.test(nameOf(button)));
      expect(ways, at).toHaveLength(1);
      await click(ways[0]);
      expect([at, open.mock.calls.length, asked()]).toEqual([at, 1, []]);
      open.mockClear();
      cleanup();
    }
  });

  it("in a call from the card itself, with a „›“ behind the name; the switches keep to what they do", async () => {
    await card(inCall, [460, 339]);
    const way = queryByRole("button", "Lounge, 2 im Kanal – Discord-Fenster öffnen")!;
    expect(way.className).toBe("info-cover");
    // The names under it cannot be hovered: it says them itself.
    expect(way.title).toBe("Lounge, 2 im Kanal – Discord-Fenster öffnen");
    const name = document.querySelector(".deck-head strong")!;
    expect([name.textContent, !!name.querySelector(".info-cue")]).toEqual(["Lounge", true]);
    fakeDeck.actions.run.mockImplementation(async () => true);
    await click(queryByRole("button", "Mikro stumm")!);
    await click(queryByRole("button", "Gespräch verlassen")!);
    expect([asked(), open.mock.calls.length]).toEqual([["mute", "leave"], 0]);
  });

  it("as a fourth switch where a low card has no room for the call's name", async () => {
    await card(inCall, [559, 36]);
    expect(document.querySelector(".deck-head, .info-cover")).toBeNull();
    expect([...document.querySelectorAll(".deck-keys button")].map(nameOf)).toEqual(["Mikro stumm", "Ton aus", "Gespräch verlassen", "Kanal wählen"]);
  });

  it("shows the others as faces on every size, a tap mutes them for you; you are on the microphone's key", async () => {
    for (const size of [[460, 339], [267, 188], [734, 92]] as const) {
      const at = size.join("×");
      await card(inCall, size);
      expect([at, allByRole("slider").length, document.querySelectorAll(".dc-person").length, !!queryByRole("button", "Mikro stumm")!.querySelector(".dc-face")]).toEqual([at, 0, 1, true]);
      await click(queryByRole("button", "Alex für dich stummschalten")!);
      expect([at, fakeDeck.actions.run.mock.calls.at(-1)?.[1]]).toEqual([at, { action: "userMute", id: "u-2", mute: true }]);
      cleanup(); forgetPeopleForTests();
    }
  });

  it("says the name whole before how long the call goes on, and the line below it always has its full text", async () => {
    const long = { ...inCall, voice: { ...inCall.voice!, name: "Spieleabend", since: new Date().toISOString(), guild: { id: "2001", name: "Offizieller Community-Server", icon: null } } };
    await card(long, [460, 339]);
    expect([!!document.querySelector(".deck-head .dc-time"), document.querySelector(".deck-head small")?.getAttribute("title")]).toEqual([true, "Offizieller Community-Server"]);
    cleanup();
    await card(long, [160, 320]);
    expect(document.querySelector(".deck-head strong")?.textContent).toBe("Spieleabend");
    expect(document.querySelector(".deck-head .dc-time")).toBeNull();
  });

  it("has the server's logo and name in a call, and never Discord's own logo as if it were one", async () => {
    await card({ ...inCall, voice: { ...inCall.voice!, guild: { id: "2001", name: "Spieleabend", icon: "data:image/png;base64,AAAA" } } }, [460, 339]);
    expect([document.querySelector(".deck-picture img")?.getAttribute("src"), document.querySelector(".deck-head")!.textContent]).toEqual(["data:image/png;base64,AAAA", expect.stringContaining("Spieleabend")]);
    cleanup();
    await card(inCall, [460, 339]);
    expect(document.querySelector(".deck-picture")).toBeNull();
  });

  it("only where there is a window to open", async () => {
    for (const size of [[460, 339], [559, 36]] as const) {
      await card(inCall, size, false);
      expect(allByRole("button").map(nameOf).filter((name) => !/Demo|Alex/.test(name)), size.join("×")).toEqual(["Mikro stumm", "Ton aus", "Gespräch verlassen"]);
      expect(document.querySelector(".info-cover, .info-cue")).toBeNull();
      cleanup();
    }
  });
});
