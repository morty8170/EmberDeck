// The Standby view in the app (0.34, happy-dom, no host): "Klassisch" is one huge thing on black, whatever the theme, and leads
// back to the view and page of before; a template shows its page in the fine grid with its own background and the slow drift, and normal use
// never moves a widget; "Anpassen" opens the editor on the Standby page only (no page buttons), and leaving it without a
// change (also after "Verwerfen") brings the fixed view back, while a change keeps the page as "custom". The DeckContext
// hooks read a fake whose profile really changes. Fixtures are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks, useInbox: () => inbox }));
// The decoration clock steps real CSS animations, which happy-dom does not have.
vi.mock("../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, queryByRole, render, settle } from "../test/dom";
import type { PendingRequest } from "../types";
const inbox = vi.hoisted(() => ({ requests: [] as unknown[], notifications: [] }));
import App from "../App";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import type { Profile } from "../types";
import { editStandbyEvent } from "./standbyDesign";
import { applyStandbyTemplate } from "./standbyTemplates";

// happy-dom's inline style cannot be iterated (App clears old theme variables that way).
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

function profileWith(change: (p: Profile) => void = () => undefined) {
  const p = defaultProfile();
  p.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true }, seenVersion: "0.0.0-test" };
  p.settings.autoMode = false;
  change(p);
  return p;
}
const snapshot = { ...emptySnapshot, haStatus: "Nicht eingerichtet" };
beforeEach(() => { inbox.requests = []; fakeDeck.reset({ profile: profileWith(), snapshot }); });
afterEach(() => { cleanup(); });

async function showView(name: string) {
  await click(getByRole("button", "Ansichten"));
  await click([...document.querySelectorAll<HTMLButtonElement>(".view-choices button")].find((b) => b.textContent === name)!);
  await settle();
}
const showStandby = () => showView("Standby");
const viewNow = () => document.querySelector(".workspace")!.getAttribute("data-view");
const askEditor = async () => { await act(async () => { window.dispatchEvent(new CustomEvent(editStandbyEvent)); }); await settle(); };
const wallpaper = () => document.querySelector(".dashboard-wallpaper")!;

