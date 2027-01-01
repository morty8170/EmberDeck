// The capture card on a phone or tablet and in the PC's picture of one (DeviceCapture.tsx): it asks for its own keys only, sends one
// tap at a time, never without the right, and says what became of it.
import { act } from "react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { setLanguage } from "../i18n";
import { defaultProfile } from "../profile";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteGate } from "../remote/RemoteWidgets";
import { RemoteLinkContext } from "../remote/useLink";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import { confirmArmMs } from "../twoStep";
import type { Widget } from "../types";
import { clearRefused, RefusalTextContext, WidgetFrame, WidgetGateContext } from "../widgetContext";
import { WidgetContent } from "../widgets";
import type { DeviceCaptures } from "./captureTypes";

const LEFT = "screen:0123456789abcdef";
const widget = (captureKeys?: string[]): Widget => ({ id: "w-cap", kind: "capture", x: 0, y: 0, w: 6, h: 3, config: captureKeys ? { captureKeys } : {} });
const read = (more: Partial<DeviceCaptures> = {}): DeviceCaptures => ({ now: Date.now(), screens: { [LEFT]: { place: "left", number: 2 }, "screen:main": { place: "right", number: 1 } }, shots: "ok", clips: "ok", locked: false,
  replay: { state: "running", holds: 30, since: Date.now() - 60_000 }, ...more });
let answers: Record<string, (args: Record<string, unknown>) => unknown>;
const sent = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const refusal = (method: string) => `Für dieses Gerät nicht freigegeben – ${method}`;

async function show(card: Widget, role: HostRole = "remote", rights: Partial<LinkState> = {}) {
  asRole(role);
  const profile = defaultProfile();
  profile.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
  fakeDeck.reset({ profile });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => answers[method]?.((args ?? {}) as Record<string, unknown>));
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(420);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(220);
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["system"], secure: false, tier: "control",
    name: "Demo", haScripts: false, pcActions: false, pcControl: true, discordControl: false, lastConnected: null, everOpen: true, identify: null, ...rights } as LinkState;
  const link: RemoteLink = { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
  await render(<RemoteLinkContext.Provider value={link}><RefusalTextContext.Provider value={refusal}><WidgetGateContext.Provider value={RemoteGate}>
    <div className="app" data-role="device"><div className="grid-stack-item-content"><div className="widget-body"><WidgetFrame widget={card}><WidgetContent widget={card} /></WidgetFrame></div></div></div>
  </WidgetGateContext.Provider></RefusalTextContext.Provider></RemoteLinkContext.Provider>);
  await settle();
}
const names = () => allByRole("button").map(nameOf);
const key = (text: string) => allByRole("button").find((b) => nameOf(b).includes(text))!;
const text = () => document.querySelector(".widget-body")?.textContent ?? "";
const status = () => document.querySelector("[role=status]")?.textContent;
/** A question can be answered only a moment after it came. */
const armed = () => act(async () => { await new Promise((done) => window.setTimeout(done, confirmArmMs + 30)); });

beforeEach(() => { localStorage.clear(); clearRefused(); setLanguage("de"); answers = { "capture.read": () => read() }; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); asRole("panel"); });

