// The mixer on the PC: its card (no gaps, nothing changes while a finger is on it, one command for every session of a program),
// the list of programs beside it and the large mixer. The rule itself: mixerRule.test.ts, the fader: fader/Fader.test.tsx.
// Invented PCs.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { AudioDialog } from "../AgentDialogs";
import { defaultProfile, loadSavedProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, click, fingerTap, getByRole, key, nameOf, queryByRole, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { film, filmNames, watcher, type Picture } from "../test/mixerFilms";
import { call, game, just, microphone, now, output, plain, scenarios, session, virtual, type MixerScenario } from "../test/mixerScenarios";
import { asRole } from "../test/roles";
import type { AudioSession, Snapshot, Widget, WidgetConfig } from "../types";
import { WidgetContent } from "../widgets";
import { MixerHead } from "./MixerHead";
import { largeColumns } from "./MixerPanel";

const onOpen = vi.fn();
let widget: Widget;
/** `levels`: a film says whether the host reads them, else it does. */
const audio = (told: Pick<MixerScenario, "devices" | "sessions"> & { levels?: true }) => ({ audio: { devices: told.devices, sessions: told.sessions, levels: "levels" in told ? told.levels : true } }) as unknown as Partial<Snapshot>;
/** The card as Grid draws it, with `width` px for its strips. */
async function show(scenario: Pick<MixerScenario, "devices" | "sessions">, { width = 660, height = 240, config = {} as WidgetConfig } = {}) {
  widget = { ...newWidget("mixer", 0, 0), id: "mix", config };
  const profile = defaultProfile();
  profile.layouts.standard = [{ id: "p1", name: "Seite 1", widgets: [widget] }];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, ...audio(scenario) } as Snapshot });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<Card />);
}
function Card() {
  return <div className="app"><div className="grid-stack-item"><article className="widget"><header className="widget-title-bar"><MixerHead widget={current()} label="Audiomixer" onOpen={onOpen} /></header>
    <div className="widget-body"><WidgetContent widget={current()} onOpen={onOpen} /></div></article></div></div>;
}
const current = () => fakeDeck.profile.layouts.standard[0].widgets[0] ?? widget;
/** What the PC says now; the profile may have changed as well. */
const then = async (scenario: Pick<MixerScenario, "devices" | "sessions">) => { await act(async () => { fakeDeck.actions.patchSnapshot(audio(scenario)); }); await render(<Card />); };
const row = () => document.querySelector<HTMLElement>(".mix-strips")!;
/** The row from left to right: names, "+N" and a sentence. */
const places = () => [...row().children].map((el) => el.querySelector(".fader-name")?.textContent!.replaceAll("\u00ad", "").trim() ?? el.textContent);
/** How wide every column is (px). */
const each = () => row().style.getPropertyValue("--each");
const fader = (name: string) => getByRole("slider", name, row());
const sent = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "audio.set").map(([, args]) => args);
const pointer = (el: Element, type: string, y: number) => act(async () => { el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 10, clientY: y, pointerId: 3, isPrimary: true, pointerType: "touch", button: 0 })); });
/** A second finger or the palm touches the same fader while the first one is on it. */
const palm = (target: Element) => act(async () => { for (const type of ["pointerdown", "pointerup"]) target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: 14, clientY: 90, pointerId: 9, isPrimary: false, pointerType: "touch", button: 0 })); });
/** Every fader is `height` px high, its lower end at 100 px. */
const tracks = (height: number) => vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
  return { top: 100 - height, bottom: 100, height, left: 0, right: 20, width: 20, x: 0, y: 100 - height, toJSON: () => ({}) } as DOMRect;
});
const music = (extra: Partial<AudioSession> = {}) => session("Spotify", "out", { ...now, volume: .5, ...extra });
/** Three seconds pass (the test has fake timers): so long a program without a session waits before it leaves. */
const fake = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }), wait = () => act(async () => { vi.advanceTimersByTime(3000); });