describe("the Standby view", () => {
  it("is one huge thing on black with Klassisch, also with a light theme: no grid, nothing of the theme, no question", async () => {
    fakeDeck.reset({ profile: profileWith((p) => { p.settings.decor = { scheme: "light", mascot: true, particles: "snow" }; }), snapshot });
    await render(<App />);
    await showStandby();
    expect(viewNow()).toBe("standby");
    expect(document.querySelector(".one-thing .ot-clock")).not.toBeNull();
    expect(document.querySelector(".grid-stack")).toBeNull();
    expect(document.querySelector(".standby-backdrop")?.getAttribute("data-bg")).toBe("black");
    expect(wallpaper().classList.contains("standby-covered")).toBe(true);
    expect(document.querySelector(".app")!.getAttribute("data-scheme")).toBe("dark");
    expect(document.querySelector(".theme-front")!.childElementCount).toBe(0);
    expect(document.querySelector(".workspace")!.hasAttribute("data-quiet")).toBe(true);
    // The pixel shift stays; the slow drift only when it was chosen.
    expect(document.querySelector<HTMLElement>(".workspace")!.style.getPropertyValue("--shift-x")).toMatch(/^-?\d+px$/);
    expect(document.querySelector(".standby-stage")!.hasAttribute("data-drift")).toBe(false);
    expect(fakeDeck.actions.update).not.toHaveBeenCalled();
  });

  it.each([["classic"], ["infoWall"]] as const)("says a new message in its own line with %s: no banner over the clock, neither when Standby begins nor afterwards", async (template) => {
    fakeDeck.reset({ profile: profileWith((p) => { if (template !== "classic") applyStandbyTemplate(p, template, { weather: true, calendar: true }); }), snapshot });
    const note = (id: string) => ({ id, source: "Home Assistant", title: `Meldung ${id}`, message: "Text", priority: "normal", time: new Date().toISOString(), read: false });
    const banner = () => document.querySelector(".notification-banner strong")?.textContent ?? null, line = () => document.querySelector(".ot-row[data-fresh]")?.textContent ?? null;
    inbox.notifications = [] as never[];
    await render(<App />);
    inbox.notifications = [note("a")] as never[];
    await render(<App />);
    expect(banner()).toBe("Meldung a");
    await showStandby();
    expect([banner(), line()]).toEqual([null, "Meldung a Text"]);
    inbox.notifications = [note("b"), note("a")] as never[];
    await render(<App />);
    await settle();
    expect([banner(), line()]).toEqual([null, "Meldung b Text"]);
    await showView("Start");
    expect(banner()).toBeNull();
    inbox.notifications = [note("c"), note("b"), note("a")] as never[];
    await render(<App />);
    expect(banner()).toBe("Meldung c");
    inbox.notifications = [] as never[];
  });

  it("leads back to the view shown before, and on Start to its page", async () => {
    fakeDeck.reset({ profile: profileWith((p) => { p.layouts.standard = ["one", "two", "three"].map((id) => ({ id, name: id, widgets: id === "three" ? [{ id: "cal", kind: "calendar", x: 0, y: 0, w: 4, h: 3, config: {} }] : [] })); }), snapshot });
    await render(<App />);
    await showView("Development");
    await showStandby();
    await click(getByRole("button", "Zurück zu Development"));
    expect(viewNow()).toBe("development");
    await showView("Start");
    const page = () => document.querySelector(".page-dots [aria-current=page]")?.getAttribute("aria-label");
    await click(getByRole("button", "Seite 2: two"));
    expect(page()).toBe("Seite 2: two");
    await showStandby();
    await click(getByRole("button", "Zurück zu Start"));
    await settle();
    expect([viewNow(), page()]).toEqual(["standard", "Seite 2: two"]);
    // Straight into Standby, as after a start: the overview.
    cleanup();
    await render(<App />);
    await showStandby();
    expect(getByRole("button", "Zurück zu Start")).toBeTruthy();
  });

  it("names an open request instead of putting a bright dialog over the black page, and opens it at a tap or once Standby ends", async () => {
    await render(<App />);
    await showStandby();
    const request = { key: "k", agent: "Claude Code", connectionId: "c", sessionId: "s", project: "demo", method: "PermissionRequest", payload: { tool_name: "Bash", tool_input: { command: "npm test" } }, choices: ["accept", "decline"], createdAt: new Date().toISOString(), stale: false } satisfies PendingRequest;
    inbox.requests = [request];
    await render(<App />);
    await settle();
    const dialog = () => document.querySelector("[role=dialog]")?.textContent?.includes("npm test") ?? false;
    expect([dialog(), document.querySelector(".pending-float"), document.querySelector(".ot-big")!.textContent]).toEqual([false, null, "Claude wartetFreigabe ansehen"]);
    await click(getByRole("button", "Freigabe ansehen"));
    await settle();
    expect(dialog()).toBe(true);
    // Another one, never opened: it comes as always when Standby is over.
    cleanup();
    inbox.requests = [];
    await render(<App />);
    await showStandby();
    inbox.requests = [{ ...request, key: "k2" }];
    await render(<App />);
    expect(dialog()).toBe(false);
    await click(getByRole("button", "Zurück zu Start"));
    await settle();
    expect(dialog()).toBe(true);
  });

  it("shows a template's page in the fine grid on its own background, drifting, and normal use moves nothing", async () => {
    fakeDeck.reset({ profile: profileWith((p) => applyStandbyTemplate(p, "minimalOled", { weather: false, calendar: false })), snapshot });
    await render(<App />);
    await showStandby();
    const grid = document.querySelector(".grid-stack")!;
    expect(grid.getAttribute("data-raster")).toBe("24x12");
    expect(grid.classList.contains("editing")).toBe(false);
    expect(document.querySelector(".one-thing")).toBeNull();
    expect(grid.querySelector('[data-widget-kind="clock"] .cf')?.getAttribute("role")).toBe("img");
    // No gear, no handle to drag outside the editor.
    expect(grid.querySelector(".widget-drag-handle button")).toBeNull();
    expect(document.querySelector(".standby-backdrop")?.getAttribute("data-bg")).toBe("black");
    expect(wallpaper().classList.contains("standby-covered")).toBe(true);
    const stage = document.querySelector<HTMLElement>(".standby-stage")!;
    expect(stage.hasAttribute("data-drift")).toBe(true);
    expect(stage.style.getPropertyValue("--drift-x")).toMatch(/^-?\d\.\d{3}$/);
    // The pixel shift of the whole dashboard stays.
    expect(document.querySelector<HTMLElement>(".workspace")!.style.getPropertyValue("--shift-x")).toMatch(/^-?\d+px$/);
    expect(fakeDeck.actions.update).not.toHaveBeenCalled();
  });

  it("gives the cards their calm surface on black and keeps the dark palette there, also with a light theme", async () => {
    fakeDeck.reset({ profile: profileWith((p) => { p.settings.decor = { scheme: "light" }; applyStandbyTemplate(p, "nightstand", { weather: true, calendar: true }); }), snapshot });
    await render(<App />);
    const app = () => document.querySelector(".app")!.getAttribute("data-scheme");
    expect(app()).toBe("light");
    await showStandby();
    expect(document.querySelector(".standby-stage")!.className).toBe("standby-stage own-bg bg-black");
    expect(app()).toBe("dark");
    expect(document.documentElement.dataset.scheme).toBe("dark");
    // Weather and appointments on their cards (no frameless style), the big clock without one.
    expect(document.querySelector('[data-widget-kind="weather"] .widget')!.hasAttribute("data-card")).toBe(false);
    expect(document.querySelector('[data-widget-kind="clock"] .widget')!.getAttribute("data-card")).toBe("clear");
    await showView("Start");
    expect(app()).toBe("light");
  });

  it("asks for photos on a photo background without any, with the way to choose them", async () => {
    fakeDeck.reset({ profile: profileWith((p) => applyStandbyTemplate(p, "photoFrame", { weather: false, calendar: false })), snapshot });
    await render(<App />);
    await showStandby();
    const hint = getByRole("note", /Noch keine Fotos für den Standby/);
    expect(getByRole("button", "Ordner wählen", hint)).toBeTruthy();
    expect(getByRole("button", "Bilder wählen", hint)).toBeTruthy();
  });

  it("runs nothing of its own outside Standby: the photos are read when it shows, and stop with it", async () => {
    const photos = { id: "0123456789abcdef", name: "Urlaub", kind: "folder" as const };
    fakeDeck.reset({ profile: profileWith((p) => { applyStandbyTemplate(p, "photoFrame", { weather: false, calendar: false }); p.settings.standby!.photoSource = photos; }), snapshot });
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "photos.list"
      ? { found: true, missing: 0, items: [{ url: "https://photos.emberdeck.local/a.jpg", name: "a", date: 0 }, { url: "https://photos.emberdeck.local/b.jpg", name: "b", date: 0 }] } : undefined);
    const reads = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "photos.list").length;
    await render(<App />);
    expect(document.querySelector(".standby-backdrop")).toBeNull();
    expect(document.querySelector(".standby-stage")).toBeNull();
    expect(reads()).toBe(0);
    await showStandby();
    expect(document.querySelector(".standby-backdrop .standby-photo")).not.toBeNull();
    // Once (twice in StrictMode's double effect), not per render.
    const shown = reads();
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThanOrEqual(2);
    await showView("Start");
    expect(document.querySelector(".standby-backdrop")).toBeNull();
    expect(reads()).toBe(shown);
  });

  it("keeps the end of OLED protection on a designed page without an OLED tile while it runs, beside the way back", async () => {
    fakeDeck.reset({ profile: profileWith((p) => applyStandbyTemplate(p, "nightstand", { weather: false, calendar: false })), snapshot: { ...snapshot, oledActive: true } });
    await render(<App />);
    await showStandby();
    expect(document.querySelector(".standby-foot")!.hasAttribute("data-shown")).toBe(true);
    expect(getByRole("button", "OLED-Schutz beenden")).toBeTruthy();
    expect(document.querySelector(".oled-banner")).toBeNull();
  });
});

