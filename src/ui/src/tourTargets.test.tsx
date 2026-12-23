// The what's-new tours against the real interface (happy-dom, no host): every step of every version's tour points at a
// control that exists once its action ran, also in the window of "Handy & Tablet" alone, where the steps about the panel's
// dashboard are left out. The current one (0.35) with each usage, with and without a paired device, German and English: the
// card first asks for the design (Classic or Glass), the tour starts only from what's new after it. Whether a highlight lies on the screen is checked with the showcase demo data (happy-dom has no layout).
// Profile, device and data are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "./commands";
import type { Profile, Usage } from "./types";

const status = vi.hoisted(() => ({ version: "" }));
vi.mock("./DeckContext", async (original) => {
  const { fakeDeckHooks } = await import("./test/fakeDeck");
  // An installed copy: "EmberDeck vollständig entfernen" is offered.
  return { ...(await original<object>()), ...fakeDeckHooks,
    useDeckStatus: () => ({ ready: true, connected: true, version: status.version, app: { canUninstall: true }, loadError: "", initError: "" }) };
});
vi.mock("./remote/remoteApi", async (original) => ({ ...(await original<object>()), onRemoteStatus: () => () => undefined }));
// The device's page on the stage is a frame; its own tests cover it.
vi.mock("./preview/PreviewFrame", () => ({ PreviewFrame: () => <div className="preview-stub" /> }));
// The decoration clock steps real CSS animations, which happy-dom does not have.
vi.mock("./decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
// happy-dom's inline style cannot be iterated (App clears old theme variables that way).
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import App from "./App";
import { setLanguage, t } from "./i18n";
import { partsLoading } from "./lazyPart";
import { designsSince, forUsage, tours, tourTitles } from "./onboarding/newsTour";
import { localSelector } from "./onboarding/Tour";
import type { TourStep } from "./onboarding/tourChapters";
import { defaultProfile, newWidget } from "./profile";
import { emptySnapshot } from "./snapshotStore";
import { cleanup, getByRole, queryByRole, render } from "./test/dom";
import { fakeDeck } from "./test/fakeDeck";

const phone: RemoteDeviceInfo = {
  id: "dev-phone-0001", name: "Demo-Pixel", form: "phone", tier: "control", scopes: ["system", "media"], haScripts: false, pcActions: false,
  layoutId: null, viewport: { w: 412, h: 915, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-16T10:00:00Z",
};
const remoteStatus = (usage: Usage, devices: RemoteDeviceInfo[]): RemoteStatus => ({ appAutoUpdate: true,
  usage, enabled: usage !== "panel", listening: usage !== "panel", address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: false, startHidden: false, pairing: null, devices, interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false },
});
const integrations = { github: { authenticated: false }, markets: { coingecko: false, twelvedata: false }, steam: { key: false, steamId: null, detected: null },
  spotify: { clientId: null, connected: false, user: null, premium: null, redirectUri: "", signingIn: false }, discordText: { enabled: false } };

const viewport = (width: number, height: number) =>
  (window as unknown as { happyDOM: { setViewport: (size: { width: number; height: number }) => void } }).happyDOM.setViewport({ width, height });
const later = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
const loaded = async () => { for (let loads = partsLoading(); loads; loads = partsLoading()) await act(async () => { await loads; }); };
/** The step's action ran (settings and dialogs load with it), and the tour looked for its target (every 200 ms). */
const stepShown = async () => { for (let i = 0; i < 3; i++) { await later(300); await loaded(); } };
const press = async (scope: Element, name: string) => { await act(async () => { getByRole("button", name, scope).click(); }); };

/** Opens EmberDeck as `version` right after the update from a version whose tours were all offered, except this one. */
async function start(version: string, { usage = "panel", devices = [], change }: { usage?: Usage; devices?: RemoteDeviceInfo[]; change?: (p: Profile) => void } = {}) {
  const profile = defaultProfile();
  profile.layouts.standard[0].widgets = [{ ...newWidget("sensors"), w: 4, h: 3 }, { ...newWidget("media", 4), w: 4, h: 3 }, { ...newWidget("volume", 8), w: 2, h: 2 }];
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics", "edit"], dismissed: true }, community: { done: true }, remoteOffer: { done: true },
    seenVersion: "0.22.0", toursOffered: Object.keys(tours).filter((key) => key !== version) };
  change?.(profile);
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, discord: { ready: true }, audio: { sessions: [], devices: [
    { id: "demo-out", name: "Speakers", flow: "Render", volume: 0.5, mute: false, active: true }] } } });
  fakeDeck.actions.run.mockImplementation(async (method) => method === "remote.status" ? remoteStatus(usage, devices) : method === "integrations.status" ? integrations : undefined);
  status.version = version;
  await render(<App />, { strict: false });
  await stepShown();
  return document.querySelector(".hint-card")!;
}
/** Goes through the tour that runs now; `check` sees every step once its control had time to appear. */
async function follow(steps: TourStep[], check: (step: TourStep, card: Element) => void) {
  for (const [index, step] of steps.entries()) {
    await stepShown();
    const card = document.querySelector(".tour-card")!;
    expect(card.querySelector("h2")?.textContent, `step ${index + 1}`).toBe(step.title);
    expect(document.querySelectorAll(".hint-card"), "no other card beside the tour").toHaveLength(0);
    check(step, card);
    await press(card, index === steps.length - 1 ? t("Fertig") : t("Weiter"));
  }
  await stepShown();
  expect(document.querySelector(".tour")).toBeNull();
}
const there = (selector: string | undefined) => !!selector && !!document.querySelector(localSelector(selector));
/** The steps of a version's tour with this usage. */
const stepsFor = (version: string, usage: Usage) => forUsage({ id: "news", name: "", summary: "", steps: tours[version] }, usage).steps;