beforeEach(() => { asRole("panel"); onOpen.mockReset(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("the mixer card on the PC", () => {
  it("shows the output, the game, the call and the music with their own names, the microphone last", async () => {
    await show(scenarios.headsetGame);
    expect(places()).toEqual(["Ausgabe", "Skyline Drift", "Discord", "Spotify", "Mikro"]);
    expect(allByRole("slider", row()).map(nameOf)).toEqual(["Ausgabe, nur Gaming", "Skyline Drift Lautstärke", "Discord Lautstärke", "Spotify Lautstärke", "Mikrofon-Lautstärke"]);
    expect(row().querySelector(".kind-output .fader-detail")?.textContent).toBe("nur Gaming");
    // The session heard last says the level, not the loudest of all six.
    expect(fader("Discord Lautstärke").getAttribute("aria-valuenow")).toBe("80");
  });

  it("with nothing to hear has the output and the microphone in the same places and one calm sentence between them", async () => {
    await show(scenarios.headsetQuiet);
    expect(places()).toEqual(["Ausgabe", "Gerade spielt keine App.", "Mikro"]);
    // The columns are as wide with nobody there: they never stretch.
    const quiet = each();
    await then(scenarios.headsetGame);
    expect(each()).toBe(quiet);
  });

  it("has columns of at most 100 px, never less than a long name needs where there is room, and all of one width", async () => {
    const wide = async (width: number, height: number) => { cleanup(); await show(scenarios.headsetGame, { width, height }); return parseFloat(each()); };
    // A page of its own, a large card, half a page, and a card so narrow that five share it.
    expect(await wide(1206, 622)).toBe(100);
    expect(await wide(684, 622)).toBe(100);
    expect(await wide(580, 274)).toBe(88);
    expect(await wide(371, 274)).toBeCloseTo((371 - 4 * 8) / 5, 1);
    expect(places()).toEqual(["Ausgabe", "Skyline Drift", "Discord", "Spotify", "Mikro"]);
  });

  it("breaks a program's name of one word rather than cutting it off", async () => {
    await show({ devices: plain, sessions: [music({ name: "RecorderStudio", title: "RecorderStudio" })] }, { width: 318 });
    expect([...row().querySelectorAll(".kind-app .fader-word")].map((word) => word.textContent)).toEqual(["Recorder", "Studio"]);
  });

  it("closes the row where a program left, a moment later, and a new one comes after the last one", async () => {
    fake();
    const [spot, edge, dis] = [music(), session("msedge", "out", now), session("Discord", "out", call)];
    await show({ devices: plain, sessions: [spot, edge, dis] });
    expect(places()).toEqual(["Ausgabe", "Discord", "Edge", "Spotify", "Mikro"]);
    await then({ devices: plain, sessions: [spot, dis] });
    // It may only be on its way to another output: its fader stays for a moment and does nothing.
    await click(getByRole("button", "Edge stummschalten"));
    expect(sent()).toEqual([]);
    expect(places()).toEqual(["Ausgabe", "Discord", "Edge", "Spotify", "Mikro"]);
    await wait();
    expect(places()).toEqual(["Ausgabe", "Discord", "Spotify", "Mikro"]);
    await then({ devices: plain, sessions: [spot, dis, session("Skyline-Win64", "out", { ...now, ...game })] });
    expect(places()).toEqual(["Ausgabe", "Discord", "Spotify", "Skyline Drift", "Mikro"]);
  });

  it("changes the order of nobody when the microphone is gone for a moment, as when headphones change", async () => {
    fake();
    const [spot, edge, dis] = [music(), session("msedge", "out", now), session("Discord", "out", call)];
    await show({ devices: plain, sessions: [spot, edge, dis] });
    await then({ devices: plain, sessions: [spot, edge] });
    await wait();
    await then({ devices: [plain[0]], sessions: [spot, edge] });
    expect(places()).toEqual(["Ausgabe", "Edge", "Spotify"]);
    await then({ devices: plain, sessions: [spot, edge] });
    expect(places()).toEqual(["Ausgabe", "Edge", "Spotify", "Mikro"]);
  });

  it("has the same order when the page is shown again", async () => {
    fake();
    const [spot, edge, dis] = [music(), session("msedge", "out", now), session("Discord", "out", call)];
    await show({ devices: plain, sessions: [edge, spot] });
    await then({ devices: plain, sessions: [edge, spot, dis] });
    await then({ devices: plain, sessions: [spot, dis] });
    await wait();
    expect(places()).toEqual(["Ausgabe", "Spotify", "Discord", "Mikro"]);
    await render(<div />);
    await render(<Card />);
    expect(places()).toEqual(["Ausgabe", "Spotify", "Discord", "Mikro"]);
  });

  it("leaves no gap for a program that ended while another page was shown", async () => {
    const [spot, edge, dis] = [music(), session("msedge", "out", now), session("Discord", "out", call)];
    await show({ devices: plain, sessions: [edge, spot] });
    await then({ devices: plain, sessions: [edge, spot, dis] });
    await render(<div />);
    await then({ devices: plain, sessions: [spot, dis] });
    expect(places()).toEqual(["Ausgabe", "Spotify", "Discord", "Mikro"]);
  });

  it("counts what has no room in the title line, for the eye and for a screen reader", async () => {
    fake();
    // Three places: the output, one program and the microphone.
    await show(scenarios.headsetGame, { width: 206 });
    expect(places()).toEqual(["Ausgabe", "Skyline Drift", "Mikro"]);
    const title = getByRole("button", "Audiomixer öffnen, 2 weitere");
    expect(title.querySelector(".mix-count")?.textContent).toBe("+2");
    await click(title);
    expect(onOpen).toHaveBeenCalledTimes(1);
    await then({ devices: virtual, sessions: [] });
    await wait();
    expect(getByRole("button", "Audiomixer öffnen").querySelector(".mix-count")).toBeNull();
  });

  it("without a title line has “+N” as a column before the microphone that opens the large mixer", async () => {
    await show(scenarios.headsetGame, { width: 276, config: { hideTitle: true } });
    expect(places()).toEqual(["Ausgabe", "Skyline Drift", "2Mixer", "Mikro"]);
    await click(getByRole("button", "2 weitere im Mixer öffnen", row()));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("has a program's icon, its first letter where there is none, and only one speaker in a strip", async () => {
    await show({ devices: plain, sessions: [music({ icon: "https://icons.example/spotify.png" }), session("msedge", "out", now)] });
    const [, edge, spotify] = [...row().children];
    expect(spotify.querySelector<HTMLImageElement>(".mix-app img")?.src).toBe("https://icons.example/spotify.png");
    expect(edge.querySelector(".mix-app")?.textContent).toBe("E");
    await act(async () => { spotify.querySelector("img")!.dispatchEvent(new Event("error")); });
    expect(spotify.querySelector(".mix-app")?.textContent).toBe("S");
    expect(row().querySelector(".kind-output .mix-app")).toBeNull();
  });

  it("says so when there is no output", async () => {
    await show({ devices: [], sessions: [] });
    expect(document.querySelector(".widget-body")?.textContent).toContain("Audio nicht verfügbar");
    await act(async () => { fakeDeck.actions.patchSnapshot({ audio: undefined, audioError: "Der Dienst antwortet nicht." }); });
    expect(document.querySelector(".widget-body")?.textContent).toContain("Der Dienst antwortet nicht.");
  });
});

describe("before the PC has said anything about its sound", () => {
  const silent = () => act(async () => { fakeDeck.actions.patchSnapshot({ audio: undefined }); }), pass = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
  const sentence = "Dein PC meldet seinen Ton noch nicht.";
  /** Nothing to set, nothing to tap and no number that nobody knows. */
  const calm = (el: Element) => { expect(el.querySelector("[role=slider], button:not(:disabled)")).toBeNull(); expect(el.textContent).not.toMatch(/\d|%|Kein Gerät|nicht verfügbar/); };

  it("the mixer has the faint seats of the output and the microphone, after a few seconds one sentence between them, and nothing moves when the state comes", async () => {
    fake();
    await show({ devices: plain, sessions: [] });
    const quiet = places(), wide = each();
    cleanup();
    await show({ devices: [], sessions: [] });
    await silent();
    calm(row());
    expect(places()).toEqual(["Ausgabe", "", "Mikro"]);
    expect([...row().querySelectorAll(".mix-strip")].map((el) => [el.classList.contains("kind-output") ? "output" : "input", el.getAttribute("aria-hidden")])).toEqual([["output", "true"], ["input", "true"]]);
    await pass(4000);
    expect(places()).toEqual(["Ausgabe", "", "Mikro"]);
    await pass(2000);
    expect(places()).toEqual(["Ausgabe", sentence, "Mikro"]);
    expect(getByRole("status", undefined, row()).textContent).toBe(sentence);
    calm(row());
    expect(each()).toBe(wide);
    await then({ devices: plain, sessions: [] });
    expect(places()).toEqual(quiet);
  });

  it("the smallest mixer has the output's seat, then the sentence on all of it", async () => {
    fake();
    await show({ devices: [], sessions: [] }, { width: 130 });
    await silent();
    expect(places()[0]).toBe("Ausgabe");
    await pass(6000);
    expect(places()).toEqual([sentence]);
  });

  it("keeps the programs' places over a moment without any state", async () => {
    const [spot, edge, dis] = [music(), session("msedge", "out", now), session("Discord", "out", call)];
    await show({ devices: plain, sessions: [edge, spot] });
    await then({ devices: plain, sessions: [edge, spot, dis] });
    const before = places();
    await render(<div />);
    await silent();
    await render(<Card />);
    expect(places()).toEqual(["Ausgabe", "", "Mikro"]);
    await then({ devices: plain, sessions: [dis, spot, edge] });
    expect(places()).toEqual(before);
  });

  it.each([["the volume card", "volume", {}], ["the volume tile of the PC controls", "controls", { controlTiles: ["volume"] }]] as const)("%s has its frame without a number, then says so", async (_, kind, config) => {
    fake();
    fakeDeck.reset({ snapshot: { ...emptySnapshot, audio: undefined } as Snapshot });
    await render(<div className="app"><WidgetContent widget={{ ...newWidget(kind, 0, 0), id: "vol", config: config as WidgetConfig }} onOpen={onOpen} /></div>);
    const frame = () => document.querySelector(".volume-card")!;
    calm(frame());
    expect([frame().querySelector(".fader")!.getAttribute("aria-hidden"), frame().textContent]).toEqual(["true", "Lautstärke"]);
    await pass(6000);
    expect(document.querySelector(".deck-tile small")!.textContent).toBe("Noch nicht gemeldet");
    await act(async () => { fakeDeck.actions.patchSnapshot(audio({ devices: plain, sessions: [] })); });
    expect(getByRole("slider", "Lautstärke").getAttribute("aria-valuetext")).toMatch(/^62\s%$/);
  });

  it("the large mixer says it at once: whoever opens it wants to know", async () => {
    fakeDeck.reset({ snapshot: { ...emptySnapshot, audio: undefined } as Snapshot });
    await render(<div className="app" />);
    await render(<div className="app"><AudioDialog onClose={() => undefined} /></div>);
    await settle();
    expect(document.body.textContent).toContain(sentence);
    expect(document.body.textContent).not.toContain("Audio nicht verfügbar");
  });
});

it("never squeezes the tiles of the list: each row is as high as its two lines, and the list scrolls", () => {
  const css = readFileSync(join(__dirname, "mixerApps.css"), "utf8");
  expect(css.split("}").find((rule) => rule.includes(".mixer-apps-list {") && rule.includes("display: grid"))).toContain("grid-auto-rows: max-content");
});

it("keeps room for “+N” beside its title on the title line, not on the card: a card cannot ask for its own width", () => {
  const css = readFileSync(join(__dirname, "../design/widgetLayout.css"), "utf8"), title = css.slice(css.indexOf("/* The title line:"), css.indexOf("/* On a low card the button"));
  expect(title.match(/--beside:/g)).toHaveLength(3);
  expect(title.match(/\.widget-title-bar \{--beside:/g)).toHaveLength(3);
});

describe("a touch on the mixer", () => {
  it("changes nothing on the card while the finger is down and for three seconds after; the levels go on", async () => {
    fake();
    tracks(150);
    const spot = music(), edge = session("msedge", "out", now);
    await show({ devices: plain, sessions: [spot, edge] });
    await pointer(fader("Edge Lautstärke"), "pointerdown", 50);
    await then({ devices: plain, sessions: [{ ...spot, volume: .3 }, session("Discord", "out", call)] });
    expect(places()).toEqual(["Ausgabe", "Edge", "Spotify", "Mikro"]);
    expect(fader("Spotify Lautstärke").getAttribute("aria-valuenow")).toBe("30");
    // Its program ended meanwhile: the fader stays and does nothing.
    const before = sent().length;
    await palm(fader("Edge Lautstärke"));
    await pointer(fader("Edge Lautstärke"), "pointermove", 20);
    await pointer(fader("Edge Lautstärke"), "pointerup", 20);
    expect(sent()).toHaveLength(before);
    await act(async () => { vi.advanceTimersByTime(2900); });
    expect(places()).toContain("Edge");
    await act(async () => { vi.advanceTimersByTime(200); });
    expect(places()).toEqual(["Ausgabe", "Spotify", "Discord", "Mikro"]);
  });

  it("gives no place away under the finger, however important somebody else becomes", async () => {
    fake();
    tracks(150);
    // Four places: the output, two programs and the microphone.
    const [edge, spot, dis] = [session("msedge", "out", just), music(), session("Discord", "out", just)];
    await show({ devices: plain, sessions: [edge, spot, dis] }, { width: 276 });
    const before = places();
    expect(before).toEqual(["Ausgabe", "Discord", "Spotify", "Mikro"]);
    await pointer(fader("Spotify Lautstärke"), "pointerdown", 50);
    await then({ devices: plain, sessions: [{ ...edge, ...call }, spot, dis] });
    expect(places()).toEqual(before);
    await pointer(fader("Spotify Lautstärke"), "pointerup", 50);
    await act(async () => { vi.advanceTimersByTime(3100); });
    expect(places()).toEqual(["Ausgabe", "Edge", "Spotify", "Mikro"]);
  });

  it("a turn of the wheel is a touch as well: nobody comes or goes for three seconds", async () => {
    fake();
    const [edge, spot, dis] = [session("msedge", "out", now), music(), session("Discord", "out", call)];
    await show({ devices: plain, sessions: [edge, spot] });
    const before = places();
    await act(async () => { fader("Spotify Lautstärke").dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100 })); });
    await act(async () => { vi.advanceTimersByTime(0); });
    expect(sent().at(-1)).toMatchObject({ sessions: [{ volume: .52 }] });
    await then({ devices: plain, sessions: [edge, spot, dis] });
    expect(places()).toEqual(before);
    await act(async () => { vi.advanceTimersByTime(3100); });
    expect(places()).toContain("Discord");
  });

  it("a choice in the list counts at once, also right after a touch", async () => {
    fake();
    await show({ devices: plain, sessions: [music(), session("msedge", "out", now), session("steam")] });
    await key(fader("Spotify Lautstärke"), "ArrowUp");
    await act(async () => { fakeDeck.actions.update((p) => { p.layouts.standard[0].widgets[0].config = { mixerHidden: ["msedge"], mixerPinned: ["steam"] }; }); });
    await render(<Card />);
    expect(places()).not.toContain("Edge");
    expect(places()).toContain("Steam");
  });

  it("a tap on mute belongs to what the finger came down on: headphones that become the output meanwhile stay audible", async () => {
    const phones = output("bt", "Kopfhörer (Demo Buds)", { active: true, communications: true });
    await show({ devices: plain, sessions: [] });
    await fingerTap(getByRole("button", "Ausgabe stummschalten"), () => then({ devices: [{ ...plain[0], active: false, communications: false }, phones, plain[1]], sessions: [] }));
    expect(sent()).toEqual([]);
    // The next tap is for them, and so is the keyboard, also after a finger that slid away from the button before.
    await fingerTap(getByRole("button", "Ausgabe stummschalten"));
    expect(sent()).toEqual([{ deviceId: "bt", mute: true }]);
    await act(async () => { getByRole("button", "Ausgabe: Stummschaltung aufheben").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 8 })); });
    await then({ devices: plain, sessions: [] });
    await click(getByRole("button", "Ausgabe stummschalten"));
    expect(sent().at(-1)).toEqual({ deviceId: "out", mute: true });
  });

  it("a stream that opens during a drag gets the level the finger sets, not a part of it", async () => {
    fake();
    tracks(200);
    const step = () => act(async () => { vi.advanceTimersByTime(140); });
    const one = music({ volume: .4, lead: true }), next = session("Spotify", "out", { ...now, volume: .8 });
    const levels = () => (sent().at(-1) as { sessions: { volume: number }[] }).sessions.map((s) => s.volume);
    await show({ devices: plain, sessions: [one] });
    // 10 px make it a pull, 80 px of 200 are 40 %.
    await pointer(fader("Spotify Lautstärke"), "pointerdown", 95);
    await pointer(fader("Spotify Lautstärke"), "pointermove", 5);
    await step();
    expect(levels()).toEqual([.8]);
    // The next song begins at the volume Windows remembers for the program.
    await then({ devices: plain, sessions: [{ ...one, volume: .8 }, next] });
    await pointer(fader("Spotify Lautstärke"), "pointerup", 5);
    expect(levels()).toEqual([.8, .8]);
    await pointer(fader("Spotify Lautstärke"), "pointerdown", 5);
    await pointer(fader("Spotify Lautstärke"), "pointermove", 95);
    await pointer(fader("Spotify Lautstärke"), "pointerup", 95);
    expect(levels()).toEqual([.4, .4]);
    // The same when it comes while everything is at 0.
    cleanup();
    await show({ devices: plain, sessions: [one] });
    await pointer(fader("Spotify Lautstärke"), "pointerdown", 5);
    await pointer(fader("Spotify Lautstärke"), "pointermove", 95);
    await step();
    expect(levels()).toEqual([0]);
    await then({ devices: plain, sessions: [{ ...one, volume: 0 }, { ...next, volume: 0 }] });
    await pointer(fader("Spotify Lautstärke"), "pointerup", 95);
    await pointer(fader("Spotify Lautstärke"), "pointerdown", 95);
    await pointer(fader("Spotify Lautstärke"), "pointermove", -15);
    await pointer(fader("Spotify Lautstärke"), "pointerup", -15);
    expect(levels()).toEqual([.5, .5]);
  });

  it("never jumps to the finger, however high the fader is: only its way counts, and the number shows while it goes", async () => {
    for (const height of [61, 300]) {
      tracks(height);
      await show({ devices: plain, sessions: [music()] });
      const spotify = fader("Spotify Lautstärke");
      await pointer(spotify, "pointerdown", 95);
      await pointer(spotify, "pointermove", 90);
      await pointer(spotify, "pointerup", 90);
      expect([sent(), spotify.getAttribute("aria-valuenow"), row().textContent]).toEqual([[], "50", expect.not.stringMatching(/\d/)]);
      await pointer(spotify, "pointerdown", 95);
      await pointer(spotify, "pointermove", 85 - Math.max(120, height) / 10);
      expect([spotify.getAttribute("aria-valuenow"), row().querySelector(".fader-bubble b")?.textContent]).toEqual(["60", "60\u202f%"]);
      // The finger may leave the fader.
      await pointer(spotify, "pointermove", -225);
      await pointer(spotify, "pointerup", -225);
      expect(sent().at(-1)).toMatchObject({ sessions: [{ volume: 1 }] });
      cleanup();
    }
  });

  it("sends one command for every session of a program, in the proportions from before the touch", async () => {
    fake();
    const one = session("obs64", "out", { ...now, volume: .4, lead: true }), two = session("obs64", "o2", { volume: 1 }), refs = [one, two].map((s) => ({ deviceId: s.deviceId, sessionId: s.id }));
    const after = (a: number, b: number) => ({ devices: plain, sessions: [{ ...one, volume: a }, { ...two, volume: b }] });
    await show(after(.4, 1));
    const obs = () => fader("OBS Studio Lautstärke");
    await key(obs(), "Home");
    expect(sent()).toEqual([{ sessions: [{ ...refs[0], volume: 0 }, { ...refs[1], volume: 0 }] }]);
    await then(after(0, 0));
    // Back up within three seconds: nothing was lost on the way through 0.
    await key(obs(), "PageUp");
    await then(after(.1, .25));
    await key(obs(), "PageUp");
    expect(sent().at(-1)).toEqual({ sessions: [{ ...refs[0], volume: .2 }, { ...refs[1], volume: .5 }] });
    // Three seconds later a new touch begins with what is there then.
    await then(after(.2, .2));
    await act(async () => { vi.advanceTimersByTime(3100); });
    await key(obs(), "PageUp");
    expect(sent().at(-1)).toEqual({ sessions: [{ ...refs[0], volume: .3 }, { ...refs[1], volume: .3 }] });
  });

  it("mutes every session with one command, the output and the microphone with their own", async () => {
    const one = music({ mute: false }), two = session("Spotify", "o2", { volume: .5 });
    await show({ devices: plain, sessions: [one, two] });
    await click(getByRole("button", "Spotify stummschalten"));
    await click(getByRole("button", "Ausgabe stummschalten"));
    expect(sent()).toEqual([{ sessions: [{ deviceId: "out", sessionId: one.id }, { deviceId: "o2", sessionId: two.id }], mute: true }, { deviceId: "out", mute: true }]);
  });

  it("unmutes with every session, running or not: the PC knows which ones were muted here", async () => {
    const [one, two, three] = [music({ mute: true }), session("Spotify", "o2", { mute: true }), session("Spotify", "o3")];
    await show({ devices: plain, sessions: [two, one, three] });
    await click(getByRole("button", "Spotify: Stummschaltung aufheben"));
    expect(sent()).toEqual([{ sessions: [one, two, three].map(({ deviceId, id }) => ({ deviceId, sessionId: id })), mute: false }]);
  });
});

