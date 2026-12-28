// Component test (happy-dom, no host): sharing in the widget builder. Export writes shortened web links into the file
// and says so; import shows a preview of everything the file reads and does before it is loaded, and refuses a
// dangerous file with the reason. The host's file dialogs are replaced by the fake run().
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile, Snapshot } from "./types";
import type { CustomWidget } from "./custom";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useHistory: () => ({ past: [], present: value().profile, future: [] }),
    useSaving: () => "",
    useDeckStatus: () => ({ ready: true, connected: true, version: "", app: null, loadError: "", initError: "" }),
    useInbox: () => ({ requests: [], notifications: [] }),
    useToastState: () => ({ message: "", messageAction: null, toasts: [] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
    useSnapshotStore: () => ({ get: () => value().snapshot, subscribe: () => () => undefined, set: () => undefined }),
  };
});

import { defaultProfile } from "./profile";
import { CustomWidgetEditor } from "./CustomWidget";

const draft = (): CustomWidget => ({ layout: "row", blocks: [
  { id: "b1", type: "button", label: "Status", action: { kind: "url", url: "https://user:pw@example.com/status?token=abc#top" } },
] });
const file = { name: "Wohnzimmer", custom: { layout: "row", blocks: [
  { id: "f1", type: "toggle", label: "Licht", source: { kind: "ha", entity: "light.living_room" }, action: { kind: "ha", entity: "light.living_room" } },
  { id: "f2", type: "button", label: "Aus", action: { kind: "power", action: "shutdown" }, longAction: { kind: "shortcut", id: "s-foreign" } },
] } };

let container: HTMLDivElement;
let root: Root;
let imported: unknown;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  imported = file;
  deck.value = {
    profile: defaultProfile(),
    snapshot: { sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet", codex: { status: "", sessions: [] }, claude: { status: "", sessions: [] } },
    run: vi.fn(async (method: string) => method === "json.import" ? { file: 1, data: structuredClone(imported) } : method === "json.export" ? true : undefined),
    update: vi.fn(), toast: vi.fn(),
  };
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
async function render() {
  await act(async () => { root.render(<CustomWidgetEditor initial={draft()} onSave={vi.fn()} onClose={vi.fn()} />); });
}
const page = () => document.body.textContent ?? "";
const button = (text: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === text)!;
async function click(text: string) {
  await act(async () => { button(text).click(); await Promise.resolve(); });
}

describe("sharing a built widget", () => {
  it("says before exporting that links are shortened and writes them without query, fragment and sign-in data", async () => {
    await render();
    expect(page()).toContain("Beim Exportieren werden Webadressen gekürzt");
    await click("Exportieren");
    expect(deck.value.run).toHaveBeenCalledWith("json.export", { kind: "widget", name: "Widget", data: { name: "Widget", custom: { layout: "row", blocks: [
      { id: "b1", type: "button", label: "Status", action: { kind: "url", url: "https://example.com/status" } },
    ] } } });
    expect(deck.value.toast).toHaveBeenCalledWith("Exportiert. Webadressen gekürzt: 1 (ohne Parameter, Anker und Anmeldedaten).");
  });

  it("shows what an imported widget reads and does, and loads it only after confirming", async () => {
    await render();
    await click("Importieren");
    expect(page()).toContain("Widget „Wohnzimmer“ importieren?");
    expect(page()).toContain("Home Assistant: light.living_room");
    expect(page()).toContain("Home Assistant schalten: light.living_room");
    expect(page()).toContain("PC-Aktion: Herunterfahren");
    expect(page()).toContain("Shortcut fehlt auf diesem PC, der Knopf tut nichts.");
    expect(deck.value.toast).not.toHaveBeenCalled();
    // The confirm button arms after a moment, so a double tap on "Importieren" cannot load the file.
    await click("In den Baukasten laden");
    expect(page()).toContain("Widget „Wohnzimmer“ importieren?");
    await act(async () => { await new Promise((done) => setTimeout(done, 950)); });
    await click("In den Baukasten laden");
    expect(page()).not.toContain("Widget „Wohnzimmer“ importieren?");
    expect(deck.value.toast).toHaveBeenCalledWith("„Wohnzimmer“ geladen. Aktionen der Bausteine vor dem Speichern prüfen.");
    expect(page()).toContain("Schalter · Licht");
  });

  it("refuses a dangerous file with the reason and shows no preview", async () => {
    imported = { name: "Bank", custom: { layout: "row", blocks: [{ id: "x", type: "button", label: "Konto", action: { kind: "url", url: "https://bank.example.com@example.org/login" } }] } };
    await render();
    await click("Importieren");
    expect(deck.value.toast).toHaveBeenCalledWith("Eine Webadresse der Vorlage enthält einen Namen oder ein Passwort vor dem Host. Sie wird nicht geladen.");
    expect(page()).not.toContain("importieren?");
  });
});
