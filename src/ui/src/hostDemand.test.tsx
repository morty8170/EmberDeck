// Component tests (happy-dom, no host): the hardware card asks the host for every sensor update while it is shown and
// shows values the host marks as old greyed, with their time, instead of passing them off as live. Fixtures are invented.
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Snapshot, Widget } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const demand = vi.hoisted(() => ({ topics: [] as string[] }));
vi.mock("./DeckContext", () => {
  const value = () => deck.value as { snapshot: Snapshot };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => deck.value.profile,
    useInbox: () => ({ requests: [], notifications: [] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
    useSnapshotStore: () => ({ get: () => value().snapshot, subscribe: () => () => undefined, set: () => undefined }),
  };
});
vi.mock("./featureHooks", async (original) => ({
  ...await original<typeof import("./featureHooks")>(),
  useDemand: (topic: string, active = true) => { if (active) demand.topics.push(topic); },
}));

import { defaultProfile, newWidget } from "./profile";
import { settle } from "./test/dom";
import { DiscordWidget, WidgetContent } from "./widgets";

const snapshot = (extra: Partial<Snapshot> = {}): Snapshot => ({
  sensors: [{ id: "windows/cpu/load", name: "CPU gesamt", group: "CPU", kind: "Load", unit: "%", value: 23 }],
  oledActive: false, monitors: [], haStatus: "Nicht eingerichtet",
  codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] }, ...extra,
});
const sensors = (): Widget => ({ ...newWidget("sensors"), config: { display: "numbers", sensorIds: ["windows/cpu/load"] } });

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  demand.topics = [];
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
async function render(node: ReactNode, snap: Snapshot) {
  deck.value = { profile: defaultProfile(), snapshot: snap, run: vi.fn(async () => undefined), update: vi.fn(), toast: vi.fn() };
  await act(async () => { root.render(<StrictMode>{node}</StrictMode>); });
}

describe("Discord card and the Discord demand", () => {
  it("keeps Discord's voice state checked while the card is shown", async () => {
    await render(<DiscordWidget />, snapshot({ discord: { ready: false, message: "Discord wird geprüft." } } as Partial<Snapshot>));
    expect(demand.topics).toContain("discord");
    expect(demand.topics).not.toContain("sensors");
  });
});

describe("the HDR card and the demand for the screens", () => {
  it("keeps the PC reading HDR while the card is shown", async () => {
    await render(<WidgetContent widget={newWidget("hdr")} />, snapshot({ hdr: [{ id: "demo-1", state: "off", place: "only", number: 1, main: true }] }));
    await settle();
    expect(container.querySelector("[role=switch]")).not.toBeNull();
    expect(demand.topics).toContain("hdr");
  });
});
describe("hardware card and the sensor demand", () => {
  it("asks the host for every sensor update while it is shown", async () => {
    await render(<WidgetContent widget={sensors()} />, snapshot());
    expect(demand.topics).toContain("sensors");
  });

  it("shows live values as live", async () => {
    await render(<WidgetContent widget={sensors()} />, snapshot({ sensorsAt: Date.now(), sensorsStale: false }));
    expect(container.querySelector(".sensor-list")?.classList.contains("stale")).toBe(false);
    expect(container.textContent).toContain("Live · Windows / LibreHardwareMonitor");
  });

  it("greys values the host marks as old and says since when", async () => {
    const at = new Date(2026, 11, 12, 9, 41, 7).getTime();
    await render(<WidgetContent widget={sensors()} />, snapshot({ sensorsAt: at, sensorsStale: true }));
    expect(container.querySelector(".sensor-list")?.classList.contains("stale")).toBe(true);
    expect(container.textContent).toContain("Veraltet · Stand");
    expect(container.textContent).not.toContain("Live ·");
    expect(container.textContent).toContain("23"); // the old value stays visible, marked, not replaced by an invented one
  });
});