describe("Anpassen of the Standby", () => {
  it("opens the editor on the Standby page from Klassisch, without page buttons, and gives the fixed view back unchanged", async () => {
    await render(<App />);
    await askEditor();
    const grid = document.querySelector(".grid-stack")!;
    expect(grid.classList.contains("editing")).toBe(true);
    expect(grid.getAttribute("data-raster")).toBe("24x12");
    expect(document.querySelector(".workspace")!.getAttribute("data-view")).toBe("standby");
    // Klassisch as widgets, still "classic" until something changes.
    expect(fakeDeck.profile.layouts.standby[0].widgets.map((w) => w.kind).sort()).toEqual(["calendar", "clock", "notifications", "oled", "weather"]);
    expect(fakeDeck.profile.settings.standby).toBeUndefined();
    expect(queryByRole("button", "Neue Seite")).toBeNull();
    expect(getByRole("button", "Widget hinzufügen")).toBeTruthy();
    // While editing: no shift and no night dimming, no drift.
    expect(document.querySelector<HTMLElement>(".workspace")!.style.getPropertyValue("--shift-x")).toBe("");
    expect(document.querySelector(".standby-foot")).toBeNull();
    await click(getByRole("button", "Fertig"));
    expect(document.querySelector(".one-thing")).not.toBeNull();
    expect(document.querySelector(".grid-stack")).toBeNull();
    expect(fakeDeck.profile.settings.standby).toBeUndefined();
  });

  it("keeps a changed page as custom, and Verwerfen brings back Klassisch", async () => {
    await render(<App />);
    await askEditor();
    // What a move in the editor writes (the page changed, the Standby marked custom by its target).
    await act(async () => fakeDeck.actions.update((p) => {
      p.layouts.standby[0].widgets = p.layouts.standby[0].widgets.filter((w) => w.kind !== "notifications");
      p.settings.standby = { template: "custom" };
    }));
    await click(getByRole("button", "Alle Änderungen dieser Bearbeitung verwerfen"));
    await click(getByRole("button", "Alle Änderungen wirklich verwerfen"));
    expect(fakeDeck.profile.layouts.standby[0].widgets.some((w) => w.kind === "notifications")).toBe(true);
    await click(getByRole("button", "Fertig"));
    expect(fakeDeck.profile.settings.standby?.template).toBe("classic");
    expect(document.querySelector(".one-thing")).not.toBeNull();
    // Again, and this time the change stays.
    await askEditor();
    await act(async () => fakeDeck.actions.update((p) => {
      p.layouts.standby[0].widgets = p.layouts.standby[0].widgets.filter((w) => w.kind !== "notifications");
      p.settings.standby = { template: "custom" };
    }));
    await click(getByRole("button", "Fertig"));
    expect(fakeDeck.profile.settings.standby?.template).toBe("custom");
    expect(document.querySelector(".grid-stack")?.classList.contains("editing")).toBe(false);
    expect(document.querySelectorAll(".grid-stack-item")).toHaveLength(4);
  });

  it("edits a template's page in place and the Start pages stay untouched", async () => {
    fakeDeck.reset({ profile: profileWith((p) => applyStandbyTemplate(p, "infoWall", { weather: false, calendar: false })), snapshot });
    const start = structuredClone(fakeDeck.profile.layouts.standard);
    await render(<App />);
    await askEditor();
    expect(document.querySelectorAll(".grid-stack-item")).toHaveLength(3);
    expect(getByRole("button", "Uhr & Datum einstellen")).toBeTruthy();
    await click(getByRole("button", "Fertig"));
    expect(fakeDeck.profile.layouts.standard).toEqual(start);
    expect(fakeDeck.profile.settings.standby?.template).toBe("infoWall");
  });
});
