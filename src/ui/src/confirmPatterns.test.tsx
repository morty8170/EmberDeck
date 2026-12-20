// Component tests (happy-dom, no host): one rule for deleting (DESIGN_SYSTEM.md, "Bestätigungen"). What cannot be
// taken back (a saved key, all notifications, resets) asks in a ConfirmDialog first; what can (one notification, a
// template, an own theme) goes at once and the message offers Undo. useDeck is replaced; fixtures are invented.
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Notification, Profile, Snapshot } from "./types";
import type { ToastAction } from "./toastQueue";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useInbox: () => deck.value as { notifications: Notification[]; requests: unknown[] },
    useDeckStatus: () => ({ ready: true, connected: true, version: "", app: { canUninstall: true }, loadError: "", initError: "" }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
  };
});

import { defaultProfile } from "./profile";
import { SavedSecret } from "./ServiceStatus";
import { NotificationCenterDialog } from "./AgentDialogs";
import { WidgetLibrary } from "./dialogs/WidgetLibrary";
import { HelpPanel } from "./onboarding/HelpPanel";
import { sampleCustom } from "./custom";
import { ThemeSettings } from "./ThemeSettings";

const snapshot = (): Snapshot => ({
  sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet",
  codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] },
});
const notes = (): Notification[] => ["Erste", "Zweite"].map((title, i) => ({
  id: `n${i}`, source: "Hardware", title, message: "Testmeldung", priority: "normal", time: "2026-12-12T08:00:00Z", read: false,
}));

let container: HTMLDivElement;
let root: Root;
let toasts: [string, ToastAction | undefined][];
let run: ReturnType<typeof vi.fn>;
let updates: ((p: Profile) => void)[];
function setDeck(profile = defaultProfile(), notifications: Notification[] = []) {
  toasts = []; updates = [];
  run = vi.fn(async () => undefined);
  deck.value = { profile, snapshot: snapshot(), notifications, requests: [], run, replace: vi.fn(() => true), undo: vi.fn(),
    update: (fn: (p: Profile) => void) => { updates.push(fn); }, toast: (text: string, action?: ToastAction) => { toasts.push([text, action]); } };
}
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  setDeck();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  vi.useRealTimers();
});
async function render(node: ReactNode) {
  await act(async () => { root.render(<StrictMode>{node}</StrictMode>); });
}
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent?.trim()) === name)!;
const click = async (element: Element) => { await act(async () => { (element as HTMLElement).click(); }); };
const dialogTitles = () => [...document.querySelectorAll('[role="dialog"] h2')].map((h) => h.textContent);
/** Past the moment in which a confirmation is not armed yet (ConfirmActions: 900 ms). */
const arm = () => act(async () => { vi.advanceTimersByTime(1000); });

