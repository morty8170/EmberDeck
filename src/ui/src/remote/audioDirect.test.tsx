// The audio widgets on the PC's panel, which never has a device's marks, and on a phone or tablet: which card has its direct controls and
// which its buttons, and the microphone switch. The volume, the mixer and the audio devices have their own tests beside
// them (widgets/volumeDirect.test.tsx, mixerDirect.test.tsx, audioDevicesDirect.test.tsx).
// Invented devices and apps, handles like the host's (test/audioCard.tsx).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { cardStyle, controlHint, defaults, MIC, onOpen, SCREEN, sets, showAudio } from "../test/audioCard";
import { cleanup, click, getByRole, queryByRole } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import { forgetHintsForTests } from "../widgets/direct/OnceHint";

const card = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); onOpen.mockReset(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("the audio widgets on the PC's panel", () => {
  it.each(["volume", "mixer", "micmute", "audiodevices"] as const)("%s has nothing of a device's: no mark on the card, no hint", async (kind) => {
    await showAudio(kind, { role: "panel", width: 120, height: 100 });
    expect(cardStyle()).toBeUndefined();
    expect(document.querySelector(".mix-card, .solo-tile, .device-card, .hint-chip")).toBeNull();
  });

  it("has the look of each: the fader, the faders of the mixer, the switch, the device list", async () => {
    await showAudio("volume", { role: "panel", width: 240, height: 200 });
    expect([getByRole("slider", "Lautstärke"), getByRole("button", "Ausgabe stummschalten")].every(Boolean)).toBe(true);
    expect(queryByRole("button", "Lautstärke erhöhen")).toBeNull();
    // The same button as on a phone opens the PC's own window.
    await click(getByRole("button", "Mixer öffnen"));
    expect(onOpen).toHaveBeenCalledTimes(1);
    cleanup();
    await showAudio("mixer", { role: "panel" });
    expect(document.querySelectorAll(".mix-strip").length).toBeGreaterThan(0);
    cleanup();
    await showAudio("micmute", { role: "panel" });
    const mic = getByRole("button", "Mikrofon, An");
    expect(mic.querySelector("strong")?.textContent).toBe("Mikrofon");
    expect(mic.querySelector("small")?.textContent).toBe("An");
    cleanup();
    await showAudio("audiodevices", { role: "panel" });
    expect(document.querySelector(".audio-devices")).not.toBeNull();
    await click(getByRole("radio", "Monitor (Demo Display)"));
    expect(defaults()).toEqual([{ deviceId: SCREEN }]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});

describe("the microphone switch on a phone", () => {
  it("the whole card mutes the microphone, flipped at once, and always says which switch it is and how it stands", async () => {
    for (const [width, height] of [[100, 90], [93, 65], [145, 65], [336, 325]]) {
      await showAudio("micmute", { width, height });
      expect(card().dataset.controlKind).toBe("micmute");
      fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
      const tile = getByRole("button", "Mikrofon, An");
      expect(tile.classList.contains("solo-tile")).toBe(true);
      expect([tile.querySelector("strong")?.textContent, tile.querySelector("small")?.textContent]).toEqual(["Mikrofon", "An"]);
      await click(tile);
      expect(sets()).toEqual([{ deviceId: MIC, mute: true }]);
      expect(getByRole("button", "Mikrofon, Stumm").getAttribute("aria-pressed")).toBe("true");
      cleanup();
    }
  });

  it("with “Nur ansehen” shows a lock and names the way; the preview never sends", async () => {
    await showAudio("micmute", { tier: "view" });
    const tile = getByRole("button", "Mikrofon, An, Nur ansehen");
    expect(tile.querySelector("small svg")).not.toBeNull();
    await click(tile);
    expect(sets()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(controlHint);
    cleanup();
    await showAudio("micmute", { role: "preview" });
    await click(getByRole("button", "Mikrofon, An"));
    expect(sets()).toEqual([]);
  });

  it("flips nothing in the preview: it sends nothing, so nothing would ever take the flip back (review L9x, 1)", async () => {
    await showAudio("micmute", { role: "preview" });
    await click(getByRole("button", "Mikrofon, An"));
    expect(getByRole("button", "Mikrofon, An").getAttribute("aria-pressed")).toBe("false");
    expect(sets()).toEqual([]);
  });
});

describe("the audio widgets with the normal controls on a device", () => {
  // The audio devices look the same with every setting: their tiles are their buttons.
  it.each([["mixer", 500, 400], ["micmute", 300, 300]] as const)(
    "%s has its buttons on a tablet card with room", async (kind, width, height) => {
      await showAudio(kind, { form: "tablet", width, height });
      expect(cardStyle()).toBe("normal");
      expect(document.querySelector(".level-tap")).toBeNull();
    });

  it.each(["volume", "mixer", "micmute", "audiodevices"] as const)("%s switches a too small tablet card to the direct controls (the safety net)", async (kind) => {
    await showAudio(kind, { form: "tablet", width: 90, height: 80 });
    expect(cardStyle()).toBe("direct");
  });

  it("follows „Knöpfe wie am PC“ on a phone card with room", async () => {
    await showAudio("volume", { controlMode: "buttons", width: 400, height: 300 });
    expect(cardStyle()).toBe("normal");
    expect(getByRole("button", "Lautstärke erhöhen")).toBeTruthy();
  });
});
