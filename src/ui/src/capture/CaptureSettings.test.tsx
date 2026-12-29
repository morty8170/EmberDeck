// Choosing screens for the card, another screen for a key that lost its own, and what holds for every capture on this PC. The host is a
// spy; monitors are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { setLanguage } from "../i18n";
import { fineUnit } from "../gridUnit";
import { defaultHotkeys } from "../hotkeys";
import { HotkeySettings } from "../MoreSettings";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle, type } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { WidgetIdContext } from "../widgetContext";
import { CaptureCard } from "./CaptureCard";
import { CaptureCardSettings } from "./CaptureCardSettings";
import { CaptureSettings } from "./CaptureSettings";
import type { CaptureSettings as Settings, CaptureState } from "./captureTypes";

const hex = (n: number) => `${n}`.padStart(16, "0");
const state: CaptureState = { shots: "ok", clips: "unchecked", missing: [], game: false, busy: null, result: null, waiting: null, last: null, since: 0, count: 0,
  screens: [{ monitor: "a", place: "left", number: 1, key: null, main: true, primary: true }, { monitor: "b", place: "middle", number: 2, key: null, main: false }, { monitor: "c", place: "right", number: 3, key: hex(3), main: false, deck: true }],
  replay: { mode: "off", asked: false, state: "off", holds: 0, memory: 0 } };
const monitor = (id: string, x: number, width: number, height: number, primary = false) => ({ id, deviceName: id, primary, x, y: 0, width, height, scale: 1 });
const snapshot = { ...emptySnapshot, capture: state, monitors: [monitor("a", 0, 2560, 1440, true), monitor("b", 2560, 1920, 1080), monitor("c", 4480, 1540, 720)] };
const settings = (more: Partial<Settings> = {}): Settings => ({ mode: "off", clipScreen: "auto", quality: "normal", used: "normal", sound: true, copy: true, seconds: 30, megabytes: { small: 16, normal: 65, full: 110 }, memory: 200,
  shotFolder: { label: "Bilder › EmberDeck", own: false, cloud: false, ok: true }, clipFolder: { label: "Videos › EmberDeck", own: false, cloud: false, ok: true }, hotkeys: { shot: null, clip: null }, hotkeyStatus: {}, clipLength: null, ...more });
const asked = (method: string) => fakeDeck.actions.run.mock.calls.filter(([name]) => name === method).map(([, args]) => args);
const said = () => fakeDeck.actions.toast.mock.calls.map(([text]) => text);
const press = (init: KeyboardEventInit) => act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })); });

beforeEach(() => { setLanguage("de"); fakeDeck.reset({ snapshot }); });
afterEach(() => { cleanup(); setLanguage("de"); vi.restoreAllMocks(); });

