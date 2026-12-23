// The tour of what's new in 0.31 against the real interface (happy-dom, no host), like newsTour026.test.tsx: after an
// update the card "Neu in EmberDeck" offers it, and every step's control exists once the step's action ran – the settings
// area "Handy & Tablet", and in the window of that name the paired device's "Rechte" and "Aussehen", whose rarer choices
// have "Bedienung" (and on tablets "Audio-Insel"). Without a paired device the place of the settings stands in. German and
// English. Where the highlight and the card land on a real screen is covered in tour.test.ts (scrollBlock, visibleRect, placeCard).
// DeckContext reads a fake; profile, device and data are invented.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "./commands";
import type { Profile, Snapshot } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot; version: string };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useHistory: () => ({ past: [], present: value().profile, future: [] }),
    useSaving: () => "",
    useDeckStatus: () => ({ ready: true, connected: true, version: value().version, app: { canUninstall: true }, loadError: "", initError: "" }),
    useInbox: () => ({ requests: [], notifications: [] }),
    useToastState: () => ({ message: "", messageAction: null, toasts: [] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
    useSnapshotStore: () => ({ get: () => value().snapshot, subscribe: () => () => undefined, set: () => undefined }),
  };
});
vi.mock("./remote/remoteApi", async (original) => ({ ...(await original<object>()), onRemoteStatus: () => () => undefined }));
// The device's page on the stage is a frame; its own tests cover it (as in remoteOffer.test.tsx).
vi.mock("./preview/PreviewFrame", () => ({ PreviewFrame: () => <div className="preview-stub" /> }));
// The decoration clock steps real CSS animations, which happy-dom does not have.
vi.mock("./decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
// happy-dom's inline style cannot be iterated (App clears old theme variables that way).
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import "./locales/en-tour35";
import App from "./App";
import { setLanguage, t, tIn } from "./i18n";
import { partsLoading } from "./lazyPart";
import { newsTour } from "./onboarding/newsTour";
import { defaultProfile } from "./profile";
import { emptySnapshot } from "./snapshotStore";

const phone: RemoteDeviceInfo = {
  id: "dev-phone-0001", name: "Demo-Pixel", form: "phone", tier: "control", scopes: ["system", "media"], haScripts: false, pcActions: false,
  layoutId: null, viewport: { w: 412, h: 915, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-16T10:00:00Z",
};
const statusOf = (devices: RemoteDeviceInfo[]): RemoteStatus => ({ appAutoUpdate: true,
  usage: "both", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: false, startHidden: false, pairing: null, devices, interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false },
});

let container: HTMLDivElement;
let root: Root;
const viewport = (width: number, height: number) =>
  (window as unknown as { happyDOM: { setViewport: (size: { width: number; height: number }) => void } }).happyDOM.setViewport({ width, height });
function setDeck(language: "de" | "en", devices: RemoteDeviceInfo[]) {
  const profile = defaultProfile();
  profile.settings.language = language;
  profile.settings.autoMode = false;
  // Seen last: 0.30.0, now 0.31.0.
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics", "edit", "devices"], dismissed: true }, community: { done: true },
    remoteOffer: { done: true }, seenVersion: "0.30.0" };
  const status = statusOf(devices);
  deck.value = {
    profile, version: "0.31.0",
    snapshot: emptySnapshot,
    run: vi.fn(async (method: string) => (method === "remote.status" ? status : undefined)), update: vi.fn(), toast: vi.fn(), undo: vi.fn(),
    redo: vi.fn(), replace: vi.fn(), setEditing: vi.fn(), restartHistory: vi.fn(), dismissToast: vi.fn(),
  };
}
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  setLanguage("de");
  viewport(1024, 768);
});
const later = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
const loaded = async () => { for (let loads = partsLoading(); loads; loads = partsLoading()) await act(async () => { await loads; }); };
async function press(scope: Element, name: string) {
  const button = [...scope.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent?.trim()) === name);
  expect(button, `button "${name}"`).toBeDefined();
  await act(async () => { button!.click(); });
}

