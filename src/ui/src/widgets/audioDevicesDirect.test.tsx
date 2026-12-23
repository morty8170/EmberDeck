// The audio devices of a phone or tablet: every output is a tile and a tap makes it the default. Invented devices, handles
// like the host's.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { controlHint, defaults, HEAD, hold, MIC, onOpen, OUT, SCREEN, sheet, showAudio, testAudio } from "../test/audioCard";
import { cleanup, click, getByRole, key, queryByRole } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import { PICK_TIMEOUT_MS } from "./AudioDevicesDirect";

const speakers = "Lautsprecher (Testgerät)", headset = "Kopfhörer (Demo Headset)", screen = "Monitor (Demo Display)", mic = "Mikrofon (Testgerät)";
const card = () => document.querySelector<HTMLElement>(".device-card")!;
const tiles = (scope: ParentNode = card()) => [...scope.querySelectorAll('[role="radio"]')].map((b) => b.getAttribute("aria-label"));
/** The first `count` outputs, with `active` as the default, and the microphone. */
const devices = (count: number, active = OUT) => {
  const all = testAudio().devices;
  return { devices: [...all.filter((d) => d.flow === "Render").slice(0, count).map((d) => ({ ...d, active: d.id === active })), all[3]] };
};
const noMic = ({ devices: all }: ReturnType<typeof devices>) => ({ devices: all.filter((d) => d.flow === "Render") });

