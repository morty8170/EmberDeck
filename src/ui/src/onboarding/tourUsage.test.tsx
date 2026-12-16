// The tour offered after the setup fits the usage (Nutzertest 1, finding 3), against the real window (happy-dom, no
// host): "Zweiter Bildschirm" walks the menu bar and the layout editor as before; "Handy & Tablet" walks the device centre
// that is then the window's main view (pairing, live preview in its frame, customising and hiding, rights and data areas,
// the settings "Handy & Tablet") and never the panel's grid or menu bar; "Beides" does both, the device centre as its
// dialog. Every step's control exists once the step's action ran, German and English, with and without a paired device.
// Whether a highlight is on screen needs a real layout (checked once with the showcase demo data). DeckContext is the
// fake with a real profile; the host's answers are invented (documentation address, "Testgerät").
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import type { Usage } from "../types";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../remote/remoteApi", async (original) => ({ ...(await original<object>()), onRemoteStatus: () => () => undefined }));
// happy-dom loads no frames: the device centre's live preview is a stand-in.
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
import { chapterById, firstTourFor } from "./tourChapters";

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
// The setup closes after a short animation and the device centre loads when first needed; generous limits for a busy PC
// (the .NET tests may run beside these).
const patient = { timeout: 5000 };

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
  await vi.waitFor(() => expect(document.querySelector(".hint-card")).not.toBeNull(), patient);
  const offer = document.querySelector(".hint-card")!;
  const text = offer.querySelector("p")?.textContent ?? "";
  if (start) await click(getByRole("button", t("Tour starten"), offer));
  return text;
}

/** Goes through every step: the title, the step's control (once its action ran) and the card's text, then on. Returns each
 * step's control. A step without a target is a centred card on purpose (the gestures of "Grundlagen"); every target must
 * be found, its fallback only where `fallbacks` allows it (without a paired device, "Layout" and "Rechte" are not there),
 * and then the card says the fallback's text instead of describing the missing control. */
