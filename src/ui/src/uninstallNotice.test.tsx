// Component test (happy-dom, no host): "EmberDeck vollständig entfernen" starts Inno's uninstaller silently, so its final
// message about what stays never appears. The confirmation in the app names the PawnIO driver and the FPS group with
// the way to remove them, before anything is started. useDeck is replaced; fixtures are invented.
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile, Snapshot } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useInbox: () => ({ notifications: [], requests: [] }),
    useDeckStatus: () => ({ ready: true, connected: true, version: "", app: { canUninstall: true }, loadError: "", initError: "" }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
  };
});

import { defaultProfile } from "./profile";
import { HelpPanel } from "./onboarding/HelpPanel";

let container: HTMLDivElement;
let root: Root;
let run: ReturnType<typeof vi.fn>;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  run = vi.fn(async () => undefined);
  const snapshot: Snapshot = { sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet",
    codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] } };
  deck.value = { profile: defaultProfile(), snapshot, run, replace: vi.fn(() => true), undo: vi.fn(), update: vi.fn(), toast: vi.fn() };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

describe("removing EmberDeck from the app", () => {
  it("names what stays on purpose and how to remove it, with and without deleting the data", async () => {
    await act(async () => { root.render(<StrictMode><HelpPanel onRerunSetup={() => undefined} onStartTour={() => undefined} onOpenTab={() => undefined} /></StrictMode>); });
    const open = async () => {
      const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === "EmberDeck vollständig entfernen")!;
      await act(async () => { button.click(); });
      return document.querySelector('[role="dialog"]')?.textContent ?? "";
    };
    const cancel = async () => {
      const button = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) => b.textContent === "Abbrechen")!;
      await act(async () => { button.click(); });
    };
    let text = await open();
    expect(text).toContain("Einstellungen und Dashboards bleiben im Datenordner erhalten.");
    expect(text).toContain("PawnIO");
    expect(text).toContain("Einstellungen → Apps");
    expect(text).toContain("„Leistungsprotokollbenutzer“");
    expect(text).toContain("Computerverwaltung → Lokale Benutzer und Gruppen");
    expect(text).toContain("Screenshots und Clips bleiben in ihren Ordnern.");
    await cancel();
    const box = [...document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find((b) => b.parentElement?.textContent?.includes("gespeicherte Zugangsdaten löschen"))!;
    await act(async () => { box.click(); });
    text = await open();
    expect(text).toContain("Auch Einstellungen, Dashboards und gespeicherte Zugangsdaten werden gelöscht.");
    expect(text).toContain("PawnIO");
    expect(run).not.toHaveBeenCalledWith("app.uninstall", expect.anything());
  });
});