beforeEach(() => { localStorage.clear(); onOpen.mockReset(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("the audio devices card", () => {
  it("has every output as a tile: a tap makes it the default, the active one stays", async () => {
    await showAudio("audiodevices", { width: 150, height: 150 });
    expect(tiles()).toEqual([speakers, headset, screen]);
    expect(getByRole("radio", speakers).getAttribute("aria-checked")).toBe("true");
    await click(getByRole("radio", headset));
    expect(defaults()).toEqual([{ deviceId: HEAD }]);
    await click(getByRole("radio", speakers));
    expect(defaults()).toHaveLength(1);
  });

  it("shows the microphones as well, under a heading of their own, once there is room", async () => {
    await showAudio("audiodevices", { width: 400, height: 300, titled: true });
    expect([...card().querySelectorAll("h4")].map((h) => h.textContent)).toEqual(["Ausgabe", "Mikrofon"]);
    expect(tiles(getByRole("radiogroup", "Ausgabegerät"))).toEqual([speakers, headset, screen]);
    expect(tiles(getByRole("radiogroup", "Mikrofon"))).toEqual([mic]);
    // The title line leads to the sheet, also when nothing is hidden.
    await click(getByRole("button", "Audiogeräte: Alle zeigen"));
    expect(tiles(sheet("Audiogeräte")!)).toEqual([speakers, headset, screen, mic]);
  });

  it("with room for one tile: a tap switches between two outputs", async () => {
    await showAudio("audiodevices", { width: 100, height: 60, audio: noMic(devices(2)) });
    const only = getByRole("button", `Ausgabegerät: ${speakers}. Zu ${headset} wechseln`);
    expect(only.querySelector(".pick-name")?.textContent).toBe("Lautsprecher");
    expect(only.querySelector(".pick-mark svg")).not.toBeNull();
    await click(only);
    expect(defaults()).toEqual([{ deviceId: HEAD }]);
    cleanup();
    await showAudio("audiodevices", { width: 100, height: 60, audio: noMic(devices(2, HEAD)) });
    await click(getByRole("button", `Ausgabegerät: ${headset}. Zu ${speakers} wechseln`));
    expect(defaults()).toEqual([{ deviceId: OUT }]);
  });

  it("and the microphone, which has no place there, is behind “+1” in that tile's corner", async () => {
    await showAudio("audiodevices", { width: 143, height: 63, audio: devices(2) });
    const only = getByRole("button", `Ausgabegerät: ${speakers}. Zu ${headset} wechseln`);
    expect(only.querySelector(".pick-mark")?.textContent).toBe("+1");
    await click(getByRole("button", "1 weitere anzeigen"));
    expect(defaults()).toEqual([]);
    expect(tiles(sheet("Audiogeräte")!)).toEqual([speakers, headset, mic]);
  });

  it("names the other output on that tile where the name fits, else says what a tap does", async () => {
    const all = testAudio().devices, line = () => card().querySelector(".pick > small")?.textContent;
    const pair = (first: string, second: string) => ({ devices: [{ ...all[0], name: first }, { ...all[1], name: second }, all[3]] });
    await showAudio("audiodevices", { width: 143, height: 101, audio: pair(speakers, headset) });
    expect(line()).toBe("Kopfhörer");
    cleanup();
    await showAudio("audiodevices", { width: 143, height: 101, audio: pair(speakers, "Kopfhörer Wohnzimmer") });
    expect(line()).toBe("Wechseln");
  });

  it("has “+N” for the microphones when every output is on the card", async () => {
    const all = testAudio().devices, second = { ...all[3], id: "hWEBCAM000000000e", name: "Webcam (Demo Camera)", active: false };
    await showAudio("audiodevices", { width: 276, height: 155, audio: { devices: [...all, second] } });
    expect(tiles()).toEqual([speakers, headset, screen]);
    await click(getByRole("button", "2 weitere anzeigen"));
    expect(tiles(sheet("Audiogeräte")!)).toEqual([speakers, headset, screen, mic, second.name]);
  });

  it("with room for one tile: a tap opens the sheet when there are more outputs", async () => {
    await showAudio("audiodevices", { width: 100, height: 60 });
    const only = getByRole("button", `Ausgabegerät: ${speakers}. 3 weitere anzeigen`);
    expect(only.querySelector(".pick-mark")?.textContent).toBe("+3");
    await click(only);
    expect(defaults()).toEqual([]);
    const open = sheet("Audiogeräte")!;
    expect(tiles(open)).toEqual([speakers, headset, screen, mic]);
    await click(getByRole("radio", screen, open));
    expect(defaults()).toEqual([{ deviceId: SCREEN }]);
  });

  it("on a flat card has “+N” beside its tiles, a finger wide", async () => {
    await showAudio("audiodevices", { width: 250, height: 65 });
    expect(tiles()).toEqual([speakers, headset]);
    await click(getByRole("button", "2 weitere anzeigen"));
    expect(tiles(sheet("Audiogeräte")!)).toEqual([speakers, headset, screen, mic]);
    // One way to the sheet, not a second one for keyboards.
    expect(card().querySelector(".level-tucked")).toBeNull();
  });

  it("always shows the active output, also when it is the last one", async () => {
    await showAudio("audiodevices", { width: 100, height: 60, audio: devices(3, SCREEN) });
    expect(getByRole("button", `Ausgabegerät: ${screen}. 3 weitere anzeigen`)).toBeTruthy();
  });

  it("holding the card opens the sheet with every device", async () => {
    await showAudio("audiodevices", { width: 150, height: 150 });
    await hold(card());
    expect(tiles(sheet("Audiogeräte")!)).toEqual([speakers, headset, screen, mic]);
    expect(defaults()).toEqual([]);
  });

  it("names two outputs of the same name after their hardware", async () => {
    const all = testAudio().devices.slice(0, 2);
    await showAudio("audiodevices", { width: 150, height: 150, audio: { devices: [{ ...all[0], name: "Lautsprecher (Demo Audio)" }, { ...all[1], name: "Lautsprecher (Demo Dock)" }] } });
    expect([...card().querySelectorAll(".pick-name")].map((n) => n.textContent)).toEqual(["Demo Audio", "Demo Dock"]);
  });

  it("looks and works the same with „Knöpfe wie am PC“ and on a tablet", async () => {
    for (const options of [{ controlMode: "buttons" }, { form: "tablet" }] as const) {
      await showAudio("audiodevices", { ...options, width: 280, height: 200 });
      expect(tiles()).toEqual([speakers, headset, screen]);
      await click(getByRole("radio", headset));
      expect(defaults()).toEqual([{ deviceId: HEAD }]);
      cleanup();
    }
  });

  it("with “Nur ansehen” names the way; the preview never sends", async () => {
    await showAudio("audiodevices", { width: 280, height: 200, tier: "view" });
    await click(getByRole("radio", headset));
    expect(defaults()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(controlHint);
    cleanup();
    await showAudio("audiodevices", { width: 280, height: 200, role: "preview" });
    await click(getByRole("radio", headset));
    expect(defaults()).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });

  it("frees the devices again when the PC never answers a switch (review L9x, 2)", async () => {
    await showAudio("audiodevices", { width: 400, height: 300, titled: true });
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await click(getByRole("radio", headset));
      expect(defaults()).toEqual([{ deviceId: HEAD }]);
      expect(getByRole("radio", screen).hasAttribute("disabled")).toBe(true);
      expect(getByRole("radio", speakers).getAttribute("aria-checked")).toBe("false");
      expect(getByRole("radio", headset).getAttribute("aria-checked")).toBe("true");
      expect(getByRole("radio", mic).getAttribute("aria-checked")).toBe("true");
      await act(async () => { vi.advanceTimersByTime(PICK_TIMEOUT_MS + 10); });
      // Usable again, with the state the PC last pushed: the speakers still the default.
      expect(getByRole("radio", screen).hasAttribute("disabled")).toBe(false);
      expect(getByRole("radio", speakers).getAttribute("aria-checked")).toBe("true");
      expect(getByRole("radio", headset).getAttribute("aria-checked")).toBe("false");
    } finally { vi.useRealTimers(); }
  });

  it("moves between the devices of a group with the arrow keys; only the checked one is in the tab order (review L9x, 3)", async () => {
    await showAudio("audiodevices", { width: 400, height: 300, titled: true });
    const outputs = getByRole("radiogroup", "Ausgabegerät");
    const radios = () => [...outputs.querySelectorAll<HTMLElement>('[role="radio"]')];
    expect(radios().map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    radios()[0].focus();
    await key(document.activeElement!, "ArrowDown");
    expect(document.activeElement?.getAttribute("aria-label")).toBe(headset);
    await key(document.activeElement!, "End");
    expect(document.activeElement?.getAttribute("aria-label")).toBe(screen);
    await key(document.activeElement!, "ArrowRight");
    expect(document.activeElement?.getAttribute("aria-label")).toBe(speakers);
    await key(document.activeElement!, "ArrowUp");
    expect(document.activeElement?.getAttribute("aria-label")).toBe(screen);
    // Moving the focus switches nothing (each switch changes the Windows default device); Space/Enter do.
    expect(defaults()).toEqual([]);
    // The microphones are a group of their own.
    expect(getByRole("radiogroup", "Mikrofon").querySelectorAll('[role="radio"]')).toHaveLength(1);
  });

  it("says so when there is no output", async () => {
    await showAudio("audiodevices", { audio: { devices: [] } });
    expect(document.querySelector(".device-empty strong")?.textContent).toBe("Kein Gerät");
    expect(queryByRole("radio")).toBeNull();
    expect(queryByRole("button")).toBeNull();
  });

  it("without an output but with a microphone the card counts it and opens the sheet", async () => {
    await showAudio("audiodevices", { audio: { devices: testAudio().devices.filter((d) => d.id === MIC) } });
    await click(getByRole("button", "Kein Gerät. 1 Mikrofon"));
    expect(getByRole("radio", "Mikrofon (Testgerät)", sheet("Audiogeräte")!).getAttribute("aria-checked")).toBe("true");
  });
});