async function walk(chapters: string[], fallbacks = false) {
  const steps = chapters.map((id) => chapterById(id)!).flatMap((c) => c.steps);
  const found: Element[] = [];
  for (const [index, step] of steps.entries()) {
    await settle(); // the device centre and the settings load when first needed
    const card = () => document.querySelector(".tour-card")!;
    await vi.waitFor(() => expect(card().querySelector("h2")?.textContent).toBe(step.title), patient);
    if (step.target) {
      const own = () => document.querySelector(localSelector(step.target!));
      const control = () => own() ?? (fallbacks && step.fallback ? document.querySelector(localSelector(step.fallback)) : null);
      await vi.waitFor(() => expect(control(), `${step.title}: ${step.target}`).not.toBeNull(), patient);
      found.push(control()!);
      const text = own() || !step.fallbackText ? step.text : step.fallbackText;
      await vi.waitFor(() => expect(card().querySelector("p")?.textContent, step.title).toBe(text), patient);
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
    it(`Handy & Tablet: the device centre, no panel grid or menu bar (${language})`, async () => {
      // The card says what the tour shows: the device centre, not the menu bar and the widgets of a panel.
      expect(await tourAfterSetup("devices", language, [device])).toBe(t("In einer Minute zeigt EmberDeck dir die Gerätezentrale: Gerät koppeln, Vorschau, Anpassen, Rechte und die Einstellungen für Handy & Tablet. Abbrechen geht jederzeit."));
      expect(firstTourFor("devices")).toEqual(["devices"]);
      const found = await walk(firstTourFor("devices"));
      // Every control is in the device centre (the window's main view) or the settings, never the panel's dashboard.
      for (const element of found) expect(element.closest(".device-center, [role='dialog']")).not.toBeNull();
      // With a paired device, "Anpassen und ausblenden" and "Rechte und Datenbereiche" show those very sections.
      expect(found[2].querySelector("h3")?.textContent).toBe(t("Layout"));
      expect(found[3].querySelector("h3")?.textContent).toBe(t("Rechte"));
      expect(document.querySelector(".dashboard .grid-stack")).toBeNull();
      expect(document.querySelector(".dashboard .device-center")).not.toBeNull();
      expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0); // the settings closed again
    });

    it(`Beides: menu bar and editing, then the device centre as its dialog (${language})`, async () => {
      expect(await tourAfterSetup("both", language, [device])).toBe(t("In zwei Minuten zeigt EmberDeck dir Menüleiste, Seiten und das Bearbeiten von Widgets, danach die Gerätezentrale für Handy & Tablet. Abbrechen geht jederzeit."));
      const found = await walk(firstTourFor("both"));
      const centre = chapterById("devices")!.steps.length;
      for (const element of found.slice(-centre)) expect(element.closest(".device-center, [role='dialog']")).not.toBeNull();
      expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0); // the device centre's dialog closed again
      expect(document.querySelector(".dashboard .grid-stack")).not.toBeNull();
    });
  }

  for (const language of ["de", "en"] as const) {
    it(`Handy & Tablet without a paired device: every control is there, and no card describes a missing one (${language})`, async () => {
      // Review I2: the usual case after a setup that skipped the pairing.
      await tourAfterSetup("devices", language, []);
      const texts: string[] = [];
      const card = () => document.querySelector(".tour-card p")?.textContent ?? "";
      const seen = new MutationObserver(() => { const now = card(); if (now && texts.at(-1) !== now) texts.push(now); });
      seen.observe(document.body, { subtree: true, childList: true, characterData: true });
      let found: Element[];
      try { found = await walk(firstTourFor("devices"), true); } finally { seen.disconnect(); }
      // "Anpassen und ausblenden" and "Rechte und Datenbereiche" show the side panel, which says that the settings come
      // per paired device, and their cards say what changes once one is paired.
      for (const index of [2, 3]) expect(found[index].matches('[data-tour="device-settings"]')).toBe(true);
      expect(found[3].textContent).toContain(language === "de" ? "Einstellungen gibt es für jedes gekoppelte Gerät." : "Each paired device has its own settings.");
      const steps = chapterById("devices")!.steps;
      expect(texts).toEqual(expect.arrayContaining([steps[2].fallbackText, steps[3].fallbackText]));
      for (const text of texts) expect(text).not.toMatch(language === "de" ? /diesem Gerät|legst du hier fest/ : /on this device only|you set here/);
    });
  }

  it("Beides on a 7\" panel (800 × 480): the settings as tiles, every control is there", async () => {
    viewport(800, 480);
    await tourAfterSetup("both", "de", [device]);
    const found = await walk(firstTourFor("both"));
    expect(found.at(-1)!.closest("[role='dialog']")).not.toBeNull();
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0);
  });

  it("Zweiter Bildschirm: unchanged, menu bar and editing", async () => {
    expect(await tourAfterSetup("panel", "de", [])).toBe("In einer Minute zeigt EmberDeck dir Menüleiste, Seiten und das Bearbeiten von Widgets direkt auf dem Dashboard. Abbrechen geht jederzeit.");
    expect(firstTourFor("panel")).toEqual(["basics", "edit"]);
    await walk(firstTourFor("panel"));
  });

  it("lists the device centre's chapter in Hilfe & Info, and no panel chapters with Handy & Tablet", async () => {
    await tourAfterSetup("devices", "de", [device], false);
    await click(getByRole("button", "Nein, danke", document.querySelector(".hint-card")!));
    await click(getByRole("button", "Einstellungen", document.querySelector('[data-tour="dock"]')!));
    await click(document.querySelector('[data-tour="settings-tab-help"]')!);
    const chapters = [...document.querySelectorAll(".help-chapters button strong")].map((e) => e.textContent);
    expect(chapters).toEqual(["Handy & Tablet", "Widgets bearbeiten", "Aussehen"]);
    // "Tour starten" there runs all of them, and every control is there in this window too.
    await click(getByRole("button", "Tour starten"));
    await walk(["devices", "edit", "themes"]);
    expect(document.querySelector(".dashboard .device-center")).not.toBeNull();
  });
});
