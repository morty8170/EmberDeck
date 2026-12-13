// Component tests (happy-dom, no host): the interface tells the host which Home Assistant entities widgets show, and
// the pickers read the full list instead of the trimmed live data. Entities are invented.
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HaControl } from "./haControls";
import type { Profile, Snapshot } from "./types";

const bridge = vi.hoisted(() => ({ native: true, calls: [] as { method: string; args?: unknown }[], answer: undefined as unknown, ready: new Set<() => void>(), role: "panel" as string }));
vi.mock("./bridge", () => ({
  nativeAvailable: () => bridge.native,
  call: (method: string, args?: unknown) => { bridge.calls.push({ method, args }); return Promise.resolve(method === "ha.controls" ? bridge.answer : true); },
  onLinkReady: (listener: () => void) => { bridge.ready.add(listener); return () => { bridge.ready.delete(listener); }; },
}));
vi.mock("./transport", async (original) => ({ ...(await original<typeof import("./transport")>()), hostRole: () => bridge.role }));
const live = vi.hoisted(() => ({ snapshot: {} as Partial<Snapshot> }));
vi.mock("./DeckContext", () => ({ useSnapshot: <T,>(selector: (s: Snapshot) => T) => selector(live.snapshot as Snapshot) }));

import { useHaCatalog, useHaWatch } from "./haInterest";
import { defaultProfile, newWidget } from "./profile";

const control = (id: string): HaControl => ({ id, domain: id.split(".")[0], state: "off", name: id });
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  bridge.calls = []; bridge.native = true; bridge.answer = undefined; bridge.ready.clear(); bridge.role = "panel";
  live.snapshot = { haStatus: "Verbunden", haControls: [control("light.desk")] };
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

function Watch({ profile }: { profile: Profile }) { useHaWatch(profile); return null; }
function Picker() { return <ul>{useHaCatalog().map((c) => <li key={c.id}>{c.id}</li>)}</ul>; }

describe("Home Assistant entities between interface and host", () => {
  it("reports the entities of home switches and built widgets to the host", async () => {
    const profile = defaultProfile();
    const home = { ...newWidget("homecontrols"), config: { haEntities: ["switch.fan", "light.desk"] } };
    const built = { ...newWidget("custom"), config: { custom: { layout: "row" as const, blocks: [{ id: "b", type: "value" as const, source: { kind: "ha" as const, entity: "sensor.power" } }] } } };
    profile.layouts.standard[0].widgets.push(home, built);
    await act(async () => { root.render(<StrictMode><Watch profile={profile} /></StrictMode>); });
    const watch = bridge.calls.filter((c) => c.method === "ha.watch");
    expect(watch.at(-1)?.args).toEqual({ entities: ["light.desk", "sensor.power", "switch.fan"] });
  });

  it("on a phone tells every new session again which entities it shows", async () => {
    bridge.role = "remote";
    const profile = defaultProfile();
    profile.layouts.standard[0].widgets.push({ ...newWidget("homecontrols"), config: { haEntities: ["light.desk"] } });
    await act(async () => { root.render(<Watch profile={profile} />); });
    const watches = () => bridge.calls.filter((c) => c.method === "ha.watch").map((c) => c.args);
    expect(watches()).toEqual([{ entities: ["light.desk"] }]);
    // A reconnect or a switch between socket and HTTP: the new session has no lease for them yet.
    await act(async () => { for (const l of bridge.ready) l(); });
    expect(watches()).toEqual([{ entities: ["light.desk"] }, { entities: ["light.desk"] }]);
    act(() => root.unmount());
    root = createRoot(container);
    expect(bridge.ready.size).toBe(0);
  });

  it("the panel keeps its one session and does not listen for new ones", async () => {
    await act(async () => { root.render(<Watch profile={defaultProfile()} />); });
    expect(bridge.ready.size).toBe(0);
  });

  it("lets the pickers choose from every entity the host knows", async () => {
    bridge.answer = [control("light.desk"), control("light.hall"), control("switch.fan")];
    await act(async () => { root.render(<Picker />); });
    await act(async () => { await Promise.resolve(); });
    expect(bridge.calls.some((c) => c.method === "ha.controls")).toBe(true);
    expect([...container.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["light.desk", "light.hall", "switch.fan"]);
  });

  it("falls back to the live list without a host answer (preview, showcase)", async () => {
    bridge.native = false;
    await act(async () => { root.render(<Picker />); });
    expect([...container.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["light.desk"]);
    expect(bridge.calls).toEqual([]);
  });
});