beforeEach(() => { vi.useFakeTimers(); viewport(1280, 720); });
afterEach(() => { cleanup(); vi.useRealTimers(); setLanguage("de"); viewport(1024, 768); });

describe("every what's-new tour points at controls that exist", () => {
  // 0.25.1 and 0.26.1 repeat the tour of their feature release (the same steps).
  const versions = Object.keys(tours).filter((v, i, all) => all.findIndex((o) => tours[o] === tours[v]) === i && v !== designsSince);
  for (const version of versions)
    for (const usage of ["both", "devices"] as const)
      it(`${version}: ${tourTitles[version]} (${usage})`, async () => {
        const card = await start(version, { usage, devices: [phone] });
        await press(card, t("Neuheiten zeigen"));
        await follow(stepsFor(version, usage), (step) => {
          if (step.target) expect(there(step.target) || (usage === "devices" && there(step.fallback)), `${step.title}: ${step.target}`).toBe(true);
        });
        // The window that is "Handy & Tablet" stands as it opens again, not in the settings a step led to.
        if (usage === "devices") expect(document.querySelector<HTMLElement>('[data-tour="device-studio"]')?.dataset.half).toBe("design");
      });

  it("leaves out what a window does not have", () => {
    const titles = (version: string, usage: Usage) => stepsFor(version, usage).map((step) => step.title);
    // The dashboard, its editor, mixer and views belong to a panel …
    expect(titles("0.23.0", "devices")).toEqual(["Online-Dienste (optional)"]);
    expect(titles("0.24.0", "devices")).toEqual(["Verbunden auf einen Blick", "Ruhiger und sparsamer", "Später noch einmal"]);
    expect(titles("0.26.0", "devices")).not.toContain("Audioprofile im Mixer");
    // … a device's settings and its way to the PC to phones and tablets; that they exist is news for everyone.
    expect(titles("0.35.0", "panel")).toEqual(["Classic oder Glass", "Einstellungen, klarer gegliedert", "Karten anpassen und tauschen", "Handy & Tablet, ganz neu", "Später noch einmal"]);
    expect(titles("0.35.0", "devices")).toEqual(tours["0.35.0"].filter((step) => step.enter !== "edit").map((step) => step.title));
    expect(titles("0.35.0", "both")).toEqual(tours["0.35.0"].map((step) => step.title));
    // The steps stay the same objects (Tour.tsx knows by them which ones it may skip), and an unknown usage is a panel's.
    const chapter = { id: "news", name: "", summary: "", steps: tours["0.35.0"] };
    expect(forUsage(chapter, "both")).toBe(chapter);
    expect(forUsage(chapter, null).steps).toEqual(forUsage(chapter, "panel").steps);
    for (const step of forUsage(chapter, "devices").steps) expect(tours["0.35.0"]).toContain(step);
  });

  it("names nothing that is gone: no list of every core, text channels where they are now", () => {
    const text = Object.values(tours).flat().map((s) => `${s.text} ${s.fallbackText ?? ""}`).join(" ");
    expect(text).not.toContain("jeden Kern");
    expect(tours["0.24.0"].find((s) => s.title === "Discord-Textkanäle")!.text).toContain("„Server & Kanäle“");
  });
});