describe("the screens of a card", () => {
  const show = async (keys: string[] | undefined) => { const change = vi.fn(); await render(<CaptureCardSettings keys={keys} onChange={change} />); return change; };
  const screens = () => allByRole("button").filter((b) => b.matches(".screen-tile:not(.screen-area)")).map((b) => [nameOf(b), b.getAttribute("aria-pressed")]);

  it("stand there with number and size, and what else is true of them, the main one chosen to begin with", async () => {
    await show(undefined);
    expect(screens()).toEqual([["Monitor 1, 2560 × 1440, Hauptmonitor", "true"], ["Monitor 2, 1920 × 1080", "false"], ["Monitor 3, 1540 × 720, EmberDeck", "false"]]);
  });

  it("show the one that is taken as chosen, also while EmberDeck fills the main one", async () => {
    const [big, , panel] = state.screens;
    fakeDeck.actions.patchSnapshot({ capture: { ...state, screens: [{ ...big, place: "left", main: false, deck: true }, { ...panel, number: 2, main: true, deck: undefined }] } });
    await show(["screen:main"]);
    expect(screens()).toEqual([["Monitor 1, 2560 × 1440, Hauptmonitor · EmberDeck", "false"], ["Monitor 2, 1540 × 720", "true"]]);
  });

  it("need no number and no addition while there is only one", async () => {
    fakeDeck.actions.patchSnapshot({ capture: { ...state, screens: [{ ...state.screens[0], place: "only" }] } });
    await show(["screen:main"]);
    expect(screens()).toEqual([["Monitor, 2560 × 1440", "true"]]);
  });

  it("become keys with a tap; one this PC has no key for yet gets one", async () => {
    fakeDeck.actions.run.mockImplementation(async (method) => (method === "capture.screen" ? { key: hex(7) } : undefined));
    const change = await show(["screen:main", "clip:30"]);
    await click(getByRole("button", /^Monitor 2/));
    expect(asked("capture.screen")).toEqual([{ monitorId: "b" }]);
    expect(change).toHaveBeenLastCalledWith(["screen:main", "clip:30", `screen:${hex(7)}`]);
    await click(getByRole("button", /^Monitor 3/));
    expect(asked("capture.screen")).toHaveLength(1);
    expect(change).toHaveBeenLastCalledWith(["screen:main", "clip:30", `screen:${hex(3)}`]);
  });

  it("change nothing when the PC could not give one a key", async () => {
    const change = await show(undefined);
    await click(getByRole("button", /^Monitor 2/));
    expect(change).not.toHaveBeenCalled();
  });

  it("say why the last one stays and a seventh does not come", async () => {
    const change = await show(["screen:main"]);
    await click(getByRole("button", /^Monitor 1/));
    expect(said()).toEqual(["Die Karte braucht mindestens eine Taste."]);
    cleanup();
    await show(["screen:main", ...[11, 12, 13, 14, 15].map((n) => `screen:${hex(n)}`)]);
    await click(getByRole("button", /^Monitor 3/));
    expect(said().at(-1)).toBe("Höchstens sechs Tasten. Nimm erst eine weg.");
    expect(change).not.toHaveBeenCalled();
  });

  it("name one that is not connected, so it can be taken off", async () => {
    const change = await show(["screen:main", `screen:${hex(9)}`]);
    await click(getByRole("button", /nicht angeschlossen/));
    expect(change).toHaveBeenLastCalledWith(["screen:main"]);
  });
});

it("another screen takes the place of one that is gone, straight from the card", async () => {
  const profile = defaultProfile(), widget = { ...newWidget("capture", 0, 0, fineUnit), id: "c", config: { captureKeys: [`screen:${hex(9)}`, "clip:30"] } };
  profile.layouts.standard[0].widgets = [widget];
  profile.layouts.standard[0].fine = true;
  fakeDeck.reset({ profile, snapshot });
  await render(<WidgetIdContext.Provider value="c"><CaptureCard widget={widget} /></WidgetIdContext.Provider>);
  await click(getByRole("button", /Bildschirm neu wählen/));
  const layer = getByRole("region", "Welcher Bildschirm?");
  expect(layer.textContent).toContain("Diese Karte kommt von einem anderen PC.");
  await click(getByRole("button", /^Monitor 3/, layer));
  expect(fakeDeck.profile.layouts.standard[0].widgets[0].config.captureKeys).toEqual([`screen:${hex(3)}`, "clip:30"]);
  expect(asked("capture.shot")).toEqual([]);
  expect(queryByRole("region")).toBeNull();
});

it("an area or a window is a key like every other one, chosen below the screens", async () => {
  const change = vi.fn();
  await render(<CaptureCardSettings keys={["screen:main"]} onChange={change} />);
  const area = getByRole("button", /^Bereich oder Fenster/);
  expect(area.getAttribute("aria-pressed")).toBe("false");
  await click(area);
  expect(change).toHaveBeenCalledWith(["screen:main", "area"]);
});

