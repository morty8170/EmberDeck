// The mixer of a phone or tablet: every channel is a slider on its own surface and a tap mutes it; what does not fit is
// behind "+N" in a sheet with every channel. Invented devices and apps, handles like the host's.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { cardStyle, controlHint, drag, hold, MIC, onOpen, OUT, sets, sheet, showAudio, testAudio } from "../test/audioCard";
import { cleanup, click, getByRole, key, queryByRole } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import { forgetHintsForTests } from "./direct/OnceHint";

const everyone = ["Ausgabe", "Testspiel", "Spotify", "Discord", "Firefox", "Mikro"];
const names = (scope: ParentNode = document.querySelector(".mix-card")!) => [...scope.querySelectorAll(".mix-label")].map((n) => n.textContent);
const channel = (name: string) => getByRole("slider", `${name} Lautstärke`).closest<HTMLElement>(".mix-channel")!;
/** A quarter of the channel's way up, whichever way it runs. */
const raise = (el: HTMLElement) => el.dataset.axis === "x" ? drag(el, [0, 100], [15, 100], [25, 100]) : drag(el, [50, 150], [50, 135], [50, 125]);

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); onOpen.mockReset(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("the mixer card on a phone", () => {
  it("shows every channel where they fit; dragging one sets its volume, tapping it mutes it", async () => {
    await showAudio("mixer", { width: 300, height: 150 });
    expect(cardStyle()).toBe("direct");
    expect(names()).toEqual(everyone);
    const game = getByRole("slider", "Testspiel Lautstärke");
    expect(game.getAttribute("aria-orientation")).toBe("vertical");
    await drag(channel("Testspiel"), [50, 50], [50, 65], [50, 75]);
    expect(sets().at(-1)).toEqual({ deviceId: OUT, sessionId: "hSESSIONSPIEL0001", volume: 0.75 });
    await key(game, "ArrowDown");
    expect(sets().at(-1)).toEqual({ deviceId: OUT, sessionId: "hSESSIONSPIEL0001", volume: 0.74 });
    await click(getByRole("button", "Testspiel stummschalten"));
    expect(sets().at(-1)).toEqual({ deviceId: OUT, sessionId: "hSESSIONSPIEL0001", mute: true });
    // Muted at once, before the PC answers.
    expect(getByRole("button", "Testspiel: Stummschaltung aufheben").getAttribute("aria-pressed")).toBe("true");
    expect(channel("Testspiel").querySelector(".level-word")?.textContent).toBe("Stumm");
  });

  it("a muted app stays muted when its volume changes, as in Windows", async () => {
    const audio = testAudio();
    audio.sessions[0].mute = true;
    await showAudio("mixer", { width: 300, height: 150, audio });
    await key(getByRole("slider", "Testspiel Lautstärke"), "ArrowDown");
    expect(sets()).toEqual([{ deviceId: OUT, sessionId: "hSESSIONSPIEL0001", volume: 0.99 }]);
    expect(channel("Testspiel").dataset.muted).toBe("true");
  });

  it("“+N” opens the sheet with every channel sideways, and the focus comes back to it", async () => {
    await showAudio("mixer", { width: 150, height: 150 });
    // The output, the first app and the microphone; the rest is behind "+N".
    expect(names()).toEqual(["Ausgabe", "Testspiel", "Mikro"]);
    const more = getByRole("button", "3 weitere anzeigen");
    expect(more.textContent).toBe("+3");
    await click(more);
    expect(onOpen).not.toHaveBeenCalled();
    const open = sheet("Dein Audiomixer")!;
    expect(names(open)).toEqual(everyone);
    const spotify = getByRole("slider", "Spotify Lautstärke", open);
    expect(spotify.getAttribute("aria-orientation")).toBe("horizontal");
    await key(spotify, "ArrowRight");
    await click(getByRole("button", "Firefox stummschalten", open));
    expect(sets()).toEqual([{ deviceId: OUT, sessionId: "hSESSIONMUSIK0002", volume: 0.61 }, { deviceId: OUT, sessionId: "hSESSIONWEB000004", mute: true }]);
    await click(getByRole("button", "Schließen", open));
    expect(sheet("Dein Audiomixer")).toBeNull();
    expect(document.activeElement).toBe(getByRole("button", "3 weitere anzeigen"));
  });

  it("on the smallest card is the output with a round “+N” on it", async () => {
    await showAudio("mixer", { width: 100, height: 100 });
    expect(names()).toEqual(["Ausgabe"]);
    expect(getByRole("button", "Ausgabe stummschalten")).toBeTruthy();
    expect(getByRole("button", "5 weitere anzeigen").textContent).toBe("+5");
  });

  it("has “+N” in the title line of a card that shows one, and the way to the sheet there also when all fit", async () => {
    await showAudio("mixer", { width: 300, height: 300, titled: true });
    expect(names()).toEqual(everyone);
    const all = getByRole("button", "Mixer öffnen");
    expect(all.closest(".widget-title-bar")).not.toBeNull();
    await click(all);
    expect(names(sheet("Dein Audiomixer")!)).toEqual(everyone);
  });

  it("holding a channel opens the sheet and changes nothing", async () => {
    await showAudio("mixer", { width: 300, height: 150 });
    await hold(channel("Spotify"));
    expect(sheet("Dein Audiomixer")).not.toBeNull();
    expect(sets()).toEqual([]);
  });

  it("shows the output and the microphone while no app plays", async () => {
    await showAudio("mixer", { width: 150, height: 150, audio: { sessions: [] } });
    expect(names()).toEqual(["Ausgabe", "Mikro"]);
    await key(getByRole("slider", "Mikrofon-Lautstärke"), "ArrowDown");
    expect(sets()).toEqual([{ deviceId: MIC, volume: 0.79 }]);
    // Nothing is hidden: the sheet stays reachable for keyboards and by holding.
    expect(getByRole("button", "Mixer öffnen").classList.contains("level-tucked")).toBe(true);
  });

  it("says so when there is no output", async () => {
    await showAudio("mixer", { audio: { devices: [], sessions: [] } });
    expect(document.querySelector(".device-empty strong")?.textContent).toBe("Kein Gerät");
    expect(queryByRole("slider")).toBeNull();
  });

  it("with “Nur ansehen” sends nothing and names the way to the right, on the card and in the sheet", async () => {
    await showAudio("mixer", { width: 150, height: 150, tier: "view" });
    await key(getByRole("slider", "Testspiel Lautstärke"), "ArrowDown");
    await click(getByRole("button", "Testspiel stummschalten"));
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(controlHint);
    await click(getByRole("button", "3 weitere anzeigen"));
    expect(sheet("Dein Audiomixer")!.textContent).toContain(controlHint);
    expect(sets()).toEqual([]);
  });

  it("never sends from the preview", async () => {
    await showAudio("mixer", { width: 300, height: 150, role: "preview" });
    await key(getByRole("slider", "Testspiel Lautstärke"), "ArrowDown");
    await click(getByRole("button", "Testspiel stummschalten"));
    expect(sets()).toEqual([]);
  });
});

describe("the mixer card with its buttons", () => {
  it.each([["a tablet card with room", { form: "tablet" }], ["„Knöpfe wie am PC“ on a phone", { controlMode: "buttons" }]] as const)(
    "%s: every channel has its mute button, and its surface is still the slider", async (_, options) => {
      await showAudio("mixer", { ...options, width: 500, height: 400, titled: true });
      expect(cardStyle()).toBe("normal");
      expect(names()).toEqual(everyone);
      expect(document.querySelectorAll(".mix-channel .level-button")).toHaveLength(6);
      // No second, invisible mute under a tap beside the button.
      expect(document.querySelector(".level-tap")).toBeNull();
      await click(getByRole("button", "Discord stummschalten"));
      expect(sets()).toEqual([{ deviceId: OUT, sessionId: "hSESSIONCHAT00003", mute: true }]);
      await raise(channel("Spotify"));
      expect(sets().at(-1)).toEqual({ deviceId: OUT, sessionId: "hSESSIONMUSIK0002", volume: 0.85 });
    });

  it("no channel goes behind “+N” for the buttons, unless the person asked for them", async () => {
    await showAudio("mixer", { form: "tablet", width: 300, height: 190 });
    expect(cardStyle()).toBe("normal");
    expect(names()).toEqual(everyone);
    expect(document.querySelector(".mix-channel .level-button")).toBeNull();
    await click(getByRole("button", "Discord stummschalten"));
    expect(sets()).toEqual([{ deviceId: OUT, sessionId: "hSESSIONCHAT00003", mute: true }]);
    cleanup();
    await showAudio("mixer", { form: "tablet", controlMode: "buttons", width: 300, height: 190 });
    expect(document.querySelectorAll(".mix-channel .level-button")).toHaveLength(names().length);
    expect(names().length).toBeLessThan(everyone.length);
  });

  it("a tablet card too small for them has the channels themselves", async () => {
    await showAudio("mixer", { form: "tablet", width: 90, height: 80 });
    expect(cardStyle()).toBe("direct");
    expect(getByRole("button", "Ausgabe stummschalten").classList.contains("level-tap")).toBe(true);
  });
});