describe("the hard moments, played by the real host", () => {
  const row9 = (...names: string[]) => ["Ausgabe", ...names, "Mikro"], quiet = row9("Gerade spielt keine App.");
  /** Plays a film on the card; `each`: what else happens at a picture. */
  async function play(name: string, { each, ...options }: { width?: number; config?: WidgetConfig; each?: (picture: Picture) => Promise<void> | void } = {}) {
    fake();
    const watch = watcher();
    for (const [i, picture] of film(name).entries()) {
      await act(async () => { vi.advanceTimersByTime(picture.wait); });
      await (i ? then(picture) : show(picture, options));
      await each?.(picture);
      watch.look(picture, places());
    }
    return watch;
  }
  /** What stands on the card at each mark: who stays keeps the order, a new one comes after the last one. */
  const wanted: Record<string, Record<string, string[]>> = {
    headset: { quiet, music: row9("Loud Music"), call: row9("Loud Music", "Blue Chat"), game: row9("Loud Music", "Blue Chat", "Skyline Drift"), "next song": row9("Loud Music", "Blue Chat", "Skyline Drift"),
      loading: row9("Loud Music", "Blue Chat", "Skyline Drift"), "call over": row9("Loud Music", "Blue Chat", "Skyline Drift"), "call long over": row9("Loud Music", "Skyline Drift"), "game over": row9("Loud Music"), "quiet again": quiet },
    // The outputs go and come: nobody blinks.
    "headset, streaming mode": Object.fromEntries(["before", "outputs gone", "on the real headset", "outputs back", "streaming"].map((mark) => [mark, row9("Skyline Drift", "Loud Music", "Blue Chat")])),
    "a call in the browser": { music: row9("Loud Music"), "just joined": row9("Loud Music"), call: row9("Loud Music", "Quick Browser"), "ten minutes later": row9("Quick Browser"), "call over": row9("Quick Browser"),
      "another tab": row9("Quick Browser"), "long over": quiet },
    "a ping during music": { music: row9("Loud Music"), ping: row9("Loud Music"), later: row9("Loud Music") },
    "two games": { "first game, silent": row9("Skyline Drift"), "second game": row9("Skyline Drift", "Harvest Kingdom"), call: row9("Skyline Drift", "Harvest Kingdom", "Blue Chat"), "first game closed": row9("Harvest Kingdom", "Blue Chat") },
    // Its sounds count for the launcher only until it is known as a game; then the silent launcher is gone.
    "a launcher with a silent stream": { launcher: quiet, "game not known yet": row9("Harbor"), "game known": row9("Harbor Tales"), "a minute later": row9("Harbor Tales") },
    "Bluetooth in the middle": Object.fromEntries(["before", "connected", "sound moved", "later", "battery empty", "back"].map((mark) => [mark, row9("Loud Music", "Blue Chat")])),
    // Windows' audio service restarts: nobody notices one failed try, and after some seconds without levels the launcher's
    // open stream counts until they are back.
    "one renewal fails": Object.fromEntries(["before", "not back yet", "back", "a minute later"].map((mark) => [mark, row9("Loud Music", "Paper Messenger", "Quick Browser")])),
    "renewals fail for a while": { ...Object.fromEntries(["before", "still trying", "back"].map((mark) => [mark, row9("Loud Music", "Paper Messenger", "Quick Browser")])), "given up": row9("Loud Music", "Paper Messenger", "Quick Browser", "Harbor"),
      later: row9("Loud Music", "Paper Messenger") },
    "another output": Object.fromEntries(["before", "chosen", "sound moved", "later"].map((mark) => [mark, row9("Loud Music", "Quick Browser")])),
  };
  it.each(Object.keys(wanted))("%s", async (name) => {
    const { seen, faults } = await play(name);
    expect(faults).toEqual([]);
    expect(seen).toEqual(wanted[name]);
  });

  it.each(filmNames)("%s: with few places, and with all apps, nobody stands there twice, changes the order or blinks either", async (name) => {
    for (const options of [{ width: 276 }, { width: 900, config: { mixerMode: "all" as const } }]) {
      expect((await play(name, options)).faults, JSON.stringify(options)).toEqual([]);
      cleanup();
    }
    // With one place for all of them two may take turns: a call that begins a second before a program is known as a game.
    expect((await play(name, { width: 206 })).faults.filter((fault) => !fault.includes(" was gone for "))).toEqual([]);
  });

  it("kept from before the update: the pin that changed nothing is gone, the other one is always there", async () => {
    const old = defaultProfile();
    old.settings.schema = 12;
    old.layouts.standard = [{ id: "p1", name: "Seite 1", widgets: [{ ...newWidget("mixer", 0, 0), config: { mixerPinned: ["steam", "Backup"] } }] }];
    const { config } = loadSavedProfile(JSON.parse(JSON.stringify(old))).layouts.standard[0].widgets[0];
    const { seen, faults } = await play("kept from before the update", { config });
    expect(faults).toEqual([]);
    expect(seen).toEqual({ quiet: row9("Night Backup"), music: row9("Night Backup", "Loud Music"), closed: row9("Loud Music"), "open again": row9("Loud Music", "Night Backup") });
  });

  it("restarted while muted: stays while it runs, comes back only when wanted, and one tap makes it audible", async () => {
    const { seen, faults } = await play("restarted while muted", { each: async ({ tap, sends }) => {
      if (tap === "unmute") {
        // Not on the card: a tap on its tile in the list pins it.
        expect(places()).toEqual(row9("Loud Music"));
        await act(async () => { fakeDeck.actions.update((p) => { p.layouts.standard[0].widgets[0].config = { mixerPinned: ["browser"] }; }); });
        await render(<Card />);
      }
      if (!tap) return;
      await click(getByRole("button", tap === "mute" ? "Quick Browser stummschalten" : "Quick Browser: Stummschaltung aufheben"));
      expect(sent().at(-1)).toEqual(sends);
    } });
    expect(faults).toEqual([]);
    expect(seen).toEqual({ "both play": ["Ausgabe", "Loud Music", "Quick Browser", "Mikro"], "muted for ten minutes": ["Ausgabe", "Loud Music", "Quick Browser", "Mikro"], closed: row9("Loud Music"), "opened again": row9("Loud Music"),
      unmuted: ["Ausgabe", "Loud Music", "Quick Browser", "Mikro"] });
  });

  it("muted, then the next video: stays in its place until it is unmuted, then as long as anything that was just heard", async () => {
    const { seen, faults } = await play("muted, then the next video", { each: async ({ tap, sends }) => {
      if (!tap) return;
      await click(getByRole("button", tap === "mute" ? "Quick Browser stummschalten" : "Quick Browser: Stummschaltung aufheben"));
      expect(sent().at(-1)).toEqual(sends);
    } });
    expect(faults).toEqual([]);
    const both = row9("Loud Music", "Quick Browser");
    expect(seen).toEqual({ "both play": both, "muted for ten minutes": both, "between two videos": both, "the next video": both, "paused for ten minutes": both, "unmuted, still paused": both, "five minutes later": row9("Loud Music") });
  });

  it("a finger on the volume tile never sets headphones that connect while it moves", async () => {
    fake();
    const step = () => act(async () => { vi.advanceTimersByTime(150); });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 200, height: 40, right: 200, bottom: 40, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(40);
    const at = (mark: string) => film("Bluetooth in the middle").find((one) => one.mark === mark)!;
    fakeDeck.reset({ snapshot: { ...emptySnapshot, ...audio(at("before")) } as Snapshot });
    await render(<div className="app"><WidgetContent widget={{ ...newWidget("volume", 0, 0), id: "vol" }} onOpen={onOpen} /></div>);
    const bar = () => getByRole("slider", "Lautstärke"), level = () => bar().getAttribute("aria-valuenow");
    const finger = (type: string, x: number) => act(async () => { bar().dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 20, pointerId: 3, isPrimary: true, button: 0, pointerType: "touch" })); });
    // From 30 %: 10 px make it a pull, 20 of 200 px are 10 %.
    await finger("pointerdown", 30); await finger("pointermove", 60); await step();
    await act(async () => { fakeDeck.actions.patchSnapshot(audio(at("connected"))); });
    await finger("pointermove", 100); await step();
    expect(level()).toBe("60");
    await finger("pointerup", 100);
    expect(level()).toBe("80");
    // A new touch belongs to them.
    await finger("pointerdown", 100); await finger("pointermove", 30); await finger("pointerup", 30);
    expect(sent()).toEqual([{ deviceId: "out", volume: .4 }, { deviceId: "bt", volume: .5 }]);
  });

  it("a tap that would mute never opens another microphone that takes over under the finger", async () => {
    const mics = (first: boolean) => ({ devices: [plain[0], microphone({ active: first }), microphone({ id: "btmic", name: "Headset (Demo Buds)", active: !first, mute: true })], sessions: [] });
    fakeDeck.reset({ snapshot: { ...emptySnapshot, ...audio(mics(true)) } as Snapshot });
    await render(<div className="app"><WidgetContent widget={{ ...newWidget("micmute", 0, 0), id: "mic" }} onOpen={onOpen} /></div>);
    await fingerTap(getByRole("button", /^Mikro/), () => act(async () => { fakeDeck.actions.patchSnapshot(audio(mics(false))); }));
    expect(sent()).toEqual([]);
    await fingerTap(getByRole("button", /^Mikro/));
    expect(sent()).toEqual([{ deviceId: "btmic", mute: false }]);
  });

  it("a finger on “Ausgabe” never sets another output than the one it began with: headphones that connect keep their volume", async () => {
    tracks(150);
    const out = () => row().querySelector<HTMLElement>(".kind-output [role=slider]")!, level = () => out().getAttribute("aria-valuenow");
    await play("Bluetooth in the middle", { each: async ({ mark }) => {
      const step = () => act(async () => { vi.advanceTimersByTime(140); });
      // From 30 %, 15 px are 10 %, after the 10 that make it a pull.
      if (mark === "before") { await pointer(out(), "pointerdown", 80); await pointer(out(), "pointermove", 55); await step(); }
      if (mark === "connected") { await palm(out()); await pointer(out(), "pointermove", 40); await step(); expect(level()).toBe("50"); }
      if (mark === "sound moved") { await palm(out()); await pointer(out(), "pointermove", 25); await pointer(out(), "pointerup", 25); await step(); expect(level()).toBe("80"); }
      // A new touch belongs to the new output.
      if (mark === "later") { await pointer(out(), "pointerdown", 25); await pointer(out(), "pointermove", 95); await pointer(out(), "pointerup", 95); }
    } });
    expect(sent()).toEqual([{ deviceId: "out", volume: .4 }, { deviceId: "bt", volume: .4 }]);
  });

  it("a finger on a program that begins anew on the other output sets the level it shows, not a multiple of it", async () => {
    tracks(150);
    const song = () => fader("Loud Music Lautstärke");
    await play("Bluetooth in the middle", { each: async ({ mark, sessions }) => {
      if (mark === "before") { await pointer(song(), "pointerdown", 80); await pointer(song(), "pointermove", 55); }
      if (mark !== "sound moved") return;
      const [before, now] = sessions.filter((s) => s.name === "music"), was = Number(song().getAttribute("aria-valuenow")) / 100;
      await pointer(song(), "pointermove", 40);
      await pointer(song(), "pointerup", 40);
      const { sessions: set } = sent().at(-1) as { sessions: { sessionId: string; volume: number }[] }, volumeOf = (id: string) => set.find((s) => s.sessionId === id)!.volume;
      // What the finger set is what the one now heard gets, the silent one in proportion.
      expect(volumeOf(now.id)).toBeCloseTo(was + .1, 2);
      expect(volumeOf(before.id)).toBeLessThanOrEqual(volumeOf(now.id));
    } });
  });
});