describe("the length of clips on a card", () => {
  it("is chosen beside the screens, several of them, each a key of its own", async () => {
    const change = vi.fn();
    await render(<CaptureCardSettings keys={undefined} onChange={change} />);
    const lengths = getByRole("group", "Clip der letzten Sekunden");
    expect(allByRole("button", lengths).map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([["15 s", "false"], ["30 s", "true"], ["1 Min", "false"], ["2 Min", "false"], ["5 Min", "false"], ["Eigene …", null]]);
    await click(getByRole("button", "5 Min", lengths));
    await click(getByRole("button", "30 s", lengths));
    expect(change.mock.calls).toEqual([[["screen:main", "clip:30", "clip:300"]], [["screen:main"]]]);
  });

  const lengths = () => getByRole("group", "Clip der letzten Sekunden"), chips = () => allByRole("button", lengths()).map((b) => [b.textContent, b.getAttribute("aria-pressed")]);
  /** Opens the picker and takes minutes and seconds in it. */
  const own = async (minutes: string, seconds: string) => {
    await click(getByRole("button", "Eigene …"));
    await settle();
    await type(getByRole("textbox", "Minuten") as HTMLInputElement, minutes);
    await type(getByRole("textbox", "Sekunden") as HTMLInputElement, seconds);
  };

  it("can be one's own, from 5 seconds to 5 minutes, and stands among the others from then on", async () => {
    const change = vi.fn(), show = (keys: string[] | undefined) => render(<CaptureCardSettings keys={keys} onChange={change} />);
    await show(undefined);
    await own("1", "30");
    const dialog = getByRole("dialog", "Eigene Länge");
    expect([allByRole("textbox", dialog).map(nameOf), dialog.textContent!.includes("Von 5 Sekunden bis 5 Minuten."), dialog.textContent!.includes("Zuletzt benutzt")]).toEqual([["Minuten", "Sekunden"], true, false]);
    await click(getByRole("button", "Übernehmen"));
    expect([change.mock.calls, queryByRole("dialog")]).toEqual([[[["screen:main", "clip:30", "clip:90"]]], null]);
    await show(["screen:main", "clip:30", "clip:90"]);
    expect(chips()).toEqual([["15 s", "false"], ["30 s", "true"], ["1 Min", "false"], ["2 Min", "false"], ["5 Min", "false"], ["1:30 Min", "true"], ["Eigene …", null]]);
    // Another tap takes it off again; it does not stand there any more then.
    await click(getByRole("button", "1:30 Min"));
    expect(change).toHaveBeenLastCalledWith(["screen:main", "clip:30"]);
    // One of the fixed ones, typed: that one is chosen.
    await own("2", "0");
    await click(getByRole("button", "Übernehmen"));
    expect(change).toHaveBeenLastCalledWith(["screen:main", "clip:30", "clip:90", "clip:120"]);
  });

  it("is not taken outside of that, and says so", async () => {
    const change = vi.fn();
    await render(<CaptureCardSettings keys={undefined} onChange={change} />);
    await own("0", "4");
    const take = () => getByRole("button", "Übernehmen") as HTMLButtonElement, note = () => document.querySelector(".own-note")!.textContent;
    expect([take().disabled, note()]).toEqual([true, "Mindestens 5 Sekunden."]);
    await type(getByRole("textbox", "Sekunden") as HTMLInputElement, "5");
    expect([take().disabled, note()]).toEqual([false, "Dauer: 5 s"]);
    await type(getByRole("textbox", "Minuten") as HTMLInputElement, "5");
    expect([take().disabled, note()]).toEqual([true, "Höchstens 5 Minuten."]);
    await click(getByRole("button", "Abbrechen"));
    expect([change.mock.calls, queryByRole("dialog")]).toEqual([[], null]);
  });

  it("says before the picker opens that the card is full", async () => {
    await render(<CaptureCardSettings keys={["screen:main", "area", "clip:15", "clip:30", "clip:60", "clip:120"]} onChange={vi.fn()} />);
    await click(getByRole("button", "Eigene …"));
    await settle();
    expect([said(), queryByRole("dialog")]).toEqual([["Höchstens sechs Tasten. Nimm erst eine weg."], null]);
  });

  it("says why clips do not work on this PC, and can be chosen all the same", async () => {
    fakeDeck.actions.patchSnapshot({ capture: { ...state, clips: "noEncoder" } });
    await render(<CaptureCardSettings keys={undefined} onChange={vi.fn()} />);
    expect(document.body.textContent).toContain("Keine passende Grafikkarte. Clips würden diesen PC bremsen. Screenshots gehen.");
  });
});

describe("the part about the last seconds", () => {
  const on: CaptureState = { ...state, clips: "ok", replay: { mode: "games", asked: true, state: "waiting", holds: 60, memory: 250 } };
  const show = async (capture: CaptureState, now = settings()) => {
    fakeDeck.actions.patchSnapshot({ capture });
    fakeDeck.actions.run.mockImplementation(async (method, args) => method === "capture.settings" ? now : method === "capture.configure" ? (now = { ...now, ...(args as object) }) : method === "capture.screen" ? { key: hex(2) } : true);
    await render(<CaptureSettings />);
  };
  const radios = (name: string) => allByRole("radio", getByRole("radiogroup", name)).map((b) => [b.textContent, b.getAttribute("aria-checked")]);

  it("switches it, says how it stands and what it takes; every row stays usable while it is off", async () => {
    await show(state);
    expect(radios("Letzte Sekunden bereithalten")).toEqual([["Aus", "true"], ["Nur in Spielen", "false"], ["Immer", "false"]]);
    expect(radios("Qualität der Clips")).toEqual([["Klein", "false"], ["Normal", "true"], ["Volle Größe", "false"]]);
    await click(allByRole("radio").find((b) => b.textContent === "Immer")!);
    expect(asked("capture.replay")).toEqual([{ mode: "always" }]);
    await act(async () => { fakeDeck.actions.patchSnapshot({ capture: on }); });
    expect(document.body.textContent).toContain("Gerade läuft kein Spiel. Sobald eins startet, geht es von selbst los. Bis du tippst, bleibt alles im Arbeitsspeicher, etwa 250 MB. EmberDeck lädt nichts hoch.");
    await act(async () => { fakeDeck.actions.patchSnapshot({ capture: { ...on, replay: { ...on.replay, holds: 0, state: "off" } } }); });
    expect(document.body.textContent).toContain("Noch braucht sie niemand:");
  });

  it("always says what is on a clip, also with one screen, and that it is running", async () => {
    const one = { ...on, screens: [{ ...on.screens[0], place: "only" as const }] };
    await show(one);
    expect(document.querySelector("[aria-label='Bildschirm für Clips']")).toBeNull();
    expect(document.body.textContent).toContain("Im Clip ist der ganze Bildschirm, auch private Fenster und Nachrichten. „Nur in Spielen“ gilt, solange das Spiel läuft, auch wenn es minimiert ist.");
    expect(document.body.textContent).toContain("Dein Mikrofon wird nicht aufgenommen.");
    for (const now of ["running", "held"] as const) {
      await act(async () => { fakeDeck.actions.patchSnapshot({ capture: { ...one, replay: { ...one.replay, state: now } } }); });
      expect([now, allByRole("status").map((s) => s.textContent)]).toEqual([now, ["Läuft gerade. "]]);
    }
  });

  it("says beside the shortcut for clips why it would save nothing now", async () => {
    const keys = settings({ hotkeys: { shot: "Ctrl+Alt+F9", clip: "Ctrl+Alt+F10" }, hotkeyStatus: { shot: "ok", clip: "ok" } });
    await show({ ...on, replay: { ...on.replay, mode: "off", state: "off" } }, keys);
    const rows = () => [...document.querySelectorAll(".hotkey-row")].map((row) => [row.querySelector(".hotkey-states")?.textContent, row.querySelectorAll(".hotkey-states svg").length]);
    expect(rows()).toEqual([["aktiv", 1], ["Clips sind aus", 0]]);
    await act(async () => { fakeDeck.actions.patchSnapshot({ capture: on }); });
    expect(rows()[1]).toEqual(["Clips warten auf ein Spiel", 0]);
    await act(async () => { fakeDeck.actions.patchSnapshot({ capture: { ...on, replay: { ...on.replay, state: "running" } } }); });
    expect(rows()[1]).toEqual(["aktiv", 1]);
    // Windows' own no is the more important one.
    cleanup();
    await show({ ...on, replay: { ...on.replay, mode: "off", state: "off" } }, settings({ hotkeys: { shot: null, clip: "Ctrl+Alt+F10" }, hotkeyStatus: { clip: "belegt" } }));
    expect(rows()[1]).toEqual(["von anderem Programm belegt", 0]);
  });

  it("takes quality, screen and sound one by one, and says when memory lowers the quality", async () => {
    await show(on, settings({ quality: "full", used: "normal", seconds: 300 }));
    expect(document.body.textContent).toContain("30 s sind etwa 110 MB, mit „Klein“ etwa 16 MB. Für 5 Min nimmt EmberDeck „Normal“, sonst reicht der Speicher nicht.");
    await click(allByRole("radio").find((b) => b.textContent === "Klein")!);
    expect(radios("Bildschirm für Clips")).toEqual([["Automatisch", "true"], ["Monitor 1", "false"], ["Monitor 2", "false"]]); // never the one EmberDeck fills
    expect(document.body.textContent).toContain("Automatisch: der Bildschirm mit dem Spiel, sonst Monitor 1.");
    await click(allByRole("radio").find((b) => b.textContent === "Monitor 2")!);
    await click(getByRole("switch", "Ton vom PC"));
    expect(asked("capture.screen")).toEqual([{ monitorId: "b" }]);
    expect(asked("capture.configure")).toEqual([{ quality: "small" }, { clipScreen: hex(2) }, { sound: false }]);
  });

  it("is one sentence where clips do not work", async () => {
    await show({ ...on, clips: "windows11" });
    expect(document.body.textContent).toContain("Clips brauchen Windows 11. Screenshots gehen auch hier.");
    expect(document.querySelector("[role=radiogroup]")).toBeNull();
  });
});

describe("the section Aufnahme", () => {
  let now = settings();
  const host = (answers: Record<string, (args: never) => unknown> = {}) => fakeDeck.actions.run.mockImplementation(async (method, args) => method in answers ? answers[method](args as never) : method === "capture.settings" ? now : undefined);
  beforeEach(() => { now = settings(); });

  it("shows where screenshots go, never as a path, and opens or changes the folder", async () => {
    host({ "capture.folder": ({ reset }: { reset?: boolean }) => (now = settings({ shotFolder: reset ? settings().shotFolder : { label: "D: › Clips", own: true, cloud: true, ok: true } })) });
    await render(<CaptureSettings />);
    expect(document.body.textContent).toContain("Bilder › EmberDeck");
    expect(queryByRole("button", "Zurücksetzen")).toBeNull();
    const shots = getByRole("group", "Screenshots");
    await click(getByRole("button", "Öffnen", shots));
    await click(getByRole("button", "Ändern", shots));
    expect(shots.textContent).toContain("D: › Clips");
    expect(document.body.textContent).toContain("Ein Ordner wird mit OneDrive abgeglichen.");
    await click(getByRole("button", "Zurücksetzen", shots));
    expect(document.body.textContent).toContain("Bilder › EmberDeck");
    expect([asked("capture.openFolder"), asked("capture.folder")]).toEqual([[{ kind: "shot" }], [{ kind: "shot" }, { kind: "shot", reset: true }]]);
    // Clips have a place of their own.
    const clips = getByRole("group", "Clips");
    expect(clips.textContent).toContain("Videos › EmberDeck");
    await click(getByRole("button", "Ändern", clips));
    expect(asked("capture.folder").at(-1)).toEqual({ kind: "clip" });
  });

  it("keeps the folder when somebody cancels, and reads again what the PC refused", async () => {
    host({ "capture.folder": () => null });
    await render(<CaptureSettings />);
    await click(getByRole("button", "Ändern"));
    expect(asked("capture.settings")).toHaveLength(2 /* StrictMode reads twice */);
    host({ "capture.folder": () => undefined });
    await click(getByRole("button", "Ändern"));
    expect(asked("capture.settings")).toHaveLength(3);
    expect(document.body.textContent).toContain("Bilder › EmberDeck");
  });

  it("switches copying, and says when the folder is gone", async () => {
    now = settings({ shotFolder: { label: "E: › Shots", own: true, cloud: false, ok: false } });
    host({ "capture.configure": ({ copy }: { copy: boolean }) => (now = { ...now, copy }) });
    await render(<CaptureSettings />);
    expect(document.body.textContent).toContain("Dieser Ordner ist gerade nicht erreichbar.");
    const copy = getByRole("switch", "Gleich kopieren") as HTMLInputElement;
    expect(copy.checked).toBe(true);
    await click(copy);
    expect(asked("capture.configure")).toEqual([{ copy: false }]);
    expect(copy.checked).toBe(false);
  });

  it("offers a key, records another one and takes it off again", async () => {
    const answer = ({ hotkeys: { shot } }: { hotkeys: { shot: string | null } }) => (now = settings({ hotkeys: { shot, clip: null }, hotkeyStatus: shot ? { shot: shot === "Ctrl+Shift+F8" ? "belegt" : "ok" } : {} }));
    host({ "capture.configure": answer });
    await render(<CaptureSettings />);
    // On a line of its own (settings-window.css): beside the keys it was cut off.
    expect(getByRole("button", "Vorschlag: Strg + Alt + F9").className).toBe("text-button hotkey-suggestion");
    await click(getByRole("button", "Vorschlag: Strg + Alt + F9"));
    expect(getByRole("button", "Screenshot: Strg + Alt + F9, ändern")).toBeTruthy();
    expect(document.body.textContent).toContain("aktiv");
    await click(getByRole("button", /ändern$/));
    await press({ key: "F8", code: "F8", ctrlKey: true, shiftKey: true });
    expect(document.body.textContent).toContain("von anderem Programm belegt");
    await click(getByRole("button", /ändern$/));
    await press({ key: "Escape", code: "Escape" });
    await click(getByRole("button", "Screenshot entfernen"));
    expect(asked("capture.configure")).toEqual([{ hotkeys: { shot: "Ctrl+Alt+F9" } }, { hotkeys: { shot: "Ctrl+Shift+F8" } }, { hotkeys: { shot: null } }]);
    expect(getByRole("button", "Vorschlag: Strg + Alt + F9")).toBeTruthy();
    // The one for clips has its own, and the two never share a key.
    await click(getByRole("button", "Vorschlag: Strg + Alt + F10"));
    expect(asked("capture.configure").at(-1)).toEqual({ hotkeys: { clip: "Ctrl+Alt+F10" } });
  });

  it("lets the shortcut for clips save a length of its own, only once there is one", async () => {
    host({ "capture.configure": ({ clipLength }: { clipLength: number | null }) => (now = { ...now, clipLength }) });
    await render(<CaptureSettings />);
    expect(queryByRole("group", "So viel speichert das Kürzel")).toBeNull();
    cleanup();
    now = settings({ hotkeys: { shot: null, clip: "Ctrl+Alt+F10" }, hotkeyStatus: { clip: "ok" } });
    await render(<CaptureSettings />);
    const chips = () => allByRole("button", getByRole("group", "So viel speichert das Kürzel")).map((b) => [b.textContent, b.getAttribute("aria-pressed")]);
    expect(chips()).toEqual([["Alles", "true"], ["15 s", "false"], ["30 s", "false"], ["1 Min", "false"], ["2 Min", "false"], ["5 Min", "false"], ["Eigene …", null]]);
    await click(getByRole("button", "1 Min"));
    expect(chips()[3]).toEqual(["1 Min", "true"]);
    await click(getByRole("button", "Eigene …"));
    await settle();
    await type(getByRole("textbox", "Minuten") as HTMLInputElement, "0");
    await type(getByRole("textbox", "Sekunden") as HTMLInputElement, "45");
    await click(getByRole("button", "Übernehmen"));
    expect(chips()).toEqual([["Alles", "false"], ["15 s", "false"], ["30 s", "false"], ["1 Min", "false"], ["2 Min", "false"], ["5 Min", "false"], ["45 s", "true"], ["Eigene …", null]]);
    await click(getByRole("button", "Alles"));
    expect(asked("capture.configure")).toEqual([{ clipLength: 60 }, { clipLength: 45 }, { clipLength: null }]);
  });

  it("does not give both captures the same key", async () => {
    now = settings({ hotkeys: { shot: null, clip: "Ctrl+Alt+F9" }, hotkeyStatus: { clip: "ok" } });
    host();
    await render(<CaptureSettings />);
    await click(getByRole("button", "Vorschlag: Strg + Alt + F9"));
    expect([said(), asked("capture.configure")]).toEqual([["Strg + Alt + F9 nutzt EmberDeck schon für „Letzte Sekunden speichern“."], []]);
  });

  it("does not take a key EmberDeck uses for something else", async () => {
    const profile = defaultProfile();
    profile.settings.hotkeys = { enabled: true, bindings: { ...defaultHotkeys.bindings, dnd: "Ctrl+Alt+F9" } };
    fakeDeck.reset({ profile, snapshot });
    host();
    await render(<CaptureSettings />);
    await click(getByRole("button", "Vorschlag: Strg + Alt + F9"));
    expect(said()).toEqual(["Strg + Alt + F9 nutzt EmberDeck schon für „Nicht stören“."]);
    expect(asked("capture.configure")).toEqual([]);
  });

  it("shows the last captures in an ordinary window", async () => {
    host({ "capture.list": () => ({ items: [{ id: "1".repeat(32), kind: "shot", at: Date.now(), width: 8, height: 8, bytes: 3_000_000, bin: true }] }) });
    await render(<CaptureSettings />);
    await click(getByRole("button", "Letzte Aufnahmen ansehen"));
    const dialog = getByRole("dialog", "Letzte Aufnahmen");
    expect(dialog.querySelector("img")!.getAttribute("src")).toContain("1".repeat(32));
    expect(allByRole("button", dialog).map(nameOf)).toEqual(["Schließen", "Neuere Aufnahme", "Ältere Aufnahme", "Kopieren", "Öffnen", "Im Ordner zeigen", "Löschen"]);
    // Windows was locked: no picture stays open.
    await act(async () => { fakeDeck.actions.patchSnapshot({ capture: { ...state, since: 5 } }); });
    expect(queryByRole("dialog")).toBeNull();
  });

  it("say that a picture is not saved yet, and offer the same two ways as the card", async () => {
    host({ "capture.retry": () => false, "capture.folder": () => settings() });
    fakeDeck.actions.patchSnapshot({ capture: { ...state, waiting: { kind: "shot", key: "shot", until: Date.now() + 5 * 60_000 - 1000, error: "full" } } });
    await render(<CaptureSettings />);
    const note = document.querySelector(".cap-unsaved")!;
    expect(note.textContent).toContain("Noch nicht gespeichertDas Laufwerk ist voll. Dein Bild bleibt noch 5 Minuten da.");
    await click(getByRole("button", "Nochmal"));
    expect(note.textContent).toContain("Es hat wieder nicht geklappt.");
    await click(getByRole("button", "Anderer Ordner"));
    expect([asked("capture.retry").length, asked("capture.folder")]).toEqual([1, [{ kind: "shot" }]]);
    await act(async () => { fakeDeck.actions.patchSnapshot({ capture: state }); });
    expect(document.querySelector(".cap-unsaved")).toBeNull();
  });

  it("lets throw such a picture away here as well", async () => {
    host();
    fakeDeck.actions.patchSnapshot({ capture: { ...state, waiting: { kind: "shot", key: "shot", until: Date.now() + 60_000, error: "full" } } });
    await render(<CaptureSettings />);
    await click(getByRole("button", "Verwerfen"));
    await click(getByRole("button", "Wirklich?"));
    expect(asked("capture.discard")).toEqual([undefined]);
    expect([...document.querySelectorAll(".cap-settings h3")].map((h) => h.textContent)).toEqual(["Screenshots", "Clips", "Speicherort", "Tastenkürzel"]);
  });
});

it("the list of all shortcuts has the same field, and the profile never gets this key", async () => {
  fakeDeck.actions.run.mockImplementation(async (method) => (method === "capture.settings" ? settings({ hotkeys: { shot: "Ctrl+Alt+F9", clip: null }, hotkeyStatus: { shot: "ok" } }) : undefined));
  await render(<HotkeySettings />);
  expect(allByRole("button").map(nameOf).filter((name) => name.startsWith("Screenshot"))).toEqual(["Screenshot: Strg + Alt + F9, ändern", "Screenshot entfernen"]);
  await click(getByRole("button", "Screenshot entfernen"));
  expect(asked("capture.configure")).toEqual([{ hotkeys: { shot: null } }]);
  expect(JSON.stringify(fakeDeck.profile.settings.hotkeys ?? {})).not.toContain("captureShot");
});
