// The mixer of a phone or tablet: every channel is a slider on its own surface and a tap mutes it; what does not fit is
// behind "+N" in a sheet with every channel. Invented devices and apps, handles like the host's.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { act } from "react";
import { appSet, cardStyle, controlHint, drag, hold, MIC, onOpen, sets, sheet, showAudio, testAudio } from "../test/audioCard";
import { cleanup, click, fingerTap, getByRole, key, queryByRole } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { film, filmNames, watcher, type Picture } from "../test/mixerFilms";
import { asRole } from "../test/roles";
import { forgetHintsForTests } from "./direct/OnceHint";

const everyone = ["Ausgabe", "Testspiel", "Discord", "Firefox", "Spotify", "Mikro"];
const names = (scope: ParentNode = document.querySelector(".mix-card")!) => [...scope.querySelectorAll(".mix-label")].map((n) => n.textContent);
const channel = (name: string) => getByRole("slider", `${name} Lautstärke`).closest<HTMLElement>(".mix-channel")!;
/** A quarter of the channel's way up, whichever way it runs. */
const raise = (el: HTMLElement) => el.dataset.axis === "x" ? drag(el, [0, 100], [15, 100], [25, 100]) : drag(el, [50, 150], [50, 135], [50, 125]);

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); onOpen.mockReset(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("the volume card's line", () => {
  it("never breaks between “nur” and the output it moves", async () => {
    const audio = testAudio(), devices = [{ ...audio.devices[0], name: "Gaming (Demo Headset)" }, { ...audio.devices[1], name: "Chat (Demo Headset)", communications: true }, audio.devices[3]];
    await showAudio("volume", { width: 100, height: 300, audio: { ...audio, devices } });
    const line = document.querySelector<HTMLElement>(".volume-under")!;
    expect(line.textContent).toBe("Ausgabe, nur\u00a0Gaming");
    expect(line.querySelector(".level-part")).toBeNull();
    // Its letters follow the longer of both pieces.
    const wide = Number(line.style.getPropertyValue("--em"));
    cleanup();
    await showAudio("volume", { width: 100, height: 300, audio: { ...audio, devices: [{ ...devices[0], name: "Game (Demo Headset)" }, devices[1], devices[2]] } });
    expect(Number(document.querySelector<HTMLElement>(".volume-under")!.style.getPropertyValue("--em"))).toBeLessThan(wide);
  });
});

describe("the mixer card on a phone", () => {
  it("shows every channel where they fit; dragging one sets its volume, tapping it mutes it", async () => {
    await showAudio("mixer", { width: 300, height: 150 });
    expect(cardStyle()).toBe("direct");
    expect(names()).toEqual(everyone);
    const game = getByRole("slider", "Testspiel Lautstärke");
    expect(game.getAttribute("aria-orientation")).toBe("vertical");
    await drag(channel("Testspiel"), [50, 50], [50, 65], [50, 75]);
    expect(sets().at(-1)).toEqual(appSet("hSESSIONSPIEL0001", 0.75));
    await key(game, "ArrowDown");
    expect(sets().at(-1)).toEqual(appSet("hSESSIONSPIEL0001", 0.74));
    await click(getByRole("button", "Testspiel stummschalten"));
    expect(sets().at(-1)).toEqual(appSet("hSESSIONSPIEL0001", { mute: true }));
    // Muted at once, before the PC answers.
    expect(getByRole("button", "Testspiel: Stummschaltung aufheben").getAttribute("aria-pressed")).toBe("true");
    expect(channel("Testspiel").querySelector(".level-word")?.textContent).toBe("Stumm");
  });

  it("a muted app stays muted when its volume changes, as in Windows", async () => {
    const audio = testAudio();
    audio.sessions[0].mute = true;
    await showAudio("mixer", { width: 300, height: 150, audio });
    await key(getByRole("slider", "Testspiel Lautstärke"), "ArrowDown");
    expect(sets()).toEqual([appSet("hSESSIONSPIEL0001", 0.99)]);
    expect(channel("Testspiel").dataset.muted).toBe("true");
  });

  it("“+N” opens the sheet with every channel sideways, and the focus comes back to it", async () => {
    await showAudio("mixer", { width: 150, height: 150 });
    // The output and what counts most: the game and the call. The rest is behind "+N", the microphone goes there first.
    expect(names()).toEqual(["Ausgabe", "Testspiel", "Discord"]);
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
    expect(sets()).toEqual([appSet("hSESSIONMUSIK0002", 0.61), appSet("hSESSIONWEB000004", { mute: true })]);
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

  // Reported from an iPhone: the mixer said "Stumm" while friends in the call still heard the person, because Windows uses
  // another microphone for calls. The tile "Mikrofon" next to it covered both all along.
  it("“Stumm” of the microphone covers the one Windows uses for calls as well, its volume does not", async () => {
    const mics = (usual: boolean, calls: boolean) => {
      const { devices: [out, , , mic] } = testAudio();
      return { sessions: [], devices: [out, { ...mic, mute: usual }, { ...mic, id: "hHEADSETMIC00000f", name: "Headset (Demo Headset)", active: false, communications: true, volume: .4, mute: calls }] };
    };
    const word = () => getByRole("slider", "Mikrofon-Lautstärke").closest(".mix-channel")!.querySelector(".level-word")?.textContent;
    await showAudio("mixer", { width: 300, height: 150, audio: mics(false, false) });
    await key(getByRole("slider", "Mikrofon-Lautstärke"), "ArrowDown");
    expect(sets()).toEqual([{ deviceId: MIC, volume: 0.79 }]);
    await click(getByRole("button", "Mikro stummschalten"));
    expect(sets().slice(1)).toEqual([{ deviceId: MIC, mute: true }, { deviceId: "hHEADSETMIC00000f", mute: true }]);
    cleanup();
    // One is still open: never "Stumm", and a tap closes it.
    await showAudio("mixer", { width: 300, height: 150, audio: mics(true, false) });
    expect(word()).toBeUndefined();
    await click(getByRole("button", "Mikro stummschalten"));
    expect(sets()).toContainEqual({ deviceId: "hHEADSETMIC00000f", mute: true });
    cleanup();
    await showAudio("mixer", { width: 300, height: 150, audio: mics(true, true) });
    expect(word()).toBe("Stumm");
    await click(getByRole("button", "Mikro: Stummschaltung aufheben"));
    expect(sets()).toEqual([{ deviceId: MIC, mute: false }, { deviceId: "hHEADSETMIC00000f", mute: false }]);
  });

  it("keeps the order when a program leaves and another one comes; the gap closes", async () => {
    await showAudio("mixer", { width: 300, height: 150 });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const audio = testAudio(), [play, music, chat, web] = audio.sessions;
      const say = (sessions: typeof audio.sessions) => act(async () => { fakeDeck.actions.patchSnapshot({ audio: { ...audio, sessions } }); });
      await say([play, music, web]);
      expect(names()).toEqual(everyone);
      // Without a session it waits three seconds before it leaves: it may only change its output.
      await act(async () => { vi.advanceTimersByTime(3000); });
      expect(names()).toEqual(["Ausgabe", "Testspiel", "Firefox", "Spotify", "Mikro"]);
      await say([play, music, web, { ...chat, title: "Alarm" }]);
      expect(names()).toEqual(["Ausgabe", "Testspiel", "Firefox", "Spotify", "Alarm", "Mikro"]);
    } finally { vi.useRealTimers(); }
  });

  it("in the open sheet a new program comes after the others, not into the row of one that left", async () => {
    await showAudio("mixer", { width: 300, height: 150 });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const audio = testAudio(), [play, music, chat, web] = audio.sessions, rows = () => names(sheet("Dein Audiomixer")!);
      const say = (sessions: typeof audio.sessions) => act(async () => { fakeDeck.actions.patchSnapshot({ audio: { ...audio, sessions } }); });
      await act(async () => { (getByRole("button", "Mixer öffnen") as HTMLElement).click(); });
      expect(rows()).toEqual(everyone);
      await say([play, music, web]);
      await act(async () => { vi.advanceTimersByTime(3000); });
      expect(rows()).toEqual(["Ausgabe", "Testspiel", "Firefox", "Spotify", "Mikro"]);
      await say([play, music, web, { ...chat, name: "Alarm", title: "Alarm" }]);
      expect(rows()).toEqual(["Ausgabe", "Testspiel", "Firefox", "Spotify", "Alarm", "Mikro"]);
    } finally { vi.useRealTimers(); }
  });

  it("sits in its first order whatever size it was measured with before anybody saw it", async () => {
    const audio = testAudio();
    // Only the music plays now, so it would get one of the two places of a small card.
    const sessions = audio.sessions.map((s) => ({ ...s, game: undefined, heard: s.name === "Spotify" ? "now" as const : "recent" as const }));
    let small = false;
    await showAudio("mixer", { height: 150, audio: { sessions }, width1: () => ((small ||= document.querySelectorAll(".mix-channel").length === 3) ? 300 : 150) });
    expect(small).toBe(true);
    expect(names()).toEqual(["Ausgabe", "Discord", "Firefox", "Spotify", "Testspiel", "Mikro"]);
  });

  it("keeps the programs' icons on a card with buttons, and the numbers on one line", async () => {
    await showAudio("mixer", { form: "tablet", controlMode: "buttons", width: 1100, height: 500 });
    const faces = [...document.querySelectorAll(".mix-card .mix-face")];
    expect(faces).toHaveLength(6);
    expect(faces.every((face) => face.querySelector(".level-button"))).toBe(true);
    // The output and the microphone have an empty place there: their one symbol is on the button.
    expect(faces.map((face) => !!face.querySelector(".mix-app"))).toEqual([false, true, true, true, true, false]);
    expect(faces.every((face) => face.querySelector(".mix-icon"))).toBe(true);
    // Nothing plays: no empty places.
    cleanup();
    await showAudio("mixer", { form: "tablet", controlMode: "buttons", width: 1100, height: 500, audio: { sessions: [] } });
    expect(document.querySelector(".mix-card .mix-icon")).toBeNull();
  });

  it("changes nothing but levels while a finger is on it and for three seconds after", async () => {
    await showAudio("mixer", { width: 300, height: 150 });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const audio = testAudio(), el = channel("Spotify");
      const finger = (type: string) => act(async () => { el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 50, clientY: 100, pointerId: 6, isPrimary: true, pointerType: "touch", button: 0 })); });
      await finger("pointerdown");
      await act(async () => { fakeDeck.actions.patchSnapshot({ audio: { ...audio, sessions: [{ ...audio.sessions[0], volume: .2 }] } }); });
      expect(names()).toEqual(everyone);
      expect(getByRole("slider", "Testspiel Lautstärke").getAttribute("aria-valuenow")).toBe("20");
      await finger("pointerup");
      await act(async () => { vi.advanceTimersByTime(2900); });
      expect(names()).toEqual(everyone);
      await act(async () => { vi.advanceTimersByTime(200); });
      expect(names()).toEqual(["Ausgabe", "Testspiel", "Mikro"]);
    } finally { vi.useRealTimers(); }
  });

  it("shows a program's icon, while it is muted the crossed speaker; in the sheet both, and where programs are chosen", async () => {
    const audio = testAudio();
    audio.sessions[1].icon = "/pictures/icon/abc.png";
    await showAudio("mixer", { width: 300, height: 150, audio });
    expect(channel("Spotify").querySelector(".mix-sign img")?.getAttribute("src")).toBe("/pictures/icon/abc.png");
    expect(channel("Firefox").querySelector(".mix-sign")?.textContent).toBe("F");
    await click(getByRole("button", "Spotify stummschalten"));
    expect(channel("Spotify").querySelector(".mix-sign img")).toBeNull();
    await click(getByRole("button", "Mixer öffnen"));
    const open = sheet("Dein Audiomixer")!;
    expect(open.querySelectorAll(".mix-app")).toHaveLength(4);
    expect(open.textContent).toContain("Apps auswählen: am PC unter „Handy & Tablet“");
    expect(getByRole("button", "Alle Apps zeigen", open)).toBeTruthy();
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

describe("before the PC has said anything about its sound", () => {
  const sentence = "Dein PC meldet seinen Ton noch nicht.";
  it.each([["mixer", "phone", { width: 300 }], ["mixer", "tablet", { controlMode: "buttons", width: 500, height: 400 }], ["volume", "phone", {}], ["volume", "tablet", { controlMode: "buttons", width: 500, height: 400 }]] as const)(
    "the %s card of a %s has its faint frame, after a few seconds one sentence, then the real thing", async (kind, form, options) => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        await showAudio(kind, { form, ...options });
        await act(async () => { fakeDeck.actions.patchSnapshot({ audio: undefined }); });
        const body = document.querySelector(".widget-body")!, calm = () => { expect(body.querySelector("[role=slider], button:not(:disabled)")).toBeNull(); expect(body.textContent).not.toMatch(/\d|%|Kein/); };
        calm();
        expect(body.querySelectorAll(".level[aria-hidden=true]")).toHaveLength(kind === "mixer" ? 2 : 1);
        if (kind === "mixer") expect(names()).toEqual(["Ausgabe", "Mikro"]);
        // The speaker with its waves: without them it would say "0 %".
        expect(body.querySelector(".level svg.lucide-volume-2")).not.toBeNull();
        await act(async () => { vi.advanceTimersByTime(4000); });
        expect(document.querySelector(".device-empty")).toBeNull();
        await act(async () => { vi.advanceTimersByTime(2000); });
        expect(document.querySelector(".device-empty strong")?.textContent).toBe(sentence);
        calm();
        await act(async () => { fakeDeck.actions.patchSnapshot({ audio: testAudio() }); });
        expect(document.querySelector(".device-empty")).toBeNull();
        expect(getByRole("slider", kind === "mixer" ? "Spotify Lautstärke" : "Lautstärke")).toBeTruthy();
      } finally { vi.useRealTimers(); }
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
      expect(sets()).toEqual([appSet("hSESSIONCHAT00003", { mute: true })]);
      await raise(channel("Spotify"));
      expect(sets().at(-1)).toEqual(appSet("hSESSIONMUSIK0002", 0.85));
    });

  it("no channel goes behind “+N” for the buttons, unless the person asked for them", async () => {
    await showAudio("mixer", { form: "tablet", width: 300, height: 190 });
    expect(cardStyle()).toBe("normal");
    expect(names()).toEqual(everyone);
    expect(document.querySelector(".mix-channel .level-button")).toBeNull();
    await click(getByRole("button", "Discord stummschalten"));
    expect(sets()).toEqual([appSet("hSESSIONCHAT00003", { mute: true })]);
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

describe("the hard moments, played by the real host", () => {
  /** What a device is told: never which program uses the microphone. */
  const told = ({ levels, devices, sessions }: Picture) => ({ levels, devices, sessions: sessions.map((s) => ({ ...s, mic: undefined })) });
  const say = (picture: Picture) => act(async () => { fakeDeck.actions.patchSnapshot({ audio: told(picture) }); });
  const pass = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
  afterEach(() => { vi.useRealTimers(); });

  it.each(filmNames)("%s: nobody stands there twice, changes the order or blinks, on a small card and on one with room for all", async (name) => {
    for (const options of [{ width: 300, height: 150 }, { width: 150, height: 150 }]) {
      const [first, ...rest] = film(name), watch = watcher();
      await showAudio("mixer", { ...options, audio: told(first) });
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      watch.look(first, names() as string[]);
      for (const picture of rest) {
        await pass(picture.wait);
        await say(picture);
        watch.look(picture, names() as string[]);
      }
      expect(watch.faults, JSON.stringify(options)).toEqual([]);
      cleanup();
      vi.useRealTimers();
    }
  });

  it.each([["the volume card", "volume", false, "Ausgabe stummschalten"], ["the mixer's output", "mixer", false, "Ausgabe stummschalten"], ["the volume card's button", "volume", true, "Ausgabe stummschalten"],
    ["the mixer's button", "mixer", true, "Ausgabe stummschalten"], ["“−”", "volume", true, "Lautstärke verringern"], ["“+”", "volume", true, "Lautstärke erhöhen"]] as const)("a tap on %s never reaches headphones that connect under it", async (_, kind, buttons, name) => {
    const at = (mark: string) => film("Bluetooth in the middle").find((picture) => picture.mark === mark)!;
    await showAudio(kind, { audio: told(at("before")), ...(buttons ? { controlMode: "buttons" as const, width: 500, height: 400 } : {}) });
    await fingerTap(getByRole("button", name), () => say(at("connected")));
    expect(sets()).toEqual([]);
    // What the card shows is theirs, and so is the next tap.
    expect(queryByRole("button", "Ausgabe: Stummschaltung aufheben")).toBeNull();
    await fingerTap(getByRole("button", name));
    expect(sets()).toHaveLength(1);
    expect(sets()[0]).toMatchObject({ deviceId: "bt" });
  });

  it("a tap that would mute never opens another microphone that takes over under the finger", async () => {
    const mics = (first: boolean) => { const [out, , , mic] = testAudio().devices; return { levels: true as const, sessions: [], devices: [out, { ...mic, active: first }, { ...mic, id: "btmic", active: !first, mute: true }] }; };
    await showAudio("micmute", { audio: mics(true) });
    await fingerTap(getByRole("button", /^Mikro/), () => act(async () => { fakeDeck.actions.patchSnapshot({ audio: mics(false) }); }));
    expect(sets()).toEqual([]);
    await fingerTap(getByRole("button", /^Mikro/));
    expect(sets()).toEqual([{ deviceId: "btmic", mute: false }]);
  });

  it.each([["the volume card", "volume", ".volume-level"], ["the mixer's output", "mixer", ".mix-channel"]] as const)("a finger on %s never sets headphones that connect while it moves", async (_, kind, surface) => {
    const at = (mark: string) => film("Bluetooth in the middle").find((picture) => picture.mark === mark)!, el = document.getElementsByClassName(surface.slice(1)) as HTMLCollectionOf<HTMLElement>;
    await showAudio(kind, { audio: told(at("before")) });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
    const finger = (type: string, y: number) => act(async () => { el[0].dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 50, clientY: y, pointerId: 6, isPrimary: true, pointerType: "touch", button: 0 })); });
    const level = () => el[0].querySelector("[role=slider]")!.getAttribute("aria-valuenow");
    await finger("pointerdown", 80); await finger("pointermove", 60); await pass(200);
    expect([level(), sets()]).toEqual(["50", [{ deviceId: "out", volume: .5 }]]);
    // One more step is still on its way when they connect.
    await finger("pointermove", 55); await say(at("connected")); await pass(200);
    await finger("pointermove", 40); await pass(200);
    expect(level()).toBe("70");
    await finger("pointerup", 40); await pass(200);
    expect(level()).toBe("80");
    expect(sets().filter((args) => (args as { deviceId: string }).deviceId !== "out")).toEqual([]);
    // A new touch belongs to them.
    await finger("pointerdown", 40); await finger("pointermove", 60); await finger("pointerup", 60);
    expect(sets().at(-1)).toEqual({ deviceId: "bt", volume: .6 });
  });
});

it.each([["audioLevel.css", ".volume-under"], ["audioLevel.css", ".level-part"], ["mixerDirect.css", "& > .mix-detail"], ["mixerDirect.css", ".mix-label"]])("%s, %s: a line that clips keeps room for g, p and y, which Safari cuts otherwise", (file, selector) => {
  const css = readFileSync(join(__dirname, file), "utf8"), rule = css.split("\n").join(" ").split("}").find((part) => part.includes(`${selector} {`) && part.includes("overflow: hidden"))!;
  expect(rule).toMatch(/margin-block: -\.1em; padding-block: \.1em;/);
});

it("has the bell of the system sounds on a level in the text's colour, like every line symbol there: the accent is the fill's", () => {
  const css = readFileSync(join(__dirname, "audioLevel.css"), "utf8");
  expect(css).toMatch(/\.level-symbol, \.app \.level \.mix-app > svg \{[^}]*\bcolor: inherit;/);
});
