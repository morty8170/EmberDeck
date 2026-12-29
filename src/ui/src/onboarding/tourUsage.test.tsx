// The tour offered after the setup fits the usage, against the real window (happy-dom, no host): "Zweiter Bildschirm" walks
// the menu bar and the layout editor; "Handy & Tablet" walks that area, which is then the window's main view (pairing, the
// widgets, a card's size, turning, the pages, settings and rights), and never the panel's grid or menu bar; "Beides" does
// both, that area as its dialog. Every step opens its own half and its control exists once the step's action ran, German
// and English, with and without a paired device. Whether a highlight is on screen needs a real layout (checked with the
// showcase demo data). DeckContext is the fake with a real profile; the host's answers are invented (documentation
// address, "Testgerät").
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import type { Usage } from "../types";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../remote/remoteApi", async (original) => ({ ...(await original<object>()), onRemoteStatus: () => () => undefined }));
// happy-dom loads no frames: the device's page on the stage is a stand-in.
vi.mock("../preview/PreviewFrame", () => ({ PreviewFrame: () => <div className="preview-stand-in" /> }));
// The decoration clock steps real CSS animations, which happy-dom does not have.
vi.mock("../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
// happy-dom's inline style cannot be iterated (App clears old theme variables that way).
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import App from "../App";
import { setLanguage, t } from "../i18n";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, render, settle } from "../test/dom";
import { firstRunProfile } from "./state";
import { localSelector } from "./Tour";
import { chapterById, firstTourFor, type TourStep } from "./tourChapters";
import { soon } from "../test/soon";

const studio = '[data-tour="device-studio"]';
const half = () => document.querySelector<HTMLElement>(studio)?.dataset.half;
/** Steps whose own control only a paired device brings: the plus for another one, and the rights. */
const withoutDevice = (step: TourStep) => !!step.fallback;

const device: RemoteDeviceInfo = {
  id: "dev-phone-0001", name: "Testgerät", form: "phone", tier: "view", scopes: ["system"], haScripts: false, pcActions: false, layoutId: null,
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z",
};
const statusOf = (usage: Usage, devices: RemoteDeviceInfo[]): RemoteStatus => ({ appAutoUpdate: true, usage, enabled: true, listening: true, address: "192.0.2.20", port: 47823,
  reason: null, firewall: "ok", category: "private", isolated: false, startHidden: true, pairing: null, devices, interfaces: [], interfaceId: null,
  addressChangedAt: null, usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false } });

const viewport = (width: number, height: number) =>
  (window as unknown as { happyDOM: { setViewport: (size: { width: number; height: number }) => void } }).happyDOM.setViewport({ width, height });
afterEach(() => { cleanup(); localStorage.clear(); setLanguage("de"); viewport(1024, 768); });
// The setup closes after a short animation and "Handy & Tablet" loads when first needed; generous limits for a busy PC
// (the .NET tests may run beside these).

/** A first run at its last step with this usage; "Dashboard starten", then (with `start`) "Tour starten" on the card that
 * follows. Returns the card's text. */
async function tourAfterSetup(usage: Usage, language: "de" | "en", devices: RemoteDeviceInfo[], start = true) {
  setLanguage(language);
  const profile = firstRunProfile(language, {});
  profile.settings.onboarding = { step: "summary", path: "custom", usage };
  profile.settings.autoMode = false;
  fakeDeck.reset({ profile });
  const status = statusOf(usage, devices);
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "remote.status" ? status : undefined);
  await render(<App />);
  await click(getByRole("button", t("Dashboard starten")));
  await soon(() => expect(document.querySelector(".hint-card")).not.toBeNull());
  const offer = document.querySelector(".hint-card")!;
  const text = offer.querySelector("p")?.textContent ?? "";
  if (start) await click(getByRole("button", t("Tour starten"), offer));
  return text;
}

/** Goes through every step: the title, the step's control (once its action ran) and the card's text, then on. Returns each
 * step's control and, as it was then, whether it stood in "Handy & Tablet" and which half that showed. A step without a
 * target is a centred card on purpose (the gestures of "Grundlagen"); every target must be found, its fallback only where
 * `standIn` allows it, and then the card says the fallback's text instead of describing the missing control. */
