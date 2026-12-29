// Component tests (happy-dom, no host) for the dialog routing: exactly the dialog `panel` names opens, closing reports
// back, and the view choice and the settings actions reach App. DeckContext is a fake. Profiles are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
// The settings measure their glass and step their decoration with real browser features happy-dom lacks.
vi.mock("../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));

import { defaultProfile } from "../profile";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, render } from "../test/dom";
import type { Mode } from "../types";
import { PanelDialogs } from "./PanelDialogs";
import type { Panel } from "./panels";

const dialogTitle = (dialog: Element) => document.getElementById(dialog.getAttribute("aria-labelledby") ?? "")?.textContent ?? dialog.getAttribute("aria-label");
const openDialogs = () => allByRole("dialog").map(dialogTitle);

function routes(over: Partial<Parameters<typeof PanelDialogs>[0]> = {}) {
  const props = {
    panel: null as Panel, onPanel: vi.fn<(panel: Panel) => void>(), mode: "standard" as Mode, page: fakeDeck.profile.layouts.standard[0],
    onSelectMode: vi.fn<(mode: Mode) => void>(), onPage: vi.fn(), settingsTab: "", onSettingsTab: vi.fn<(tab: string) => void>(),
    onStartTour: vi.fn(), onNewsTour: vi.fn(), onRerunSetup: vi.fn(), onEditLayout: vi.fn(), onQuit: vi.fn(),
    audioFrom: null, onAudioClosed: vi.fn(), onRequest: vi.fn(),
    ...over,
  };
  return props;
}

beforeEach(() => fakeDeck.reset());
afterEach(cleanup);

describe("PanelDialogs", () => {
  it("opens nothing without a panel", async () => {
    await render(<PanelDialogs {...routes()} />);
    expect(openDialogs()).toEqual([]);
  });

  it("opens exactly the dialog the panel names", async () => {
    // "Sensorstatus" opens the hardware details at the temperatures, which keep the sensor status (0.34).
    const expected: [Panel, string][] = [["shortcuts", "Alle Shortcuts"], ["hardware", "Temperaturen"], ["media", "Mediensteuerung"], ["audio", "Dein Audiomixer"]];
    for (const [panel, title] of expected) {
      await render(<PanelDialogs {...routes({ panel })} />);
      expect(openDialogs()).toEqual([title]);
      cleanup();
    }
  });

  it("shows behind a shortcuts card's “Alle” only that card's group, and names it", async () => {
    const profile = defaultProfile();
    profile.shortcuts = [{ id: "a", label: "Testprogramm", type: "app", target: "C:\\Demo\\tool.exe", group: "Arbeit" }, { id: "b", label: "Testspiel", type: "url", target: "https://example.com/play", group: "Spiele" }];
    fakeDeck.reset({ profile });
    await render(<PanelDialogs {...routes({ panel: "shortcuts", shortcutCard: { shortcutGroup: "Spiele" } })} />);
    const dialog = getByRole("dialog", "Shortcuts: Spiele");
    expect([...dialog.querySelectorAll(".shortcut-button")].map((b) => b.getAttribute("aria-label"))).toEqual(["Testspiel"]);
    cleanup();
    await render(<PanelDialogs {...routes({ panel: "shortcuts" })} />);
    expect(getByRole("dialog", "Alle Shortcuts").querySelectorAll(".shortcut-button")).toHaveLength(2);
  });

  it("switches the view from the view choice and closes", async () => {
    const props = routes({ panel: "views", mode: "media" });
    await render(<PanelDialogs {...props} />);
    const dialog = getByRole("dialog", "Ansicht wählen");
    expect(getByRole("button", "Medien", dialog).className).toBe("selected");
    await click(getByRole("button", "Gaming", dialog));
    expect(props.onSelectMode).toHaveBeenCalledWith("gaming");
    expect(props.onPanel).toHaveBeenCalledWith(null);
  });

  it("hands the settings actions to App and resets the section when the settings close", async () => {
    const props = routes({ panel: "settings" });
    await render(<PanelDialogs {...props} />);
    await click(getByRole("button", "Layout anpassen"));
    expect(props.onEditLayout).toHaveBeenCalled();
    await click(getByRole("button", "Sensorstatus"));
    expect(props.onPanel).toHaveBeenLastCalledWith("hardware");
    await click(getByRole("button", "Minimieren"));
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("window.minimize");
    await click(getByRole("button", "EmberDeck beenden"));
    expect(props.onQuit).toHaveBeenCalled();
    await click(getByRole("button", "Schließen", getByRole("dialog", "Themes")));
    expect(props.onPanel).toHaveBeenLastCalledWith(null);
    expect(props.onSettingsTab).toHaveBeenLastCalledWith("");
  });

  it("names the layout button by the usage and always calls onEditLayout", async () => {
    for (const [usage, name] of [[null, "Layout anpassen"], ["panel", "Layout anpassen"], ["devices", "Handy-Layout anpassen"], ["both", "Layout anpassen …"]] as const) {
      const props = routes({ panel: "settings", usage });
      await render(<PanelDialogs {...props} />);
      await click(getByRole("button", name));
      expect(props.onEditLayout).toHaveBeenCalledTimes(1);
      cleanup();
    }
  });

  it("reports when the large mixer closes, so the next one opens without a chosen widget", async () => {
    const props = routes({ panel: "audio" });
    await render(<PanelDialogs {...props} />);
    await click(getByRole("button", "Schließen", getByRole("dialog", "Dein Audiomixer")));
    expect(props.onPanel).toHaveBeenCalledWith(null);
    expect(props.onAudioClosed).toHaveBeenCalled();
  });
});
