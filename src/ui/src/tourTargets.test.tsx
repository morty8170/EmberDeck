// The what's-new tours against the real interface (happy-dom, no host): every step of every version's tour points at a
// control that exists once its action ran, also in the window of "Handy & Tablet" alone, where the steps about the panel's
// dashboard are left out. 0.35 and the current one (0.36) with each usage, with and without a paired device, German and
// English: the card of 0.35 first asks for the design (Classic or Glass), the tour starts only from what's new after it; the
// tour of 0.36 also without the cards it is about or with them on another page, back and forward, and left in the middle.
// Whether a highlight lies on the screen is checked with the showcase demo data (happy-dom has no layout).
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
import { compareVersions, designsSince, earlierTours, forUsage, newsOffer, tours, tourTitles } from "./onboarding/newsTour";
import { firstRunProfile, showWhatsNew } from "./onboarding/state";
import { localSelector } from "./onboarding/Tour";
import type { TourStep } from "./onboarding/tourChapters";
import { releaseFor } from "./onboarding/whatsNew";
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

/** The cards two steps of 0.36 are about. */
const builders = () => [{ ...newWidget("shortcuts", 0, 3), w: 4, h: 3 }, { ...newWidget("mixer", 4, 3), w: 4, h: 3 }];

const glass = (p: Profile) => { p.settings.interfaceDesign = "glass"; };
/** Opens EmberDeck as `version` right after the update from a version whose tours were all offered, except this one. */
async function start(version: string, { usage = "panel", devices = [], change }: { usage?: Usage; devices?: RemoteDeviceInfo[]; change?: (p: Profile) => void } = {}) {
  const profile = defaultProfile();
  profile.layouts.standard[0].widgets = [{ ...newWidget("sensors"), w: 4, h: 3 }, { ...newWidget("media", 4), w: 4, h: 3 }, { ...newWidget("volume", 8), w: 2, h: 2 }, ...builders()];
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics", "edit"], dismissed: true }, community: { done: true }, remoteOffer: { done: true },
    // (From a version before the designs the card would ask for one first.)
    seenVersion: compareVersions(version, designsSince) > 0 ? "0.35.3" : "0.22.0", toursOffered: Object.keys(tours).filter((key) => key !== version) };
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
        // The strength of the glass (0.37) is only there with that design.
        const card = await start(version, { usage, devices: [phone], change: version === "0.37.0" ? glass : undefined });
        await press(card, t("Neuheiten zeigen"));
        await follow(stepsFor(version, usage), (step) => {
          if (step.target) expect(there(step.target) || (usage === "devices" && there(step.fallback)), `${step.title}: ${step.target}`).toBe(true);
        });
        // The window that is "Handy & Tablet" stands as it opens again, not in the settings a step led to.
        if (usage === "devices") expect(document.querySelector<HTMLElement>('[data-tour="device-studio"]')?.dataset.half).toBe("design");
      });

  it("0.37.0 with the design Classic: points at the choice of the design and says what comes with Glass", async () => {
    const card = await start("0.37.0"), strength = tours["0.37.0"].find((step) => step.enter === "settings-themes")!;
    await press(card, t("Neuheiten zeigen"));
    await follow(stepsFor("0.37.0", "panel"), (step, shown) => {
      if (step !== strength) return;
      expect([there(step.target), there(step.fallback)]).toEqual([false, true]);
      expect(shown.textContent).toContain(step.fallbackText);
    });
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
    expect(text).not.toContain("Server & Kanäle");
    expect(tours["0.37.0"].length).toBeLessThanOrEqual(7);
    expect(tours["0.24.0"].find((s) => s.title === "Discord-Textkanäle")!.text).toContain("„Chat“");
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

describe("0.36: the new widgets, the shortcuts, the mixer, captures and the phone", () => {
  const news = tours["0.36.0"], [widgets, shortcuts, mixer, capture, phoneStep, pairing, closing] = news;
  const pages: Record<string, (p: Profile) => void> = {
    "the cards on the first page": () => undefined,
    "the cards on another page": (p) => { const first = p.layouts.standard[0], own = first.widgets.splice(3); p.layouts.standard.push({ id: "p-clock", name: "Clock", widgets: [newWidget("clock")] }, { id: "p-own", name: "Tools", widgets: own }); },
    "the cards on another page than a shortcuts card whose long press is taken": (p) => { pages["the cards on another page"](p); p.layouts.standard[0].widgets.push(taken()); },
    "only a shortcuts card whose long press is taken": (p) => { p.layouts.standard[0].widgets.splice(3, 1, taken()); },
    "neither card": (p) => { p.layouts.standard[0].widgets.splice(3); },
    "neither card, and no mixer in the menu bar": (p) => { p.layouts.standard[0].widgets.splice(3); p.settings.dockItems = ["settings", "views"]; },
    "an empty Start page": (p) => { p.layouts.standard[0].widgets = []; },
  };
  /** A shortcuts card that does something of its own on a long press: no menu there. */
  const taken = () => ({ ...builders()[0], config: { longPress: { kind: "deck" as const, action: "micMute" as const } } });
  /** What a person sees: the view, the page, open windows, the editor, and the dashboard itself. */
  const deck = () => ({
    view: document.querySelector(".workspace")?.getAttribute("data-view"), dot: [...document.querySelectorAll(".page-dots button")].findIndex((dot) => dot.getAttribute("aria-current") === "page"),
    cards: [...document.querySelectorAll(".dashboard .grid-stack-item")].map((card) => card.getAttribute("gs-id")), windows: document.querySelectorAll('[role="dialog"]:not(.hint-card)').length,
    editing: !!document.querySelector(".edit-bar"), layouts: JSON.stringify(fakeDeck.profile.layouts),
  });
  const cardOf = () => document.querySelector(".tour-card")!, titleNow = () => cardOf().querySelector("h2")?.textContent;
  const pageTo = async (index: number) => { await act(async () => { document.querySelectorAll<HTMLButtonElement>(".page-dots button")[index].click(); }); await stepShown(); };

  it("is short, its own steps first and the shared closing step last", () => {
    expect(news).toHaveLength(7);
    expect(closing).toBe(tours["0.35.0"].at(-1));
    expect(news.map((step) => step.enter)).toEqual(["edit", "start", "start", "settings-capture", "devices-rights", "settings-remote", "settings-help"]);
    expect(stepsFor("0.36.0", "panel")).toEqual([widgets, shortcuts, mixer, capture, closing]);
    expect(stepsFor("0.36.0", "devices")).toEqual([capture, phoneStep, pairing, closing]);
    expect(stepsFor("0.36.0", "both")).toEqual(news);
  });

  it("calls everything as what's new does", () => {
    for (const language of ["de", "en"] as const) {
      setLanguage(language);
      const { items, sections } = releaseFor("0.36.0")!, notes = [...items, ...Object.values(sections!).flat()].join(" ");
      const named = news.flatMap((step) => [...`${step.text} ${step.fallbackText ?? ""}`.matchAll(/[„“]([^„“”]+)[“”]/g)].map(([, name]) => name));
      expect(named.length).toBeGreaterThan(5);
      expect(named.filter((name) => !notes.includes(name)), language).toEqual([]);
    }
  });

  it("comes once after 0.35.3, alone after 0.34 (0.35's waits in the help), and never on a first installation", () => {
    const upTo = (version: string) => Object.keys(tours).filter((key) => Number(key.split(".")[1]) <= Number(version.split(".")[1]));
    const last = { setup: "done", seenVersion: "0.35.3", toursOffered: upTo("0.35") } as const, offer = newsOffer({ ...last, toursOffered: [...last.toursOffered] }, "0.36.0");
    expect([offer.offered, offer.earlier, offer.chapter?.name]).toEqual([["0.36.0"], false, "Neu in 0.36.0"]);
    expect(offer.chapter!.steps).toEqual(news);
    expect(newsOffer({ setup: "done", seenVersion: "0.36.0", toursOffered: Object.keys(tours) }, "0.36.1").chapter).toBeNull();
    const older = { setup: "done" as const, seenVersion: "0.34.0", toursOffered: upTo("0.34") }, both = newsOffer(older, "0.36.0");
    expect([both.offered, both.earlier]).toEqual([["0.36.0"], true]);
    expect(earlierTours(older, "0.36.0").map((entry) => entry.id)).toEqual(["0.35.0"]);
    const fresh = firstRunProfile("de", {});
    expect(showWhatsNew(fresh, "0.36.0")).toBe(false);
    fresh.settings.onboarding = { setup: "done", seenVersion: "0.36.0" }; // as the setup ends (setupSteps.test.tsx)
    expect(showWhatsNew(fresh, "0.36.0")).toBe(false);
  });

  for (const language of ["de", "en"] as const)
    for (const [usage, devices] of [["panel", []], ["devices", [phone]], ["both", []], ["both", [phone]]] as [Usage, RemoteDeviceInfo[]][])
      for (const [name, change] of usage === "devices" ? Object.entries(pages).slice(0, 1) : Object.entries(pages))
        it(`points at what is there and leaves the deck as it was (${language}, ${usage}, ${devices.length ? "a paired phone" : "no device"}, ${name})`, async () => {
          setLanguage(language);
          await start("0.36.0", { usage, devices, change });
          const before = deck(), has = (step: TourStep) => step === shortcuts || step === mixer ? name.startsWith("the cards") || (step === mixer && name.startsWith("only a shortcuts card")) : !step.fallbackText || devices.length > 0;
          await press(document.querySelector(".hint-card")!, t("Neuheiten zeigen"));
          await follow(stepsFor("0.36.0", usage), (step, card) => {
            expect(there(step.target), `${step.title}: ${step.target}`).toBe(has(step));
            if (!has(step)) expect(there(step.fallback), `${step.title}: ${step.fallback}`).toBe(true);
            expect(card.querySelector("p")!.textContent).toBe(has(step) ? step.text : step.fallbackText);
          });
          expect(deck()).toEqual(before);
          expect(fakeDeck.profile.settings.onboarding).toMatchObject({ seenVersion: "0.36.0", toursOffered: expect.arrayContaining(["0.36.0"]) as string[] });
        });

  it("points at the button of the menu bar it means, wherever that stands", async () => {
    const pointed = async (dockItems: Profile["settings"]["dockItems"]) => {
      await start("0.36.0", { change: (p) => { p.layouts.standard[0].widgets.splice(3); p.settings.dockItems = dockItems; } });
      const names = [shortcuts, mixer].map((step) => [...document.querySelectorAll(localSelector(step.fallback!))].map((button) => button.getAttribute("aria-label")));
      cleanup();
      return names;
    };
    expect(await pointed(["settings", "audio", "views"])).toEqual([["Einstellungen"], ["Mixer"]]);
    expect(await pointed(["views", "settings"])).toEqual([["Einstellungen"], ["Einstellungen"]]);
  });

  it("finds every place again on the way back, and goes on from there", async () => {
    await start("0.36.0", { usage: "both", devices: [phone], change: pages["the cards on another page"] });
    await press(document.querySelector(".hint-card")!, t("Neuheiten zeigen"));
    const steps = stepsFor("0.36.0", "both"), way = [0, 1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1, 0, 1, 2];
    for (const [i, at] of way.entries()) {
      await stepShown();
      expect([titleNow(), there(steps[at].target)], `stop ${i + 1}`).toEqual([steps[at].title, true]);
      expect(!!document.querySelector(".edit-bar"), `stop ${i + 1}: the editor`).toBe(at === 0);
      if (i + 1 < way.length) await press(cardOf(), way[i + 1] > at ? t("Weiter") : t("Zurück"));
    }
  });

  it("left in the middle, with Escape, „Später weiter“ or the cross, the deck is as it was, also on another page", async () => {
    const leaving = { Escape: () => act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); }),
      later: () => press(cardOf(), t("Später weiter")), cross: () => press(cardOf(), t("Tour beenden")) };
    for (const [index, leave] of [0, 1, 2, 3, 4, 5, 6].map((step) => [step, Object.values(leaving)[step % 3]] as const)) {
      await start("0.36.0", { usage: "both", devices: [phone], change: pages["the cards on another page"] });
      await pageTo(1);
      const before = deck();
      expect(before.dot).toBe(1);
      await press(document.querySelector(".hint-card")!, t("Neuheiten zeigen"));
      for (let step = 0; step < index; step++) { await stepShown(); await press(cardOf(), t("Weiter")); }
      await stepShown();
      expect(titleNow()).toBe(news[index].title);
      await leave();
      await stepShown();
      expect(document.querySelector(".tour")).toBeNull();
      expect(deck(), `left at step ${index + 1}`).toEqual(before);
      cleanup();
    }
  });

  it("closes the mixer's list of apps with its step, when it goes on and when it ends", async () => {
    for (const way of ["Weiter", "Tour beenden"]) {
      await start("0.36.0");
      const before = deck();
      await press(document.querySelector(".hint-card")!, t("Neuheiten zeigen"));
      for (let i = 0; i < 2; i++) { await stepShown(); await press(cardOf(), t("Weiter")); }
      await stepShown();
      await press(document.querySelector(".dashboard")!, t("Apps im Mixer wählen"));
      await stepShown();
      expect(document.querySelector(".mixer-apps-panel"), "it is open").not.toBeNull();
      await press(cardOf(), t(way));
      await stepShown();
      expect(document.querySelector(".mixer-apps-panel"), way).toBeNull();
      if (way === "Tour beenden") expect(deck()).toEqual(before);
      cleanup();
    }
  });

  for (const language of ["de", "en"] as const)
    it(`the way of step 2 leads into the editor: the tour steps aside, and is back at the same step (${language})`, async () => {
      setLanguage(language);
      await start("0.36.0");
      const before = deck();
      await press(document.querySelector(".hint-card")!, t("Neuheiten zeigen"));
      await stepShown();
      await press(cardOf(), t("Weiter"));
      await stepShown();
      // As the card says: hold the card, then the entry it names.
      const card = document.querySelector(localSelector(shortcuts.target!))!, named = /[„“]([^“”]+)[“”]/.exec(shortcuts.text)![1];
      await act(async () => { card.querySelector(".widget")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0 })); });
      await later(650);
      await loaded();
      await act(async () => { card.querySelector(".widget")!.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0 })); });
      await press(document.querySelector(".card-menu")!, named);
      await stepShown();
      expect(document.querySelector('.we-layer[data-kind="shortcuts"], .we-layer')).not.toBeNull();
      expect(document.querySelector(".tour"), "the editor has the window").toBeNull();
      // Escape is the editor's: it does not end the tour behind it.
      await act(async () => { document.querySelector(".we-layer")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
      await stepShown();
      expect(document.querySelector(".we-layer")).toBeNull();
      expect(titleNow()).toBe(shortcuts.title);
      await press(cardOf(), t("Tour beenden"));
      await stepShown();
      expect(deck()).toEqual(before);
    });

  it("where a long press is taken, the way the card says works: settings, layout, pencil, and back to the same step", async () => {
    await start("0.36.0", { change: pages["only a shortcuts card whose long press is taken"] });
    const before = deck(), away = () => expect(document.querySelector(".tour"), "the window is theirs").toBeNull();
    await press(document.querySelector(".hint-card")!, t("Neuheiten zeigen"));
    await stepShown();
    await press(cardOf(), t("Weiter"));
    await stepShown();
    expect(cardOf().querySelector("p")!.textContent).toBe(shortcuts.fallbackText);
    await act(async () => { document.querySelector<HTMLElement>(localSelector(shortcuts.fallback!))!.click(); });
    await stepShown();
    away();
    await press(document.querySelector('[role="dialog"]')!, t("Layout anpassen"));
    await stepShown();
    away();
    await act(async () => { document.querySelector<HTMLElement>('[data-widget-kind="shortcuts"] .card-pencil')!.click(); });
    await stepShown();
    expect(document.querySelector(".we-layer")).not.toBeNull();
    away();
    await press(document.querySelector(".we-layer")!, t("Fertig"));
    await stepShown();
    away(); // still arranging
    await press(document.querySelector('[data-tour="dock"]')!, t("Fertig"));
    await stepShown();
    expect(titleNow()).toBe(shortcuts.title);
    await press(cardOf(), t("Tour beenden"));
    await stepShown();
    expect(deck()).toEqual(before);
  });

  it("steps aside for the large mixer and a card's settings, never for a window a step opens itself", async () => {
    await start("0.36.0", { change: pages["neither card"] });
    await press(document.querySelector(".hint-card")!, t("Neuheiten zeigen"));
    for (let i = 0; i < 2; i++) { await stepShown(); await press(cardOf(), t("Weiter")); }
    await stepShown();
    await act(async () => { document.querySelector<HTMLElement>(localSelector(mixer.fallback!))!.click(); });
    await stepShown();
    expect(document.querySelector(".tour")).toBeNull();
    await press(document.querySelector('[role="dialog"]')!, t("Schließen"));
    await stepShown();
    expect(titleNow()).toBe(mixer.title);
    // On into the settings and back: the tour is there at every moment, no frame without its shade.
    for (const way of [t("Weiter"), t("Zurück")]) {
      let gone = false;
      const watch = new MutationObserver(() => { gone ||= !document.querySelector(".tour"); });
      watch.observe(document.body, { childList: true, subtree: true });
      await press(cardOf(), way);
      await stepShown();
      watch.disconnect();
      expect([way, gone, titleNow()]).toEqual([way, false, way === t("Weiter") ? capture.title : mixer.title]);
    }
  });

  it("steps aside for the library as well, and Weiter goes on as before", async () => {
    await start("0.36.0");
    await press(document.querySelector(".hint-card")!, t("Neuheiten zeigen"));
    await stepShown();
    await act(async () => { document.querySelector<HTMLElement>(widgets.target!)!.click(); });
    await stepShown();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(document.querySelector(".tour")).toBeNull();
    await press(document.querySelector('[role="dialog"]')!, t("Schließen"));
    await stepShown();
    expect(titleNow()).toBe(widgets.title);
    await press(cardOf(), t("Weiter"));
    await stepShown();
    expect(titleNow()).toBe(shortcuts.title);
  });

  it("brings back the view it was started from", async () => {
    await start("0.36.0", { change: pages["the cards on another page"] });
    await press(document.querySelector('[data-tour="dock"]')!, t("Ansichten"));
    await stepShown();
    await press(document.querySelector(".view-choices")!, t("Medien"));
    await stepShown();
    const before = deck();
    expect(before.view).toBe("media");
    await press(document.querySelector(".hint-card")!, t("Neuheiten zeigen"));
    await follow(stepsFor("0.36.0", "panel"), (step) => { if (step.enter === "start") expect(deck().view).toBe("standard"); });
    expect(deck()).toEqual(before);
  });
});
