// The mixer on the PC: its card (places that do not move, nothing changes while a finger is on it, one command for every
// session of a program), the list of programs beside it and the large mixer. The rule itself: mixerRule.test.ts. Invented PCs.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { AudioDialog } from "../AgentDialogs";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, click, getByRole, key, nameOf, queryByRole, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { call, game, just, microphone, now, output, plain, scenarios, session, virtual, type MixerScenario } from "../test/mixerScenarios";
import { asRole } from "../test/roles";
import type { AudioSession, Snapshot, Widget, WidgetConfig } from "../types";
import { WidgetContent } from "../widgets";
import { MixerHead } from "./MixerHead";

const onOpen = vi.fn();
let widget: Widget;
const audio = ({ devices, sessions }: Pick<MixerScenario, "devices" | "sessions">) => ({ audio: { devices, sessions, levels: true } }) as unknown as Partial<Snapshot>;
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
/** The row from left to right: names, "_" for a faint place, a sentence. */
const places = () => [...row().children].map((el) => el.classList.contains("mix-free") ? "_" : el.querySelector(".mix-title")?.textContent!.replaceAll("\u00ad", "").trim() ?? el.textContent);
const fader = (name: string) => getByRole("slider", name, row());
const sent = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "audio.set").map(([, args]) => args);
const pointer = (el: Element, type: string, y: number) => act(async () => { el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 10, clientY: y, pointerId: 3, button: 0 })); });
/** Every fader's track is `height` px high, its lower end at 100 px. */
const tracks = (height: number) => vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
  return { top: 100 - height, bottom: 100, height, left: 0, right: 20, width: 20, x: 0, y: 100 - height, toJSON: () => ({}) } as DOMRect;
});
const music = (extra: Partial<AudioSession> = {}) => session("Spotify", "out", { ...now, volume: .5, ...extra });