async function walk(chapters: string[], standIn: (step: TourStep) => boolean = () => false) {
  const steps = chapters.map((id) => chapterById(id)!).flatMap((c) => c.steps);
  const found: { element: Element; inStudio: boolean; inDialog: boolean; half?: string }[] = [];
  for (const [index, step] of steps.entries()) {
    await settle(); // "Handy & Tablet" and the settings load when first needed
    const card = () => document.querySelector(".tour-card")!;
    await soon(() => expect(card().querySelector("h2")?.textContent).toBe(step.title));
    if (step.target) {
      const own = () => document.querySelector(localSelector(step.target!));
      const control = () => own() ?? (step.fallback && standIn(step) ? document.querySelector(localSelector(step.fallback)) : null);
      await soon(() => expect(control(), `${step.title}: ${step.target}`).not.toBeNull());
      const element = control()!;
      found.push({ element, inStudio: !!element.closest(studio), inDialog: !!element.closest("[role='dialog']"), half: half() });
      const text = own() || !step.fallbackText ? step.text : step.fallbackText;
      await soon(() => expect(card().querySelector("p")?.textContent, step.title).toBe(text));
    }
    // A guided step ("Tippe auf …") offers "Überspringen" instead of "Weiter" (happy-dom has no layout, so the tour cannot
    // listen on the control itself here); the next step's own action opens what the tap would have opened.
    await click(getByRole("button", step.waitFor === "click" ? t("Überspringen") : index === steps.length - 1 ? t("Fertig") : t("Weiter"), card()));
  }
  await settle();
  expect(document.querySelector(".tour")).toBeNull();
  return found;
}