describe("0.35: the design first, then what's new, then the tour", () => {
  it("is short, with the closing step last", () => {
    expect(tours["0.35.0"].length).toBeGreaterThanOrEqual(5);
    expect(tours["0.35.0"].length).toBeLessThanOrEqual(7);
    expect(tours["0.35.0"].at(-1)).toBe(tours["0.34.0"].at(-1));
  });

  for (const language of ["de", "en"] as const)
    for (const [usage, devices] of [["panel", []], ["devices", []], ["devices", [phone]], ["both", [phone]]] as [Usage, RemoteDeviceInfo[]][])
      it(`finds every control (${language}, ${usage}, ${devices.length ? "a paired phone" : "no device"})`, async () => {
        setLanguage(language);
        const card = await start("0.35.0", { usage, devices });
        // The design comes first and alone: no tour, no list, no second card.
        expect(getByRole("group", t("Welches Design gefällt dir?"), card)).toBeTruthy();
        expect(queryByRole("button", t("Neuheiten zeigen"))).toBeNull();
        expect(document.querySelectorAll(".hint-card, .tour, [role=dialog]")).toHaveLength(0 + 1);
        expect(card.textContent!.includes(t("Es gilt auch auf Handy und Tablet, solange ein Gerät kein eigenes Design hat."))).toBe(usage !== "panel");
        await press(card, "Glass");
        expect(document.documentElement.dataset.ultra).toBe("glass");
        await press(card, t("Weiter"));
        await press(document.querySelector(".hint-card")!, t("Neuheiten zeigen"));
        await follow(stepsFor("0.35.0", usage), (step, tourCard) => {
          // Without a device its settings are not there: the place says so, and the card says what comes there.
          const own = devices.length > 0 || !step.fallbackText;
          expect(there(step.target), `${step.title}: ${step.target}`).toBe(own);
          if (!own) expect(there(step.fallback), `${step.title}: ${step.fallback}`).toBe(true);
          expect(tourCard.textContent).toContain(own ? step.text : step.fallbackText!);
        });
        expect(fakeDeck.profile.settings.interfaceDesign).toBe("glass");
        expect(fakeDeck.profile.settings.onboarding?.seenVersion).toBe("0.35.0");
      });

  it("an empty Start page has no gear: the button for a new widget stands in", async () => {
    const card = await start("0.35.0", { change: (p) => { p.layouts.standard[0].widgets = []; p.settings.interfaceDesign = "classic"; } });
    // Someone who chose a design is not asked: the card starts with what's new.
    expect(queryByRole("group", t("Welches Design gefällt dir?"))).toBeNull();
    await press(card, t("Neuheiten zeigen"));
    await follow(stepsFor("0.35.0", "panel"), (step) => expect(there(step.target) || there(step.fallback), step.title).toBe(true));
  });

  it("steps aside in Standby and under OLED protection, and comes back after them", async () => {
    await start("0.35.0");
    await act(async () => { fakeDeck.actions.patchSnapshot({ oledActive: true }); });
    expect(document.querySelector(".hint-card")).toBeNull();
    await act(async () => { fakeDeck.actions.patchSnapshot({ oledActive: false }); });
    expect(getByRole("group", t("Welches Design gefällt dir?"))).toBeTruthy();
    expect(fakeDeck.profile.settings.onboarding?.seenVersion).toBe("0.22.0");
  });
});