beforeEach(() => { asRole("panel"); onOpen.mockReset(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("the mixer card on the PC", () => {
  it("shows the output, the game, the call and the music with their own names, the microphone last", async () => {
    await show(scenarios.headsetGame);
    expect(places()).toEqual(["Ausgabe", "Skyline Drift", "Discord", "Spotify", "Mikro"]);
    expect(allByRole("slider", row()).map(nameOf)).toEqual(["Ausgabe, nur Gaming", "Skyline Drift Lautstärke", "Discord Lautstärke", "Spotify Lautstärke", "Mikrofon-Lautstärke"]);
    expect(row().querySelector(".kind-output small.mix-line")?.textContent).toBe("nur Gaming");
    // The session heard last says the level, not the loudest of all six.
    expect(fader("Discord Lautstärke").getAttribute("aria-valuenow")).toBe("80");
  });

  it("with nothing to hear has the output and the microphone in the same places and one calm sentence between them", async () => {
    await show(scenarios.headsetQuiet);
    expect(places()).toEqual(["Ausgabe", "Gerade spielt keine App.", "Mikro"]);
    expect(row().style.getPropertyValue("--slots")).toBe("5");
    expect((row().children[1] as HTMLElement).style.gridColumn).toBe("2 / span 3");
    await then(scenarios.headsetGame);
    expect(row().style.getPropertyValue("--slots")).toBe("5");
  });

  it("keeps an empty, faint place where a program left, hidden from screen readers, and nobody moves", async () => {
    const [spot, edge, dis] = [music(), session("msedge", "out", now), session("Discord", "out", call)];
    await show({ devices: plain, sessions: [spot, edge, dis] });
    expect(places()).toEqual(["Ausgabe", "Discord", "Edge", "Spotify", "Mikro"]);
    await then({ devices: plain, sessions: [spot, dis] });
    expect(places()).toEqual(["Ausgabe", "Discord", "_", "Spotify", "Mikro"]);
    expect(row().querySelector(".mix-free")?.getAttribute("aria-hidden")).toBe("true");
    await then({ devices: plain, sessions: [spot, dis, session("Skyline-Win64", "out", { ...now, ...game })] });
    expect(places()).toEqual(["Ausgabe", "Discord", "Skyline Drift", "Spotify", "Mikro"]);
  });

  it("closes the gap when the page is shown again, in the same order", async () => {
    const [spot, edge, dis] = [music(), session("msedge", "out", now), session("Discord", "out", call)];
    await show({ devices: plain, sessions: [edge, spot] });
    await then({ devices: plain, sessions: [edge, spot, dis] });
    await then({ devices: plain, sessions: [spot, dis] });
    expect(places()).toEqual(["Ausgabe", "_", "Spotify", "Discord", "Mikro"]);
    await render(<div />);
    await render(<Card />);
    expect(places()).toEqual(["Ausgabe", "Spotify", "Discord", "_", "Mikro"]);
  });

  it("counts what has no room in the title line, for the eye and for a screen reader", async () => {
    // Three places: the output and two programs.
    await show(scenarios.headsetGame, { width: 206 });
    expect(places()).toEqual(["Ausgabe", "Skyline Drift", "Discord"]);
    const title = getByRole("button", "Audiomixer öffnen, 1 weitere");
    expect(title.querySelector(".mix-count")?.textContent).toBe("+1");
    await click(title);
    expect(onOpen).toHaveBeenCalledTimes(1);
    await then({ devices: virtual, sessions: [] });
    expect(getByRole("button", "Audiomixer öffnen").querySelector(".mix-count")).toBeNull();
  });

  it("without a title line has “+N” as a strip that opens the large mixer", async () => {
    await show(scenarios.headsetGame, { width: 276, config: { hideTitle: true } });
    expect(places().slice(0, 3)).toEqual(["Ausgabe", "Skyline Drift", "Mikro"]);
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
  });
});

describe("a touch on the mixer", () => {
  it("changes nothing on the card while the finger is down and for three seconds after; the levels go on", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    tracks(150);
    const spot = music(), edge = session("msedge", "out", now);
    await show({ devices: plain, sessions: [spot, edge] });
    await pointer(fader("Edge Lautstärke"), "pointerdown", 50);
    await then({ devices: plain, sessions: [{ ...spot, volume: .3 }, session("Discord", "out", call)] });
    expect(places()).toEqual(["Ausgabe", "Edge", "Spotify", "_", "Mikro"]);
    expect(fader("Spotify Lautstärke").getAttribute("aria-valuenow")).toBe("30");
    // Its program ended meanwhile: the fader stays and does nothing.
    const before = sent().length;
    await pointer(fader("Edge Lautstärke"), "pointermove", 20);
    await pointer(fader("Edge Lautstärke"), "pointerup", 20);
    expect(sent()).toHaveLength(before);
    await act(async () => { vi.advanceTimersByTime(2900); });
    expect(places()).toContain("Edge");
    await act(async () => { vi.advanceTimersByTime(200); });
    expect(places()).toEqual(["Ausgabe", "Discord", "Spotify", "_", "Mikro"]);
  });

  it("on a low fader a tap changes nothing, and the level goes with the finger: 12 px are 10 %", async () => {
    tracks(61);
    await show({ devices: plain, sessions: [music()] });
    const spotify = fader("Spotify Lautstärke");
    await pointer(spotify, "pointerdown", 95);
    await pointer(spotify, "pointermove", 92);
    await pointer(spotify, "pointerup", 92);
    expect(sent()).toEqual([]);
    expect(spotify.getAttribute("aria-valuenow")).toBe("50");
    await pointer(spotify, "pointerdown", 95);
    await pointer(spotify, "pointermove", 83);
    expect(spotify.getAttribute("aria-valuenow")).toBe("60");
    // The finger may leave the fader.
    await pointer(spotify, "pointermove", -25);
    await pointer(spotify, "pointerup", -25);
    expect(spotify.getAttribute("aria-valuenow")).toBe("100");
    expect(sent().at(-1)).toMatchObject({ sessions: [{ volume: 1 }] });
  });

  it("on a high fader the level jumps to the finger, as before", async () => {
    tracks(100);
    await show({ devices: plain, sessions: [music()] });
    await pointer(fader("Spotify Lautstärke"), "pointerdown", 20);
    expect(sent().at(-1)).toMatchObject({ sessions: [{ volume: .8 }] });
  });

  it("sends one command for every session of a program, in the proportions from before the touch", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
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
    // The new one took the free place at the end, then Discord's became free: nobody else moved.
    expect(places()).toEqual(["Ausgabe", "_", "Edge", "Spotify", "Mikro"]);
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
  const lines = () => [...row().children].map((el) => el.querySelector(".mix-line")?.textContent ?? "");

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

  it("opens the list of the card it belongs to, over the window", async () => {
    await large(scenarios.hiddenCall, { ...newWidget("mixer", 0, 0), id: "mix", config: { mixerHidden: ["Discord"] } });
    await click(getByRole("button", "Apps auswählen"));
    expect(getByRole("dialog", "Apps im Mixer").textContent).toContain("Bleibt weg");
    await key(document.activeElement!, "Escape");
    expect(queryByRole("dialog", "Apps im Mixer")).toBeNull();
    expect(queryByRole("dialog", "Dein Audiomixer")).not.toBeNull();
  });

  it("has the output's name in up to two lines, whole or not at all", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1000);
    const named = (name: string) => ({ devices: [output("out", `Lautsprecher (${name})`, { active: true, communications: true }), output("o2", "Demo Monitor (Demo Grafik)"), microphone()], sessions: [music()] });
    await large(named("Demo PRO X Gaming Headset"));
    expect(lines()).toEqual(["Demo PRO X Gaming Headset", "", ""]);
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
