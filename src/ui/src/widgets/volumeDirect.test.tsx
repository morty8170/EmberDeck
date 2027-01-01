// The volume card of a phone or tablet: the card itself is the slider and a tap mutes, from its smallest size to the whole
// page; a tablet card with room (or „Knöpfe wie am PC“) has buttons. Invented devices, handles like the host's.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { cardStyle, controlHint, drag, hold, MIC, onOpen, OUT, sets, sheet, showAudio, testAudio } from "../test/audioCard";
import { cleanup, click, getByRole, key, queryByRole } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import { forgetHintsForTests } from "./direct/OnceHint";

const surface = () => document.querySelector<HTMLElement>(".volume-level")!, under = () => document.querySelector(".fader-detail")?.textContent;
/** The audio with an output at this level. */
const at = (volume: number, mute = false) => { const audio = testAudio(); Object.assign(audio.devices[0], { volume, mute }); return audio; };

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); onOpen.mockReset(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("the volume card on a phone", () => {
  it.each([[104, 100, "vertical"], [162, 156, "vertical"], [336, 661, "vertical"], [336, 100, "horizontal"], [616, 217, "horizontal"]] as const)(
    "at %i × %i px is the slider itself, along its longer side, and a tap mutes", async (width, height, way) => {
      await showAudio("volume", { width, height });
      expect(cardStyle()).toBe("direct");
      const slider = getByRole("slider", "Lautstärke");
      expect(slider.getAttribute("aria-orientation")).toBe(way);
      expect(slider.getAttribute("aria-valuetext")).toBe("50\u202f%");
      // No number on the card: the sound is seen, and read while it is set.
      expect(surface().textContent).not.toMatch(/\d/);
      // 10 px make it a pull, 30 of 120 px are a quarter: 25 % more, shown at once.
      if (way === "vertical") await drag(surface(), [50, 150], [50, 130], [50, 110]);
      else await drag(surface(), [0, 100], [20, 100], [40, 100]);
      expect(sets().at(-1)).toEqual({ deviceId: OUT, volume: 0.75 });
      expect(getByRole("slider", "Lautstärke").getAttribute("aria-valuenow")).toBe("75");
      expect(document.querySelector(".fader-bubble b")?.textContent).toBe("75\u202f%");
      await click(getByRole("button", "Ausgabe stummschalten"));
      expect(sets().at(-1)).toEqual({ deviceId: OUT, mute: true });
      // Muted at once, before the PC answers (also right after a drag), and the word says so.
      expect(getByRole("button", "Ausgabe: Stummschaltung aufheben").getAttribute("aria-pressed")).toBe("true");
      expect(surface().dataset.muted).toBe("true");
      expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    });

  it("follows the arrow keys", async () => {
    await showAudio("volume");
    await key(getByRole("slider", "Lautstärke"), "ArrowUp");
    expect(sets()).toEqual([{ deviceId: OUT, volume: 0.51 }]);
  });

  it("unmutes a muted output with a new volume, as Windows does; a tap only unmutes", async () => {
    await showAudio("volume", { audio: at(0.5, true) });
    expect(surface().dataset.muted).toBe("true");
    await drag(surface(), [50, 150], [50, 130], [50, 110]);
    expect(sets().at(-1)).toEqual({ deviceId: OUT, volume: 0.75, mute: false });
    expect(surface().dataset.muted).toBeUndefined();
    cleanup();
    await showAudio("volume", { audio: at(0.5, true) });
    await click(getByRole("button", "Ausgabe: Stummschaltung aufheben"));
    expect(sets()).toEqual([{ deviceId: OUT, mute: false }]);
  });

  it("opens the mixer from its button where there is room, by holding the card, and always for keyboards", async () => {
    await showAudio("volume", { width: 336, height: 324 });
    const button = getByRole("button", "Mixer öffnen");
    expect(button.dataset.place).toBe("corner");
    await click(button);
    expect(sheet("Audiomixer")).not.toBeNull();
    // Never the PC's own dialog.
    expect(onOpen).not.toHaveBeenCalled();
    cleanup();
    await showAudio("volume", { width: 104, height: 100 });
    expect(getByRole("button", "Mixer öffnen").classList.contains("tucked")).toBe(true);
    await hold(surface());
    expect(sheet("Audiomixer")).not.toBeNull();
    // The hold itself mutes nothing.
    expect(sets()).toEqual([]);
  });

  it("says once how it works, until the volume was set here", async () => {
    const hint = "Ziehen oder tippen. Ziehen stellt die Lautstärke ein, Tippen schaltet stumm, Halten öffnet den Mixer.";
    await showAudio("volume", { width: 220, height: 212 });
    expect(getByRole("button", hint).closest(".volume-level")).not.toBeNull();
    await key(getByRole("slider", "Lautstärke"), "ArrowDown");
    expect(queryByRole("button", hint)).toBeNull();
    cleanup();
    await showAudio("volume", { width: 220, height: 212 });
    expect(document.querySelector(".hint-chip")).toBeNull();
    // The smallest card keeps its room for the number.
    localStorage.clear(); forgetHintsForTests();
    cleanup();
    await showAudio("volume", { width: 104, height: 100 });
    expect(document.querySelector(".hint-chip")).toBeNull();
  });

  it("says which output it is under its own name, whole or not at all; the tooltip has it in any case", async () => {
    const named = (width: number, height: number, name = "Kopfhörer (Testgerät)") => { const audio = testAudio(); audio.devices[0].name = name; return { width, height, role: "preview", audio } as const; };
    for (const [width, height] of [[162, 156], [104, 120], [250, 65], [336, 324]]) {
      await showAudio("volume", named(width, height));
      expect(under(), `${width} × ${height}`).toBe("Kopfhörer");
      expect(surface().querySelector(".fader-name")?.textContent).toBe("Lautstärke");
      cleanup();
    }
    for (const [width, height, name] of [[93, 65, undefined], [104, 120, "Digitalausgang mit Raumklang (Testgerät)"], [162, 156, "Donaudampfschifffahrtsgesellschaftskopfhörer (Testgerät)"]] as const) {
      await showAudio("volume", named(width, height, name));
      expect([under(), surface().title], `${width} × ${height}`).toEqual([undefined, name ?? "Kopfhörer (Testgerät)"]);
      cleanup();
    }
  });

  it("with “Nur ansehen” sends nothing, shows a lock and names the way to the right", async () => {
    await showAudio("volume", { tier: "view" });
    expect(getByRole("img", "Nur ansehen")).toBeTruthy();
    await key(getByRole("slider", "Lautstärke"), "ArrowUp");
    await click(getByRole("button", "Ausgabe stummschalten"));
    expect(sets()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(controlHint);
    expect(getByRole("slider", "Lautstärke").getAttribute("aria-valuenow")).toBe("50");
    expect(document.querySelector(".hint-chip")).toBeNull();
  });

  it("never sends from the device centre's preview", async () => {
    await showAudio("volume", { role: "preview" });
    await key(getByRole("slider", "Lautstärke"), "ArrowUp");
    await click(getByRole("button", "Ausgabe stummschalten"));
    expect(sets()).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });

  it("says so when there is no output, without anything to set", async () => {
    await showAudio("volume", { audio: { devices: testAudio().devices.filter((d) => d.id === MIC) } });
    expect(document.querySelector(".device-empty strong")?.textContent).toBe("Kein Gerät");
    expect(queryByRole("slider")).toBeNull();
    expect(queryByRole("button")).toBeNull();
  });
});

describe("the volume card with its buttons", () => {
  it("a tablet card with room is the fader of the PC, without − and +", async () => {
    await showAudio("volume", { form: "tablet", width: 400, height: 300 });
    expect([queryByRole("button", "Lautstärke erhöhen"), queryByRole("button", "Lautstärke verringern")]).toEqual([null, null]);
    await click(getByRole("button", "Ausgabe stummschalten"));
    expect(sets()).toEqual([{ deviceId: OUT, mute: true }]);
  });

  it.each([["„Knöpfe wie am PC“ on a tablet", { form: "tablet", controlMode: "buttons" }], ["„Knöpfe wie am PC“ on a phone", { controlMode: "buttons" }]] as const)(
    "%s: −, mute, + and the mixer; the surface is still the slider", async (_, options) => {
      await showAudio("volume", { ...options, width: 400, height: 300 });
      expect(cardStyle()).toBe("normal");
      await click(getByRole("button", "Lautstärke erhöhen"));
      await click(getByRole("button", "Lautstärke erhöhen"));
      await click(getByRole("button", "Lautstärke verringern"));
      expect(sets()).toEqual([{ deviceId: OUT, volume: 0.55 }, { deviceId: OUT, volume: 0.6 }, { deviceId: OUT, volume: 0.55 }]);
      await click(getByRole("button", "Ausgabe stummschalten"));
      expect(sets().at(-1)).toEqual({ deviceId: OUT, mute: true });
      // A tap beside the buttons does nothing: there is no second, invisible mute.
      expect(document.querySelector(".level-tap")).toBeNull();
      await click(getByRole("button", "Mixer öffnen"));
      expect(sheet("Audiomixer")).not.toBeNull();
    });

  it("stops at the ends", async () => {
    await showAudio("volume", { controlMode: "buttons", width: 400, height: 300, audio: at(1) });
    expect(getByRole("button", "Lautstärke erhöhen").hasAttribute("disabled")).toBe(true);
    expect(getByRole("button", "Lautstärke verringern").hasAttribute("disabled")).toBe(false);
    cleanup();
    await showAudio("volume", { controlMode: "buttons", width: 400, height: 300, audio: at(0) });
    expect(getByRole("button", "Lautstärke verringern").hasAttribute("disabled")).toBe(true);
  });

  it("names the way to the right with “Nur ansehen”", async () => {
    await showAudio("volume", { controlMode: "buttons", width: 400, height: 300, tier: "view" });
    await click(getByRole("button", "Lautstärke erhöhen"));
    expect(sets()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(controlHint);
  });

  it("is the slider alone on a card too small for them", async () => {
    await showAudio("volume", { controlMode: "buttons", width: 90, height: 80 });
    expect(cardStyle()).toBe("direct");
    expect(queryByRole("button", "Lautstärke erhöhen")).toBeNull();
  });
});