describe("irreversible: asks first", () => {
  it("removing a saved key", async () => {
    const remove = vi.fn();
    await render(<SavedSecret label="GitHub-Token hinterlegt" onRemove={remove} confirmTitle="GitHub-Token entfernen?" />);
    await click(button("Entfernen"));
    expect(remove).not.toHaveBeenCalled();
    expect(dialogTitles()).toEqual(["GitHub-Token entfernen?"]);
    await click(button("Abbrechen"));
    expect(dialogTitles()).toEqual([]);
    expect(remove).not.toHaveBeenCalled();
    await click(button("Entfernen"));
    await arm();
    const confirm = [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === "Entfernen")!;
    await click(confirm);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("deleting all notifications", async () => {
    setDeck(defaultProfile(), notes());
    await render(<NotificationCenterDialog onClose={() => undefined} onRequest={() => undefined} />);
    await click(button("Alle löschen"));
    expect(run).not.toHaveBeenCalledWith("notifications.delete");
    expect(dialogTitles()).toContain("Alle Mitteilungen löschen?");
    await arm();
    const confirm = [...document.querySelectorAll('[role="dialog"] .power-confirm button')].find((b) => b.textContent === "Alle löschen")!;
    await click(confirm);
    expect(run).toHaveBeenCalledWith("notifications.delete");
  });

  it("resetting the design and removing EmberDeck ask in a window, not by a second tap", async () => {
    await render(<HelpPanel onRerunSetup={() => undefined} onStartTour={() => undefined} onOpenTab={() => undefined} />);
    await click(button("Design zurücksetzen"));
    expect(dialogTitles()).toContain("Design zurücksetzen?");
    expect(run).not.toHaveBeenCalledWith("profiles.create", expect.anything());
    await click(button("Abbrechen"));
    await click(button("EmberDeck vollständig entfernen"));
    expect(dialogTitles()).toContain("EmberDeck vollständig entfernen?");
    expect(run).not.toHaveBeenCalledWith("app.uninstall", expect.anything());
  });
});

describe("reversible: goes at once, Undo brings it back", () => {
  it("one notification: hidden at once, deleted on the host only when the undo time is over", async () => {
    setDeck(defaultProfile(), notes());
    await render(<NotificationCenterDialog onClose={() => undefined} onRequest={() => undefined} />);
    const titles = () => [...document.querySelectorAll(".notification-card strong")].map((s) => s.textContent);
    await click(button("Erste löschen"));
    expect(titles()).toEqual(["Zweite"]);
    expect(run).not.toHaveBeenCalledWith("notifications.delete", { id: "n0" });
    const [text, action] = toasts.at(-1)!;
    expect(text).toBe("Mitteilung gelöscht.");
    expect(action?.label).toBe("Rückgängig");
    await act(async () => { action!.run(); });
    expect(titles()).toEqual(["Erste", "Zweite"]);
    await act(async () => { vi.advanceTimersByTime(20_000); });
    expect(run).not.toHaveBeenCalledWith("notifications.delete", { id: "n0" });
    // Without Undo the host deletes it once the time is up.
    await click(button("Zweite löschen"));
    await act(async () => { vi.advanceTimersByTime(20_000); });
    expect(run).toHaveBeenCalledWith("notifications.delete", { id: "n1" });
  });

  it("an own theme, also for the views that used it", async () => {
    const profile = defaultProfile();
    type Theme = NonNullable<Profile["settings"]["themes"]>[number];
    profile.settings.themes = [{ id: "th1", name: "Abendrot", values: {} as Theme["values"] }, { id: "th2", name: "Morgen", values: {} as Theme["values"] }];
    profile.settings.modeThemes = { gaming: "th1" };
    setDeck(profile);
    await render(<ThemeSettings mode="standard" />);
    await click(button("Abendrot löschen"));
    expect(dialogTitles()).toEqual([]);
    const state = structuredClone(profile);
    updates.at(-1)!(state);
    expect(state.settings.themes!.map((x) => x.id)).toEqual(["th2"]);
    expect(state.settings.modeThemes?.gaming).toBeUndefined();
    const [text, action] = toasts.at(-1)!;
    expect([text, action?.label]).toEqual(["Theme „Abendrot“ gelöscht.", "Rückgängig"]);
    action!.run();
    updates.at(-1)!(state);
    expect(state.settings.themes!.map((x) => x.id)).toEqual(["th1", "th2"]);
    expect(state.settings.modeThemes?.gaming).toBe("th1");
  });

  it("a template from the widget builder", async () => {
    const profile = defaultProfile();
    profile.settings.widgetTemplates = [{ id: "t1", name: "Erste Vorlage", custom: sampleCustom() }, { id: "t2", name: "Zweite Vorlage", custom: sampleCustom() }];
    setDeck(profile);
    await render(<WidgetLibrary mode="standard" pageId={profile.layouts.standard[0].id} onClose={() => undefined} />);
    await click(button("Vorlage Erste Vorlage löschen"));
    expect(dialogTitles().filter((t) => t !== "Dein Dashboard erweitern")).toEqual([]);
    const state = structuredClone(profile);
    updates.at(-1)!(state);
    expect(state.settings.widgetTemplates!.map((x) => x.id)).toEqual(["t2"]);
    const [text, action] = toasts.at(-1)!;
    expect(text).toBe("Vorlage „Erste Vorlage“ gelöscht.");
    action!.run();
    updates.at(-1)!(state);
    expect(state.settings.widgetTemplates!.map((x) => x.id)).toEqual(["t1", "t2"]);
  });
});
