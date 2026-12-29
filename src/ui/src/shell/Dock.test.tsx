// Component tests (happy-dom, no host) for the menu bar: its entries with badges, PC actions that ask first, and the
// layout editor's tools (undo, discard with a second tap, pages, done). DeckContext is a fake. Entries are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import type { CaptureState } from "../capture/captureTypes";
import { openSettingsEvent } from "../IntegrationGuide";
import { defaultProfile } from "../profile";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, queryByRole, render, settle } from "../test/dom";
import type { Panel } from "./panels";
import { Dock } from "./Dock";

function props(over: Partial<Parameters<typeof Dock>[0]> = {}) {
  return {
    editing: false, panel: null as Panel, onPanel: vi.fn<(panel: Panel) => void>(), onDone: vi.fn(), pageCount: 1,
    onAddPage: vi.fn(), onRemovePage: vi.fn(), confirmRemove: false, session: { changed: false, discard: vi.fn() },
    onPower: vi.fn(), pending: 0, ...over,
  };
}
beforeEach(() => {
  const profile = defaultProfile();
  profile.settings.dockItems = ["views", "agents", "notifications", "settings", "lock"];
  fakeDeck.reset({ profile });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("Dock: menu bar", () => {
  it("names every entry, marks the open dialog and opens dialogs", async () => {
    const p = props({ panel: "views" });
    await render(<Dock {...p} />);
    const dock = getByRole("navigation", "Hauptaktionen");
    for (const button of dock.querySelectorAll("button")) expect(button.getAttribute("aria-label")).toBeTruthy();
    expect(getByRole("button", "Ansichten", dock).getAttribute("aria-expanded")).toBe("true");
    expect(getByRole("button", "Einstellungen", dock).getAttribute("aria-expanded")).toBe("false");
    await click(getByRole("button", "Einstellungen", dock));
    expect(p.onPanel).toHaveBeenCalledWith("settings");
  });

  it("asks first for PC actions instead of opening a dialog", async () => {
    const p = props();
    await render(<Dock {...p} />);
    const lock = getByRole("button", "Sperren");
    expect(lock.getAttribute("aria-expanded")).toBeNull();
    await click(lock);
    expect(p.onPower).toHaveBeenCalledWith("lock");
    expect(p.onPanel).not.toHaveBeenCalled();
  });

  it("shows waiting approvals and a failed save", async () => {
    await render(<Dock {...props({ pending: 2 })} />);
    expect(getByRole("button", "KI-Center").textContent).toContain("2");
    expect(queryByRole("status", "Nicht gespeichert")).toBeNull();
    await act(async () => fakeDeck.setSaving("Nicht gespeichert"));
    expect(getByRole("status", "Nicht gespeichert", getByRole("button", "Einstellungen"))).toBeTruthy();
  });
});

/** While the last seconds are being kept, everybody at the deck can see it, whatever page is shown (capture-design, review of 0.36). */
describe("Dock: the sign for clips", () => {
  const replay = async (more: Partial<CaptureState["replay"]> = {}) => { await act(async () => fakeDeck.actions.patchSnapshot({ capture: { shots: "ok", clips: "ok", screens: [], missing: [], game: false, busy: null, result: null, waiting: null, last: null, since: 0, count: 0,
    replay: { mode: "games", asked: true, state: "waiting", holds: 30, memory: 200, ...more } } as CaptureState })); await settle(); };
  const sign = () => queryByRole("button", "Die letzten Sekunden werden bereitgehalten. Zu den Einstellungen „Aufnahme“");
  const lane = () => document.querySelector(".deck-dock")!.classList.contains("clips-on");

  it("is there exactly while seconds are kept, and leads to the switch", async () => {
    const opened: string[] = [], listen = (event: Event) => opened.push((event as CustomEvent<string>).detail);
    window.addEventListener(openSettingsEvent, listen);
    await render(<Dock {...props()} />);
    expect([sign(), lane()]).toEqual([null, false]);
    for (const [state, reason, kept] of [["waiting", undefined, false], ["starting", undefined, false], ["running", undefined, true], ["held", undefined, true], ["failed", "noPicture", true], ["failed", "driver", false], ["paused", "battery", false]] as const) {
      await replay({ state, reason });
      // Its place stays while clips are switched on, so nothing in the bar moves when it comes and goes.
      expect([state, reason, !!sign(), lane()]).toEqual([state, reason, kept, true]);
    }
    await replay({ state: "running" });
    await click(sign()!);
    expect(opened).toEqual(["capture"]);
    expect(sign()!.textContent).toBe(""); // only a symbol: no word that could push another one
    await replay({ mode: "off", state: "off" });
    expect([sign(), lane()]).toEqual([null, false]);
    await replay({ state: "off", holds: 0 }); // switched on, but nothing needs seconds
    expect([sign(), lane()]).toEqual([null, false]);
    window.removeEventListener(openSettingsEvent, listen);
  });

  it("stays while the layout is edited", async () => {
    await render(<Dock {...props({ editing: true })} />);
    await replay({ mode: "always", state: "running" });
    expect(sign()).not.toBeNull();
  });
});

describe("Dock: layout editor", () => {
  it("says at the left what is edited and that it is saved, and says it when saving fails", async () => {
    await render(<Dock {...props({ editing: true, editTitle: "PC-Layout anpassen" })} />);
    await act(async () => fakeDeck.setSaving("Gespeichert"));
    const title = getByRole("navigation", "Hauptaktionen").querySelector(".edit-title")!;
    expect(title.querySelector("strong")!.textContent).toBe("PC-Layout anpassen");
    expect(title.querySelector(".save-status")!.textContent).toBe("Gespeichert");
    await act(async () => fakeDeck.setSaving("Nicht gespeichert"));
    expect(title.querySelector(".save-status.error")!.textContent).toBe("Nicht gespeichert");
    cleanup();
    await render(<Dock {...props({ editing: true })} />);
    expect(document.querySelector(".edit-title strong")!.textContent).toBe("Layout anpassen");
    cleanup();
    await render(<Dock {...props()} />);
    expect(document.querySelector(".edit-title")).toBeNull();
  });

  it("names every button in words, the one that deletes with what it deletes", async () => {
    await render(<Dock {...props({ editing: true, pageCount: 2 })} />);
    const buttons = [...getByRole("navigation", "Hauptaktionen").querySelectorAll("button")];
    expect(buttons.map((button) => button.querySelector("span")!.textContent)).toEqual(["Rückgängig", "Wiederholen", "Verwerfen", "Widget", "Seite", "Seite löschen", "Fertig"]);
    // Undo, redo and discard may lose their names first (dockFit.ts).
    expect(buttons.map((button) => button.classList.contains("edit-minor"))).toEqual([true, true, true, false, false, false, false]);
  });

  it("offers undo and redo only when there is something to undo or redo", async () => {
    await render(<Dock {...props({ editing: true })} />);
    expect((getByRole("button", "Rückgängig") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => fakeDeck.actions.update((p) => { p.settings.dnd = !p.settings.dnd; }));
    const undo = getByRole("button", "Rückgängig") as HTMLButtonElement;
    expect(undo.disabled).toBe(false);
    await click(undo);
    expect(fakeDeck.actions.undo).toHaveBeenCalled();
    expect((getByRole("button", "Wiederholen") as HTMLButtonElement).disabled).toBe(false);
  });

  it("discards the session only at a second tap within 3.5 s", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const p = props({ editing: true, session: { changed: true, discard: vi.fn() } });
    await render(<Dock {...p} />);
    await click(getByRole("button", "Alle Änderungen dieser Bearbeitung verwerfen"));
    expect(p.session.discard).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(3500); });
    await click(getByRole("button", "Alle Änderungen dieser Bearbeitung verwerfen"));
    await click(getByRole("button", "Alle Änderungen wirklich verwerfen"));
    expect(p.session.discard).toHaveBeenCalledTimes(1);
  });

  it("adds pages up to twelve, removes one only while there are two, and finishes", async () => {
    const p = props({ editing: true, pageCount: 12, confirmRemove: true });
    await render(<Dock {...p} />);
    expect((getByRole("button", "Seite hinzufügen") as HTMLButtonElement).disabled).toBe(true);
    await click(getByRole("button", "Seite wirklich löschen"));
    expect(p.onRemovePage).toHaveBeenCalled();
    await click(getByRole("button", "Fertig"));
    expect(p.onDone).toHaveBeenCalled();
    await render(<Dock {...props({ editing: true, pageCount: 1 })} />);
    expect(queryByRole("button", "Seite löschen")).toBeNull();
    expect((getByRole("button", "Seite hinzufügen") as HTMLButtonElement).disabled).toBe(false);
  });
});
