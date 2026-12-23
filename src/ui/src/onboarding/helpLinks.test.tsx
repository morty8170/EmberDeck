// The links in "Hilfe & Info" (HelpPanel.tsx) lead to a section of the same window, each time they are tapped: also the
// same one again after going back. The real settings window with the help in it (shell/PanelDialogs.tsx), happy-dom, no
// host. The profile is invented.
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));

import { PanelDialogs } from "../shell/PanelDialogs";
import type { Panel } from "../shell/panels";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, render } from "../test/dom";

/** The window as App keeps it: whether it is open, and the section it was opened on. */
function Settings() {
  const [panel, setPanel] = useState<Panel>("settings"), [tab, setTab] = useState("help");
  return <PanelDialogs panel={panel} onPanel={setPanel} settingsTab={tab} onSettingsTab={setTab} mode="standard" page={fakeDeck.profile.layouts.standard[0]}
    onSelectMode={vi.fn()} onPage={vi.fn()} onStartTour={vi.fn()} onNewsTour={vi.fn()} onRerunSetup={vi.fn()} onEditLayout={vi.fn()} onQuit={vi.fn()}
    audioFrom={null} onAudioClosed={vi.fn()} onRequest={vi.fn()} />;
}
const screen = (width: number, height: number) =>
  (window as unknown as { happyDOM: { setViewport: (size: { width: number; height: number }) => void } }).happyDOM.setViewport({ width, height });
const section = () => document.querySelector(".settings-pane")?.getAttribute("data-current") ?? "overview";
/** "Einrichten" beside a connection, and the way to "Problem melden" below them. */
const setUp = (name: string) => [...document.querySelectorAll(".help-checks > div")].find((row) => row.querySelector("strong")?.textContent === name)!.querySelector("button")!;
const report = () => [...document.querySelectorAll(".help-actions button")].find((button) => nameOf(button) === "Problem melden")!;

beforeEach(() => fakeDeck.reset());
afterEach(() => { cleanup(); screen(1024, 768); });

describe("Hilfe & Info: links to other sections", () => {
  it("opens the same section again after going back to the help on a large screen", async () => {
    screen(1540, 720);
    await render(<Settings />);
    for (const time of ["first", "second", "third"]) {
      expect(section(), time).toBe("help");
      await click(setUp("Home Assistant"));
      expect(section(), time).toBe("ha");
      // Back the way a person goes: the group, then the section.
      await click(getByRole("button", "Hilfe & Sicherheit"));
      await click(getByRole("button", "Hilfe & Info"));
    }
    await click(setUp("Discord"));
    expect(section()).toBe("integrations");
    expect(allByRole("dialog").map(nameOf)).toEqual(["Integrationen"]);
  });

  it("opens it again after “Zurück” on a small panel", async () => {
    screen(800, 480);
    await render(<Settings />);
    for (const time of ["first", "second"]) {
      expect(section(), time).toBe("help");
      await click(report());
      expect(section(), time).toBe("report");
      await click(getByRole("button", "Zurück"));
      expect(section(), time).toBe("overview");
      await click(getByRole("button", "Hilfe & Info"));
    }
  });
});