describe("the capture card on a device", () => {
  it("has a tile for every key of the card, the area not among them, and names only its widget to the PC", async () => {
    await show(widget(["clip:30", "area", "screen:main", LEFT]));
    expect(names()).toEqual(["Screenshot von Monitor 2", "Screenshot von Monitor 1", "Letzte 30 s, Letzte 30 Sekunden speichern, Hebt 30 s auf"]);
    expect(sent("capture.read")[0]).toEqual({ widget: "w-cap" });
    expect(fakeDeck.actions.run.mock.calls.every((call) => ((call as unknown[])[2] as { quiet?: boolean } | undefined)?.quiet)).toBe(true);
    // One screen: where the picture goes instead of what everybody knows.
    cleanup();
    await show(widget(["screen:main"]));
    expect(text()).toContain("ScreenshotMonitor 1 am PC");
    cleanup();
    answers["capture.read"] = () => read({ screens: { "screen:main": { place: "only", number: 1 } } });
    await show(widget(["screen:main"]));
    expect(text()).toContain("ScreenshotAm PC");
  });

  /** The settings beside the device write these very fields (devices/studio/cardParity.test.tsx). */
  it("follows what was chosen for it on the PC: another screen, other lengths", async () => {
    await show(widget([LEFT, "clip:15", "clip:120"]));
    expect(names().map((name) => name.split(",")[0])).toEqual(["Screenshot von Monitor 2", "Letzte 15 s", "Letzte 2 Min"]);
    answers["capture.clip"] = answers["capture.shot"] = () => ({ ok: true });
    for (const name of ["Screenshot", "2 Minuten"]) await click(key(name));
    expect([sent("capture.shot"), sent("capture.clip")]).toEqual([[{ widget: "w-cap", key: LEFT }], [{ widget: "w-cap", seconds: 120 }]]);
  });

  it("sends exactly the tapped key, one at a time, and says that it was saved at the PC", async () => {
    let done!: (value: unknown) => void;
    answers["capture.shot"] = () => new Promise((resolve) => { done = resolve; });
    const buzz = vi.fn();
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { vibrate: buzz }));
    await show(widget(["screen:main", LEFT, "clip:30"]));
    await click(key("Monitor 1"));
    await click(key("Monitor 1"));
    await click(key("30 Sekunden"));
    expect([sent("capture.shot"), sent("capture.clip"), buzz.mock.calls]).toEqual([[{ widget: "w-cap", key: "screen:main" }], [], []]);
    await act(async () => { done({ ok: true }); });
    expect(nameOf(key("Monitor 1"))).toContain("Am PC gespeichert");
    expect([status(), buzz.mock.calls]).toEqual(["Am PC gespeichert", [[20]]]);
    answers["capture.clip"] = () => ({ ok: true, seconds: 30 });
    await click(key("30 Sekunden"));
    expect(sent("capture.clip")).toEqual([{ widget: "w-cap", seconds: 30 }]);
    vi.unstubAllGlobals();
  });

  it("has a key for a length of the person's own like for every other one", async () => {
    answers["capture.read"] = () => read({ replay: { state: "running", holds: 90, since: Date.now() - 60_000 } });
    answers["capture.clip"] = () => ({ ok: true, seconds: 45 });
    await show(widget(["screen:main", "clip:90", "clip:45"]));
    expect(names().slice(1)).toEqual(["Letzte 45 s, Letzte 45 Sekunden speichern, Hebt 45 s auf", "Letzte 1:30 Min, Letzte 90 Sekunden speichern, Erst 60 s"]);
    await click(key("45 Sekunden"));
    expect(sent("capture.clip")).toEqual([{ widget: "w-cap", seconds: 45 }]);
    expect(nameOf(key("45 Sekunden"))).toContain("Am PC gespeichert");
  });

  /** A screen reader hears what stands on the key, not a failure that is none. */
  it.each([["often", "Später wieder"], ["tooFast", "Einen Moment …"], ["notReady", "Einen Moment …"], ["slow", "Einen Moment …"], ["unsaved", "Hat nicht geklappt"], ["failed", "Hat nicht geklappt"]])("says for a screen reader what the key says: %s", async (error, words) => {
    await show(widget(["clip:30"]));
    answers["capture.clip"] = () => ({ ok: false, error });
    await click(key("30 Sekunden"));
    expect([status(), nameOf(key("30 Sekunden")).includes(words)]).toEqual([words, true]);
  });

  it("says why nothing was saved", async () => {
    await show(widget(["clip:30"]));
    answers["capture.clip"] = () => ({ ok: false, error: "unsaved" });
    await click(key("30 Sekunden"));
    expect(nameOf(key("30 Sekunden"))).toContain("Hat nicht geklappt");
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Nicht gespeichert. Am PC wartet noch eine Aufnahme.");
    // Refused, or no connection: the PC's own words came as a message already, the key stands as before.
    answers["capture.clip"] = () => undefined;
    await click(key("30 Sekunden"));
    expect(nameOf(key("30 Sekunden"))).toContain("Hebt 30 s auf");
  });

  it("sends nothing while a key rests, and says why", async () => {
    answers["capture.read"] = () => read({ replay: { state: "waiting", holds: 30 } });
    await show(widget(["screen:main", "clip:30"]));
    await click(key("30 Sekunden"));
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Am PC läuft gerade kein Spiel.");
    expect(key("30 Sekunden").getAttribute("aria-disabled")).toBe("true");
    expect(new Set(fakeDeck.actions.run.mock.calls.map(([method]) => method))).toEqual(new Set(["capture.read"]));
  });

  describe("the switch for clips", () => {
    const off = (more: Partial<DeviceCaptures["replay"]> = {}) => () => read({ replay: { state: "off", holds: 30, asked: true, ...more } });
    const sheet = () => getByRole("dialog"), toasts = () => fakeDeck.actions.toast.mock.calls.map(([text]) => text);
    /** The part of the switch loads with the first tap. */
    const tap = async (name = "30 Sekunden") => { await click(key(name)); await settle(); };
    const hold = async (el: HTMLElement) => { await act(async () => { el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); }); await settle(); };

    it("was allowed at the PC before: one clear question, then the PC goes back to how it was", async () => {
      answers["capture.read"] = off();
      await show(widget(["screen:main", "clip:30"]));
      await tap();
      expect(sheet().textContent).toContain("Clips einschalten?");
      expect(sheet().textContent).toContain("Der PC hält dann die letzten 30 s bereit, immer oder nur in Spielen, wie du es am PC gewählt hast.");
      expect(sent("capture.replay")).toEqual([]);
      answers["capture.replay"] = () => { answers["capture.read"] = () => read(); return { ok: true }; };
      await armed();
      await click(getByRole("button", "Einschalten", sheet()));
      await settle();
      expect(sent("capture.replay")).toEqual([{ widget: "w-cap", mode: "last" }]);
      expect([queryByRole("dialog"), toasts().at(-1)]).toEqual([null, "Clips sind an. Zum Ausschalten hältst du die Clip-Taste gedrückt."]);
      expect(text()).toContain("Hebt 30 s auf");
    });

    it("names the length a card needs, also one that nobody keeps yet", async () => {
      answers["capture.read"] = off({ holds: 0 });
      await show(widget(["clip:60"]));
      await tap("Letzte Minute");
      expect(sheet().textContent).toContain("Der PC hält dann die letzte Minute bereit");
    });

    it("says nothing was switched when the answer is no, and why", async () => {
      answers["capture.read"] = off();
      await show(widget(["clip:30"]));
      for (const [error, says] of [["never", "Das geht nur am PC."], ["often", "Dieses Gerät hat gerade sehr viel aufgenommen. Später geht es weiter."], ["tooFast", "Einen Moment …"]]) {
        answers["capture.replay"] = () => ({ ok: false, error });
        await tap();
        await armed();
        await click(getByRole("button", "Einschalten", sheet()));
        await settle();
        expect(toasts().at(-1)).toBe(says);
        cleanup();
        await show(widget(["clip:30"]));
      }
      // Refused with the PC's own sentence: that came as a message already.
      answers["capture.replay"] = () => undefined;
      await tap();
      await armed();
      await click(getByRole("button", "Einschalten", sheet()));
      await settle();
      expect(toasts()).toEqual([]);
    });

    it("is off again after a long press on a clip key, with one question", async () => {
      await show(widget(["screen:main", "clip:30"]));
      expect(key("30 Sekunden").getAttribute("aria-description")).toBe("Gedrückt halten: ausschalten");
      expect(key("Screenshot").hasAttribute("aria-description")).toBe(false);
      await hold(key("30 Sekunden"));
      expect(sheet().textContent).toContain("Clips ausschalten?");
      expect(sent("capture.clip")).toEqual([]);
      answers["capture.replay"] = () => { answers["capture.read"] = off(); return { ok: true }; };
      await armed();
      await click(getByRole("button", "Ausschalten", sheet()));
      await settle();
      expect([sent("capture.replay"), fakeDeck.actions.worked.mock.calls, toasts()]).toEqual([[{ widget: "w-cap", mode: "off" }], [["Clips sind aus."]], []]);
      expect(text()).toContain("Aus · Einschalten");
    });

    it("speaks English with what a phone loads", async () => {
      setLanguage("en");
      await show(widget(["clip:30"]));
      await hold(key("30 seconds"));
      answers["capture.replay"] = () => ({ ok: true });
      await armed();
      await click(getByRole("button", "Switch off", sheet()));
      await settle();
      expect(fakeDeck.actions.worked.mock.calls).toEqual([["Clips are off."]]);
    });

    it("was never allowed: says what clips are, how to switch them on, and lets the PC ask", async () => {
      answers["capture.read"] = off({ asked: false });
      await show(widget(["screen:main", "clip:30"]));
      await tap();
      expect(sheet().textContent).toContain("Ein Clip ist ein Video von dem, was am PC gerade passiert ist.");
      expect([...sheet().querySelectorAll("li")].map((li) => li.textContent)).toEqual(["Öffne am PC in EmberDeck „Einstellungen“ und dort „Aufnahme“.", "Wähle bei „Letzte Sekunden bereithalten“: „Nur in Spielen“ oder „Immer“."]);
      // The yes itself is given at the PC: no switch here, only the question.
      expect(queryByRole("button", "Einschalten", sheet())).toBeNull();
      answers["capture.replay"] = () => ({ ok: true });
      await click(getByRole("button", "Am PC fragen", sheet()));
      await settle();
      expect(sent("capture.replay")).toEqual([{ widget: "w-cap", mode: "ask" }]);
      expect(getByRole("status", undefined, sheet()).textContent).toBe("Antworte am PC. Ist dort noch etwas offen, kommt die Frage danach.");
      // Nobody could see it there.
      answers["capture.replay"] = () => ({ ok: false, error: "hidden" });
      await click(getByRole("button", "Nochmal fragen", sheet()));
      await settle();
      expect(getByRole("status", undefined, sheet()).textContent).toBe("EmberDeck ist am PC gerade nicht zu sehen. Öffne es dort, oder nimm den Weg oben.");
      // One question at a time, and not again right after one that got no yes.
      for (const [error, says] of [["busy", "Der PC fragt schon. Antworte dort."], ["declined", "Am PC kam kein Ja. Frag in ein paar Minuten noch einmal."]]) {
        answers["capture.replay"] = () => ({ ok: false, error });
        await click(getByRole("button", "Nochmal fragen", sheet()));
        await settle();
        expect(getByRole("status", undefined, sheet()).textContent).toBe(says);
      }
    });

    it("goes away as soon as somebody has said yes at the PC", async () => {
      vi.useFakeTimers({ now: 1_800_000_000_000 });
      answers["capture.read"] = off({ asked: false });
      await show(widget(["clip:30"]));
      await click(key("30 Sekunden"));
      await act(async () => { await vi.advanceTimersByTimeAsync(50); });
      expect(sheet()).toBeTruthy();
      answers["capture.read"] = () => read({ replay: { state: "waiting", holds: 30 } });
      await act(async () => { await vi.advanceTimersByTimeAsync(5100); });
      expect([queryByRole("dialog"), toasts().at(-1)]).toEqual([null, "Clips sind an. Zum Ausschalten hältst du die Clip-Taste gedrückt."]);
    });

    it("is put right at the PC after a crash", async () => {
      answers["capture.read"] = off({ reason: "crashed" });
      await show(widget(["clip:30"]));
      await tap();
      expect(sheet().textContent).toContain("Beim letzten Einschalten ist EmberDeck abgestürzt. Deshalb schaltest du Clips am PC wieder ein.");
      expect([queryByRole("button", "Einschalten", sheet()), getByRole("button", "Am PC fragen", sheet()).tagName]).toEqual([null, "BUTTON"]);
    });

    it("sends nothing from the PC's picture of a device, and is not there while the PC is locked", async () => {
      answers["capture.read"] = off();
      await show(widget(["clip:30"]), "preview");
      await tap();
      await armed();
      await click(getByRole("button", "Einschalten", sheet()));
      expect(sent("capture.replay")).toEqual([]);
      cleanup();
      answers["capture.read"] = () => ({ ...read(), locked: true });
      await show(widget(["clip:30"]));
      await hold(key("30 Sekunden"));
      expect(queryByRole("dialog")).toBeNull();
    });
  });

  it("does not go on counting seconds nobody has confirmed", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    await show(widget(["clip:30"]));
    expect(text()).toContain("Hebt 30 s auf");
    answers["capture.read"] = () => undefined;
    await act(async () => { await vi.advanceTimersByTimeAsync(15_100); });
    expect(text()).toContain("PC antwortet nicht");
    expect(allByRole("button")).toEqual([]);
    answers["capture.read"] = () => read();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(text()).toContain("Hebt 30 s auf");
  });

  it("with an area only has nothing to tap and asks nobody", async () => {
    await show(widget(["area"]));
    expect(text()).toContain("Nur am PC");
    expect([allByRole("button"), sent("capture.read")]).toEqual([[], []]);
  });

  it("without the right shows the way to it, and the PC's picture of a device sends no capture", async () => {
    await show(widget(["screen:main"]), "remote", { pcControl: false });
    expect([document.querySelector(".even-tiles"), sent("capture.read")]).toEqual([null, []]);
    cleanup();
    await show(widget(["screen:main"]), "preview");
    expect(sent("capture.read")[0]).toEqual({ keys: ["screen:main"] });
    await click(key("Screenshot"));
    expect(sent("capture.shot")).toEqual([]);
  });

  it("uses only the four commands a device has, and of the switch only the words it may say", () => {
    const code = ["DeviceCapture.tsx", "useDeviceTaps.tsx", "DeviceClips.tsx"].map((file) => readFileSync(`src/capture/${file}`, "utf8")).join("\n");
    expect([...new Set([...code.matchAll(/run\("([\w.]+)"/g)].map(([, method]) => method))].sort()).toEqual(["capture.clip", "capture.read", "capture.replay", "capture.shot"]);
    expect([...new Set([...code.matchAll(/send\("(\w+)"\)/g)].map(([, mode]) => mode))].sort()).toEqual(["ask", "last", "off"]);
  });
});