describe("the list of programs beside the card", () => {
  const list = () => getByRole("dialog", "Apps im Mixer"), options = () => getByRole("button", "Apps im Mixer wählen");
  const tiles = () => [...list().querySelectorAll<HTMLElement>("[data-state]")].map((el) => `${nameOf(el)} | ${el.dataset.state}`);
  const tile = (name: string) => [...list().querySelectorAll<HTMLElement>("[data-state]")].find((el) => nameOf(el).startsWith(`${name},`))!;
  const quiet = () => [session("Discord", "out", call), session("msedge", "out", just), session("Spotify"), session("steam")];

  it("opens and closes with the button, holds the focus and gives it back", async () => {
    await show({ devices: plain, sessions: quiet() });
    options().focus();
    await click(options());
    expect(options().getAttribute("aria-expanded")).toBe("true");
    expect(list().contains(document.activeElement)).toBe(true);
    await key(document.activeElement!, "Escape");
    expect(queryByRole("dialog", "Apps im Mixer")).toBeNull();
    expect(document.activeElement).toBe(options());
    await click(options());
    await click(getByRole("button", "Schließen", list()));
    expect(queryByRole("dialog", "Apps im Mixer")).toBeNull();
  });

  it("begins with what is on the card and says of each why; a tap counts at once and moves no tile", async () => {
    await show({ devices: plain, sessions: quiet() });
    await click(options());
    expect(list().textContent).toContain("Zeigt dein Spiel, was du gerade hörst und was du hier anheftest.");
    const order = ["Discord, Nutzt Mikro, im Mixer | automatic", "Edge, Eben gehört, im Mixer | automatic", "Spotify, Kein Ton, nicht im Mixer | automatic", "Steam, Kein Ton, nicht im Mixer | automatic"];
    expect(tiles()).toEqual(order);
    expect(tile("Discord").getAttribute("aria-pressed")).toBe("true");
    await click(tile("Spotify"));
    await render(<Card />);
    await click(tile("Discord"));
    await render(<Card />);
    expect(current().config).toMatchObject({ mixerPinned: ["Spotify"], mixerHidden: ["Discord"] });
    expect(tiles()).toEqual(["Discord, Bleibt weg, nicht im Mixer | hidden", order[1], "Spotify, Angeheftet, im Mixer | kept", order[3]]);
    // The new one came after the others, then the row closed where Discord was.
    expect(places()).toEqual(["Ausgabe", "Edge", "Spotify", "Mikro"]);
    await click(tile("Discord"));
    await click(tile("Spotify"));
    await render(<Card />);
    expect(current().config).toEqual({});
    expect(tiles()).toEqual(order);
  });

  it("shows a chosen program that is not open, and keeps its tile after the choice is undone", async () => {
    await show({ devices: plain, sessions: quiet() }, { config: { mixerHidden: ["Backup"] } });
    await click(options());
    expect(tiles().at(-1)).toBe("Backup, Nicht geöffnet, nicht im Mixer | hidden");
    await click(tile("Backup"));
    await render(<Card />);
    expect(tiles().at(-1)).toBe("Backup, Nicht geöffnet, nicht im Mixer | automatic");
    expect(current().config).toEqual({});
  });

  it("switches to all apps, and back to automatic with a way back", async () => {
    await show({ devices: plain, sessions: quiet() }, { config: { mixerPinned: ["steam"], mixerHidden: ["msedge"] } });
    await click(options());
    await click(getByRole("radio", "Alle Apps", list()));
    await render(<Card />);
    expect(current().config.mixerMode).toBe("all");
    expect(list().textContent).toContain("Zeigt jede App, die Ton machen kann.");
    const reset = () => getByRole("button", "Alles wieder automatisch", list()) as HTMLButtonElement;
    await click(reset());
    await render(<Card />);
    expect(current().config).toEqual({ mixerMode: "all" });
    expect(reset().disabled).toBe(true);
    const [text, action] = fakeDeck.actions.toast.mock.lastCall!;
    expect([text, action?.label]).toEqual(["Auswahl zurückgesetzt.", "Rückgängig"]);
    await act(async () => { action!.run(); });
    expect(current().config).toEqual({ mixerMode: "all", mixerPinned: ["steam"], mixerHidden: ["msedge"] });
  });

  it("says so when no app can make sound", async () => {
    await show({ devices: plain, sessions: [] });
    await click(options());
    expect(list().textContent).toContain("Gerade kann keine App Ton machen.");
  });
});