describe("tour after the setup", () => {
  for (const language of ["de", "en"] as const) {
    it(`Handy & Tablet: that area alone, no panel grid or menu bar (${language})`, async () => {
      // The card says what the tour shows: "Handy & Tablet", not the menu bar and the widgets of a panel.
      expect(await tourAfterSetup("devices", language, [device])).toBe(t("In einer Minute zeigt EmberDeck dir „Handy & Tablet“: Gerät koppeln, Seiten gestalten, Rechte und Einstellungen. Abbrechen geht jederzeit."));
      expect(firstTourFor("devices")).toEqual(["devices"]);
      const found = await walk(firstTourFor("devices"));
      expect(found.map((stop) => [stop.inStudio, stop.inDialog])).toEqual(found.map(() => [true, false]));
      expect(found.map((stop) => stop.half)).toEqual(["design", "design", "design", "design", "design", "settings"]);
      expect(found[5].element.querySelector("h3 button")?.getAttribute("aria-expanded"), "the rights are open").toBe("true");
      // Afterwards it is ready for the first own try.
      expect(document.querySelector(`.dashboard ${studio}`)).not.toBeNull();
      expect(half()).toBe("design");
      expect(document.querySelector(".dashboard .grid-stack")).toBeNull();
      expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0);
    });

    it(`Beides: menu bar and editing, then "Handy & Tablet" as its dialog (${language})`, async () => {
      expect(await tourAfterSetup("both", language, [device])).toBe(t("In zwei Minuten zeigt EmberDeck dir Menüleiste, Seiten und das Bearbeiten von Widgets, danach „Handy & Tablet“. Abbrechen geht jederzeit."));
      const found = await walk(firstTourFor("both"));
      const own = found.slice(-chapterById("devices")!.steps.length);
      expect(own.map((stop) => [stop.inStudio, stop.inDialog])).toEqual(own.map(() => [true, true]));
      expect(own.map((stop) => stop.half)).toEqual(["design", "design", "design", "design", "design", "settings"]);
      // Its window closed again: the message says where it is.
      expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0);
      expect(document.querySelector(".dashboard .grid-stack")).not.toBeNull();
      expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(t("Tour beendet. „Handy & Tablet“ findest du jederzeit in den Einstellungen."));
    });

    it(`Handy & Tablet without a paired device: every control is there, and no card describes a missing one (${language})`, async () => {
      // The usual case after a setup that skipped the pairing: the window shows examples to try things out.
      await tourAfterSetup("devices", language, []);
      const card = () => document.querySelector(".tour-card p")?.textContent ?? "";
      const texts = [card()];
      const seen = new MutationObserver(() => { const now = card(); if (now && texts.at(-1) !== now) texts.push(now); });
      seen.observe(document.body, { subtree: true, childList: true, characterData: true });
      let found: Awaited<ReturnType<typeof walk>>;
      try { found = await walk(firstTourFor("devices"), withoutDevice); } finally { seen.disconnect(); }
      expect(found[0].element.textContent).toContain(t("Gerät koppeln"));
      expect(found[5].element.matches('[data-tour="device-settings"]')).toBe(true);
      expect(found[5].element.textContent).toContain(t("Noch kein Gerät gekoppelt"));
      expect(found.map((stop) => stop.half)).toEqual(["design", "design", "design", "design", "design", "settings"]);
      const steps = chapterById("devices")!.steps;
      for (const step of steps.filter(withoutDevice)) { expect(texts).toContain(step.fallbackText); expect(texts).not.toContain(step.text); }
    });
  }

  it("Zurück leads from the settings to the pages again, and Weiter back to the rights", async () => {
    await tourAfterSetup("devices", "de", [device]);
    const press = async (name: string) => { await click(getByRole("button", name, document.querySelector(".tour-card")!)); await settle(); };
    // Each step's card comes a moment after its action.
    const steps = chapterById("devices")!.steps, cardOf = (step: number) => soon(() => expect(document.querySelector(".tour-card h2")?.textContent).toBe(steps[step].title));
    for (let i = 0; i < 5; i++) { await cardOf(i); await press("Weiter"); }
    await cardOf(5);
    await soon(() => expect(document.querySelector('[data-tour="device-rights"] h3 button')?.getAttribute("aria-expanded")).toBe("true"));
    expect(half()).toBe("settings");
    await press("Zurück");
    expect(half()).toBe("design");
    expect(document.querySelector('[data-tour="device-pages"]')).not.toBeNull();
    await cardOf(4);
    await press("Weiter");
    expect(half()).toBe("settings");
  });

  it("Beides on a 7\" panel (800 × 480): every control is there", async () => {
    viewport(800, 480);
    await tourAfterSetup("both", "de", [device]);
    const found = await walk(firstTourFor("both"));
    expect(found.at(-1)!.inDialog).toBe(true);
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0);
  });

  it("Zweiter Bildschirm: menu bar and editing, nothing about phones and tablets", async () => {
    expect(await tourAfterSetup("panel", "de", [])).toBe("In einer Minute zeigt EmberDeck dir Menüleiste, Seiten und das Bearbeiten von Widgets direkt auf dem Dashboard. Abbrechen geht jederzeit.");
    expect(firstTourFor("panel")).toEqual(["basics", "edit"]);
    await walk(firstTourFor("panel"));
  });

  it("lists the chapter in Hilfe & Info, and no panel chapters with Handy & Tablet", async () => {
    await tourAfterSetup("devices", "de", [device], false);
    await click(getByRole("button", "Nein, danke", document.querySelector(".hint-card")!));
    // This window has no menu bar: the gear at the end of its top bar opens the settings.
    await click(document.querySelector(chapterById("themes")!.steps[0].fallback!)!);
    await click(getByRole("button", "Hilfe & Sicherheit"));
    await click(document.querySelector('[data-tour="settings-tab-help"]')!);
    const chapters = [...document.querySelectorAll(".help-chapters button strong")].map((e) => e.textContent);
    expect(chapters).toEqual(["Handy & Tablet", "Aussehen"]);
    // "Tour starten" there runs all of them, and every control is there in this window too.
    await click(getByRole("button", "Tour starten"));
    await walk(["devices", "themes"], (step) => !!step.waitFor);
    expect(document.querySelector(`.dashboard ${studio}`)).not.toBeNull();
  });
});
