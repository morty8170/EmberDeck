// Numbers, clock hours, colour names and short status words follow the interface language (happy-dom, no host).
// Before, "15.3 GB" and "14.2 MB/s" kept the English point in German, the evening profile said "21 Uhr" and a
// new notification "jetzt" in English, and accent swatches were read out as hex codes.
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

import { setLanguage } from "./i18n";
import { hourLabel, num } from "./numberFormat";
import { colorName } from "./colorName";
import { relativeTime } from "./NotificationBanner";
import { rate } from "./SystemWidgets";
import { Stepper } from "./dialogs";
import { defaultProfile, newWidget } from "./profile";
import { DiscordWidget, WidgetContent } from "./widgets";
import { soon } from "./test/soon";

const snapshot = (extra: Partial<Snapshot> = {}): Snapshot => ({
  sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet",
  codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] }, ...extra,
} as Snapshot);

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
  setLanguage("de");
});
async function render(node: ReactNode) {
  await act(async () => { root.render(<StrictMode>{node}</StrictMode>); });
  await act(async () => { await Promise.resolve(); });
}

describe("numbers and clock hours", () => {
  it("use a decimal comma in German and a point in English", () => {
    expect(num(15.25, 1)).toBe("15,3");
    expect(rate(14_200_000)).toBe("14,2 MB/s");
    expect(rate(1_500_000_000)).toBe("1,5 GB/s");
    setLanguage("en");
    expect(num(15.25, 1)).toBe("15.3");
    expect(rate(14_200_000)).toBe("14.2 MB/s");
  });

  it("show an evening hour as a time of day, following the 12/24-hour setting", () => {
    expect(hourLabel(21, true)).toBe("21:00");
    setLanguage("en");
    expect(hourLabel(21, true)).toBe("21:00");
    expect(hourLabel(21, false)).toMatch(/^9:00\s?pm$/i);
  });

  it("in the stepper replace the unit, so no German \"Uhr\" is left", async () => {
    setLanguage("en");
    await render(<Stepper label="From" value={21} min={0} max={23} format={(h) => hourLabel(h, false)} onChange={() => undefined} />);
    expect(container.querySelector("output")?.textContent).toMatch(/^9:00\s?pm$/i);
    expect(container.textContent).not.toContain("Uhr");
  });

  it("show the RAM in use with the language's separator in the hardware widget", async () => {
    const ram = snapshot({ sensors: [
      { id: "windows/ram/load", name: "RAM belegt", group: "RAM", kind: "Load", unit: "%", value: 48 },
      { id: "windows/ram/used", name: "RAM genutzt", group: "RAM", kind: "Data", unit: "GB", value: 15.3 },
      { id: "windows/ram/total", name: "RAM gesamt", group: "RAM", kind: "Data", unit: "GB", value: 32 },
    ] } as Partial<Snapshot>);
    deck.value = { ...deck.value, snapshot: ram };
    await render(<WidgetContent widget={newWidget("sensors")} />);
    expect(container.querySelector(".sensor-detail.ram")?.textContent).toContain("15,3");
    setLanguage("en");
    await render(<WidgetContent widget={{ ...newWidget("sensors"), id: "other" }} />);
    expect(container.querySelector(".sensor-detail.ram")?.textContent).toContain("15.3");
  });

  it("name a drive and its group in the interface's language (the host sends both in German)", async () => {
    const drive = { id: "drive/C:\\", name: "C:\\ belegt", group: "Laufwerke", kind: "Load", unit: "%", value: 61 };
    deck.value = { ...deck.value, snapshot: snapshot({ sensors: [drive] } as Partial<Snapshot>) };
    const widget = { ...newWidget("sensors"), config: { sensorIds: [drive.id] } };
    await render(<WidgetContent widget={widget} />);
    expect(container.querySelector(".sensor-caption span")?.getAttribute("title")).toBe("Laufwerke · C:\\ belegt");
    setLanguage("en");
    await render(<WidgetContent widget={{ ...widget, id: "other" }} />);
    expect(container.querySelector(".sensor-caption span")?.getAttribute("title")).toBe("Drives · C:\\ used");
    expect(container.textContent).not.toContain("belegt");
  });
});

describe("short words", () => {
  it("say \"now\" for a new notification in English (\"jetzt\" in German)", () => {
    const now = Date.parse("2026-12-12T12:00:00Z");
    expect(relativeTime("2026-12-12T11:59:40Z", now)).toBe("jetzt");
    expect(relativeTime("2026-12-12T11:55:00Z", now)).toBe("vor 5 Min.");
    setLanguage("en");
    expect(relativeTime("2026-12-12T11:59:40Z", now)).toBe("now");
    expect(relativeTime("2026-12-12T11:55:00Z", now)).toBe("5 min ago");
  });

  it("name accent swatches by colour instead of a hex code, each preset differently", () => {
    const presets = ["#ffb47a", "#76d1ca", "#7fbcff", "#c5a5ff", "#f2a3c2", "#b5d77b", "#ff9c87", "#ff5fd2"];
    const names = presets.map(colorName);
    expect(new Set(names).size).toBe(presets.length);
    expect(names.join(" ")).not.toMatch(/#/);
    setLanguage("en");
    expect(colorName("#ffb47a")).toBe("Orange");
    expect(colorName("#7fbcff")).toBe("Light blue");
    expect(colorName("#3060ff")).toBe("Blue");
    expect(colorName("#808080")).toBe("Grey");
  });
});

describe("Discord deafen button", () => {
  const discord = (deaf: boolean) => snapshot({ discord: { ready: true, user: { id: "1", username: "demo" }, audio: { mute: false, deaf } } } as Partial<Snapshot>);
  const button = () => [...container.querySelectorAll(".discord-switches button")].find((b) => b.textContent?.includes("Deafen")) as HTMLButtonElement | undefined;
  /** The card's part for the PC loads on its own (DiscordPanel.tsx). */
  const shown = () => soon(async () => { await act(async () => { await Promise.resolve(); }); expect(button()).toBeTruthy(); });

  it("is called \"Deafen\" (an action, not a state) in English and shows crossed-out headphones while active", async () => {
    setLanguage("en");
    deck.value = { ...deck.value, snapshot: discord(true) };
    await render(<DiscordWidget />);
    await shown();
    expect(container.textContent).not.toContain("Deafened");
    expect(button()?.getAttribute("aria-pressed")).toBe("true");
    expect(button()?.querySelector("svg")?.getAttribute("class")).toContain("headphone-off");
  });

  it("shows normal headphones while not active", async () => {
    setLanguage("en");
    deck.value = { ...deck.value, snapshot: discord(false) };
    await render(<DiscordWidget />);
    await shown();
    expect(button()?.getAttribute("aria-pressed")).toBe("false");
    expect(button()?.querySelector("svg")?.getAttribute("class")).not.toContain("headphone-off");
  });
});