describe("the large mixer on the PC", () => {
  const large = async (scenario: Pick<MixerScenario, "devices" | "sessions">, selection?: Widget) => {
    const profile = defaultProfile();
    if (selection) profile.layouts.standard = [{ id: "p1", name: "Seite 1", widgets: [selection] }];
    fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, ...audio(scenario) } as Snapshot });
    // A window stands in the app, which is there before it.
    await render(<div className="app" />);
    await render(<div className="app"><AudioDialog onClose={() => undefined} selection={selection} /></div>);
    await settle();
  };
  const lines = () => [...row().children].map((el) => el.querySelector(".fader-detail")?.textContent ?? "");

  it("shows only what counts without any mixer card, too, and where a program plays when that is not the usual output", async () => {
    await large(scenarios.headsetGame);
    expect(places()).toEqual(["Ausgabe", "Skyline Drift", "Discord", "Spotify", "Mikro"]);
    expect(lines()).toEqual(["nur Gaming", "", "Chat", "Media", ""]);
    expect(queryByRole("button", "Apps auswählen")).toBeNull();
  });

  it("shows all apps on a tap, also hidden ones, and fewer again; the first ones keep their places", async () => {
    await large(scenarios.hiddenCall, { ...newWidget("mixer", 0, 0), id: "mix", config: { mixerHidden: ["Discord"] } });
    expect(places()).toEqual(["Ausgabe", "Spotify", "Mikro"]);
    await click(getByRole("button", "Alle Apps zeigen"));
    expect(places()).toEqual(["Ausgabe", "Spotify", "Discord", "Mikro"]);
    await click(getByRole("button", "Weniger Apps zeigen"));
    expect(places()).toEqual(["Ausgabe", "Spotify", "Mikro"]);
  });

  it("shows all channels where they fit, else half of the next one beside the microphone", () => {
    // A usual window, an upright one of 480 px, the same with ten channels, and a wide one with ten.
    expect(largeColumns(976, 5, 1)).toBe(100);
    expect(largeColumns(976, 5, 1.4)).toBe(140);
    expect(largeColumns(430, 5, 1)).toBe(78);
    for (const [width, count, scale] of [[430, 10, 1], [744, 10, 1], [540, 9, 1.4], [320, 6, 1]]) {
      const each = largeColumns(width, count, scale), before = (width - each - 10) % (each + 10) / each;
      expect(each).toBeGreaterThanOrEqual(76 * scale);
      expect(each).toBeLessThan(100 * scale);
      expect(before, `${width}`).toBeCloseTo(.45, 1);
    }
    // Before it is measured: as wide as they get.
    expect(largeColumns(0, 5, 1)).toBe(100);
  });

  it("has nothing but the faders: no − and +, and the arrow keys for who cannot pull", async () => {
    await large({ devices: plain, sessions: [music()] });
    expect(allByRole("button", row()).filter((el) => /verringern$|erhöhen$/.test(nameOf(el)))).toEqual([]);
    await key(getByRole("slider", "Spotify Lautstärke"), "ArrowUp");
    expect(sent().at(-1)).toMatchObject({ sessions: [{ volume: .51 }] });
  });

  it.each(filmNames)("%s, played by the real host: nobody stands there twice, changes the order or blinks", async (name) => {
    fake();
    const watch = watcher();
    for (const [i, picture] of film(name).entries()) {
      await act(async () => { vi.advanceTimersByTime(picture.wait); });
      await (i ? act(async () => { fakeDeck.actions.patchSnapshot(audio(picture)); }) : large(picture));
      watch.look(picture, places());
    }
    expect(watch.faults).toEqual([]);
  });

  it("opens the list of the card it belongs to, over the window", async () => {
    await large(scenarios.hiddenCall, { ...newWidget("mixer", 0, 0), id: "mix", config: { mixerHidden: ["Discord"] } });
    await click(getByRole("button", "Apps auswählen"));
    expect(getByRole("dialog", "Apps im Mixer").textContent).toContain("Bleibt weg");
    await key(document.activeElement!, "Escape");
    expect(queryByRole("dialog", "Apps im Mixer")).toBeNull();
    expect(queryByRole("dialog", "Audiomixer")).not.toBeNull();
  });

  it("has the output's name in up to three lines, whole or not at all", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1000);
    const named = (name: string) => ({ devices: [output("out", `Lautsprecher (${name})`, { active: true, communications: true }), output("o2", "Demo Monitor (Demo Grafik)"), microphone()], sessions: [music()] });
    await large(named("Demo PRO X Gaming Headset"));
    expect(lines()).toEqual(["Demo PRO X Gaming Headset", "", ""]);
    expect(row().querySelector<HTMLElement>(".kind-output")!.style.getPropertyValue("--lines")).toBe("4");
    // It breaks there; the rule for a card, where it has one line only, says otherwise.
    expect(readFileSync(join(__dirname, "mixerPanel.css"), "utf8")).toMatch(/\.mixer-board\.large \.fader-detail \{ white-space: normal;/);
    // On a large panel the letters of a window are larger: a name that would need a fourth line then is not there at all.
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => { const style = real(el, pseudo), value = style.getPropertyValue.bind(style); style.getPropertyValue = (name) => (name === "--font-scale" ? "1.6" : value(name)); return style; });
    await large(named("Demo PRO X Gaming Headset Digital"));
    expect(lines()).toEqual(["", "", ""]);
    vi.mocked(window.getComputedStyle).mockRestore();
    await large(named("Digitalausgang Raumklangverarbeitung Wohnzimmer"));
    expect(lines()).toEqual(["", "", ""]);
    expect(getByRole("slider", "Ausgabe, Digitalausgang Raumklangverarbeitung Wohnzimmer", row())).toBeTruthy();
  });

  it("links to Windows' own volume mixer and has no line under its title", async () => {
    await large(scenarios.headsetGame);
    await click(getByRole("button", "Windows-Lautstärkemixer"));
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("system.open", { name: "volumes" });
    expect(document.querySelector(".dialog-title p")).toBeNull();
  });
});
