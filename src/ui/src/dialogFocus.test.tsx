// Component tests (happy-dom, no host): the modal layers share one stack. Only the top one answers Tab and Escape,
// Tab reaches links and disclosure summaries, the subtitle is the dialog's description, and a guide page opened over
// the settings keeps the keyboard until it closes, then hands the focus back. useDeck is replaced; fixtures invented.
import { act, StrictMode, type ReactNode } from "react";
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
    useDeckStatus: () => ({ ready: true, connected: true, version: "", app: null, loadError: "", initError: "" }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
  };
});

import { defaultProfile } from "./profile";
import { Dialog } from "./dialogs";
import { GuidePage } from "./GuidePage";
import { registerOverlay, tabbable, topOverlay } from "./overlayStack";

const snapshot = (): Snapshot => ({
  sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet",
  codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] },
});

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  deck.value = { profile: defaultProfile(), snapshot: snapshot(), run: vi.fn(async () => undefined), update: vi.fn(), toast: vi.fn() };
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});
async function render(node: ReactNode) {
  await act(async () => { root.render(<StrictMode>{node}</StrictMode>); });
  await act(async () => { await Promise.resolve(); });
}
async function press(key: string, shiftKey = false) {
  const target = (document.activeElement ?? document.body) as HTMLElement;
  await act(async () => { target.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true })); });
}
const dialogNamed = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')]
  .find((d) => document.getElementById(d.getAttribute("aria-labelledby") ?? "")?.textContent === name)!;

describe("dialog frame", () => {
  it("names the dialog by its title and describes it with the subtitle", async () => {
    await render(<Dialog title="Profil löschen?" subtitle="Seiten und Themes gehen verloren." onClose={() => undefined}><button>Abbrechen</button></Dialog>);
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.getAttribute("aria-label")).toBeNull();
    expect(document.getElementById(dialog.getAttribute("aria-labelledby")!)?.textContent).toBe("Profil löschen?");
    expect(document.getElementById(dialog.getAttribute("aria-describedby")!)?.textContent).toBe("Seiten und Themes gehen verloren.");
  });

  it("wraps Tab around links and disclosure summaries and skips disabled selects", async () => {
    await render(<Dialog title="Test" onClose={() => undefined}>
      <button>Erster</button>
      <a href="https://example.com">Link</a>
      <select disabled><option>Aus</option></select>
      <details><summary>Genaue Aktion</summary><button>Versteckt</button></details>
    </Dialog>);
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    const names = tabbable(dialog).map((e) => e.textContent || e.getAttribute("aria-label"));
    expect(names).toContain("Link");
    expect(names).toContain("Genaue Aktion");
    expect(dialog.querySelector("select")).not.toBeNull();
    expect(tabbable(dialog).some((e) => e.tagName === "SELECT")).toBe(false);
    expect(names).not.toContain("Versteckt");
    // The summary is the last stop: Tab from there goes back to the first one (the close button in the title bar).
    const summary = dialog.querySelector("summary")!;
    summary.focus();
    await press("Tab");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Schließen");
    await press("Tab", true);
    expect(document.activeElement).toBe(summary);
  });

  it("leaves out radios that are not the group's tab stop", async () => {
    await render(<Dialog title="Test" onClose={() => undefined}>
      <div role="radiogroup"><button role="radio" aria-checked tabIndex={0}>A</button><button role="radio" aria-checked={false} tabIndex={-1}>B</button></div>
    </Dialog>);
    const names = tabbable(document.querySelector<HTMLElement>('[role="dialog"]')!).map((e) => e.textContent);
    expect(names).toContain("A");
    expect(names).not.toContain("B");
  });

  it("brings the focus back inside when it was left outside the top dialog", async () => {
    await render(<><button id="outside">Draußen</button><Dialog title="Test" onClose={() => undefined}><button>Drinnen</button></Dialog></>);
    (document.getElementById("outside") as HTMLButtonElement).focus();
    await press("Tab");
    expect(document.querySelector('[role="dialog"]')!.contains(document.activeElement)).toBe(true);
  });
});

describe("guide page over the settings", () => {
  function Screen({ guide, settingsClose, guideClose }: { guide: boolean; settingsClose: () => void; guideClose: () => void }) {
    return <>
      <Dialog title="Dein EmberDeck" onClose={settingsClose}>
        <button id="open-guide">Anleitung als eigene Seite öffnen</button>
        <label>Adresse<input /></label>
        <button>Verbindung speichern</button>
      </Dialog>
      {guide && <GuidePage topic="ha" onClose={guideClose} />}
    </>;
  }

  it("takes the focus, keeps Tab inside, closes alone on Escape and gives the focus back", async () => {
    const settingsClose = vi.fn(), guideClose = vi.fn();
    await render(<Screen guide={false} settingsClose={settingsClose} guideClose={guideClose} />);
    const opener = document.getElementById("open-guide") as HTMLButtonElement;
    opener.focus();
    await render(<Screen guide settingsClose={settingsClose} guideClose={guideClose} />);
    const guide = dialogNamed("Home Assistant verbinden");
    expect(guide).toBeTruthy();
    expect(topOverlay()).toBe(guide);
    expect(guide.contains(document.activeElement)).toBe(true);
    for (let i = 0; i < 6; i++) {
      await press("Tab");
      expect(guide.contains(document.activeElement)).toBe(true);
    }
    await press("Escape");
    expect(guideClose).toHaveBeenCalledTimes(1);
    expect(settingsClose).not.toHaveBeenCalled();
    await render(<Screen guide={false} settingsClose={settingsClose} guideClose={guideClose} />);
    expect(document.activeElement).toBe(opener);
  });

  it("puts the guide's own fields, not the hidden settings, into the Tab order", async () => {
    await render(<Screen guide settingsClose={() => undefined} guideClose={() => undefined} />);
    const guide = dialogNamed("Home Assistant verbinden");
    const order = tabbable(topOverlay()!);
    const address = [...guide.querySelectorAll("label")].find((l) => l.textContent?.startsWith("Adresse"))!.querySelector("input");
    expect(order).toContain(address);
    expect(order.some((e) => e.textContent === "Verbindung speichern")).toBe(false);
  });
});

describe("overlay stack", () => {
  it("puts a higher layer on top even when a lower one opened later", () => {
    const frame = (z: number) => { const f = document.createElement("div"); f.style.position = "fixed"; f.style.zIndex = String(z); const inner = document.createElement("div"); f.append(inner); document.body.append(f); return inner; };
    const guide = frame(1300), approval = frame(50);
    const off = [registerOverlay(guide), registerOverlay(approval)];
    expect(topOverlay()).toBe(guide);
    off.forEach((fn) => fn());
    expect(topOverlay()).toBeNull();
  });

  it("takes the later one of two layers on the same level", () => {
    const a = document.createElement("div"), b = document.createElement("div");
    document.body.append(a, b);
    const off = [registerOverlay(b), registerOverlay(a)];
    expect(topOverlay()).toBe(b);
    off.forEach((fn) => fn());
  });
});