describe("tour of what's new in 0.31", () => {
  it("shows the Android app, the default rights and the direct controls, then Später noch einmal", () => {
    const steps = newsTour("0.30.0", "0.31.0")!.steps;
    expect(steps.map((s) => s.title)).toEqual(["EmberDeck-App für Android", "Standardmäßig alles erlaubt", "Der Inhalt ist der Knopf", "Später noch einmal"]);
    expect(steps.map((s) => s.enter)).toEqual(["settings-remote", "devices-rights", "devices-look", "settings-help"]);
    expect(steps.map((s) => s.target)).toEqual(['[data-tour="settings-tab-remote"]', '[data-tour="device-rights"]', '[data-tour="device-controls"]', '[data-tour="settings-tab-help"]']);
    // "Rechte" and "Aussehen" exist only for a paired device: the place of the settings stands in, and the card says so.
    for (const step of [steps[1], steps[2]]) {
      expect(step.fallback).toBe('[data-tour="device-settings"]');
      expect(step.fallbackText).toContain(step === steps[1] ? "Ist ein Gerät gekoppelt" : "Nach dem Koppeln");
    }
    // The one-time raise of the default rights is named openly, with the Wi-Fi risk; the app comes only over the cable.
    expect(steps[1].text).toContain("einmalig auch die schon gekoppelten");
    expect(steps[1].text).toContain("unverschlüsselt");
    expect(steps[0].text).toContain("nur per USB-Kabel");
    expect(steps[2].text).toContain("Unter „Aussehen“ → „Mehr anzeigen“ wählst du die „Bedienung“");
    expect(steps[2].text).toContain("Auf Tablets");
    expect(steps[2].fallbackText).toContain("bei Tablets auch die Audio-Insel");
  });

  it("follows the 0.30 tour after a skipped version, comes only once and stays in Hilfe & Info for 0.31.x", () => {
    const titles = (seen: string | undefined, current: string) => newsTour(seen, current)?.steps.map((s) => s.title) ?? [];
    expect(titles("0.29.0", "0.31.0")).toEqual(["Feineres Raster", "Min/Max-Temperatur", "Visualizer im Media-Widget", "EmberDeck-App für Android",
      "Standardmäßig alles erlaubt", "Der Inhalt ist der Knopf", "Später noch einmal"]);
    expect(titles(undefined, "0.31.2")).toEqual(titles("0.30.0", "0.31.0"));
    expect(newsTour("0.31.0", "0.31.1")).toBeNull();
  });

  it("speaks English, also on the card without a paired device", () => {
    setLanguage("en");
    const steps = newsTour("0.30.0", "0.31.0")!.steps;
    expect(steps.slice(0, 3).map((s) => s.title)).toEqual(["EmberDeck app for Android", "Everything allowed by default", "The content is the button"]);
    expect(steps[1].text).toContain("once also those already paired");
    expect(steps[2].fallbackText).toContain("After pairing, open “Look” → “Show more” to choose “Controls”");
    expect(steps[2].fallbackText).toContain("Tablets also have an audio island option.");
  });

  for (const language of ["de", "en"] as const)
    for (const devices of [[phone], []])
      it(`finds every step's control (${language}, ${devices.length ? "a paired phone" : "no device"})`, async () => {
        setLanguage(language);
        viewport(1280, 720);
        setDeck(language, devices);
        await act(async () => { root.render(<App />); });
        await later(0);
        await loaded();
        const card = document.querySelector(".hint-card")!;
        expect(card.getAttribute("aria-label")).toBe(t("Neu in Version {version}", { version: "0.31.0" }));
        await press(card, t("Neuheiten zeigen"));
        const steps = newsTour("0.30.0", "0.31.0")!.steps;
        for (const [index, step] of steps.entries()) {
          await later(300); // the step's action ran; the tour looks for its target every 200 ms
          await loaded();
          await later(300);
          await loaded();
          const tourCard = document.querySelector(".tour-card")!;
          expect(tourCard.querySelector("h2")?.textContent).toBe(step.title);
          const target = document.querySelector(step.target!);
          if (devices.length || !step.fallback) expect(target, `${step.title}: ${step.target}`).not.toBeNull();
          else {
            expect(target, `${step.title}: no device, no ${step.target}`).toBeNull();
            expect(document.querySelector(step.fallback), `${step.title}: ${step.fallback}`).not.toBeNull();
            expect(tourCard.textContent).toContain(step.fallbackText!);
          }
          if (devices.length && step.enter === "devices-look") {
            // "Aussehen" is open, and "Mehr anzeigen" has the choice the card names. The audio island belongs to tablets.
            const choices = () => [...target!.querySelectorAll('[role="radiogroup"]')].map((g) => g.getAttribute("aria-label"));
            expect(target!.querySelector("h3 strong")?.textContent).toBe(t("Aussehen"));
            await press(target!, t("Mehr anzeigen"));
            expect(choices()).toContain(tIn("device", "Bedienung"));
            expect(choices()).not.toContain(t("Audio-Insel"));
          }
          await press(tourCard, index === steps.length - 1 ? t("Fertig") : t("Weiter"));
        }
        await later(300);
        expect(document.querySelector(".tour")).toBeNull();
      });
});
