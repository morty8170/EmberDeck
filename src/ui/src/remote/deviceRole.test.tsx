// The dashboard on a phone or tablet (role "remote"): the same App, without anything that sets up, edits or acts on the
// PC. Each check runs once as the panel (it must happen there, so the test can fail) and once as a device. The DeckContext
// hooks read a fake; commands go through the real bridge into a fake transport. Profiles and monitors are invented.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HostRequest, HostRole } from "../transportTypes";
import type { DeviceLayout, Mode, Profile, Snapshot } from "../types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("../DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot; version: string };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useHistory: () => ({ past: [], present: value().profile, future: [] }),
    useSaving: () => "",
    useDeckStatus: () => ({ ready: true, connected: true, version: value().version, app: null, loadError: "", initError: "" }),
    useInbox: () => ({ requests: [], notifications: [] }),
    useToastState: () => ({ message: "", messageAction: null, toasts: [] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
    useSnapshotStore: () => ({ get: () => value().snapshot, subscribe: () => () => undefined, set: () => undefined }),
  };
});
vi.mock("../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
// OLED protection's own rules (idle time, nothing playing …) are tested in oled.test.ts; here only who may switch it on.
const oled = vi.hoisted(() => ({ allowed: false }));
vi.mock("../oled", async (original) => ({
  ...(await original<typeof import("../oled")>()),
  standbyOledAllowed: () => oled.allowed,
  oledTarget: () => ({ target: { id: "monitor-2", deviceName: "Testmonitor 2" } }),
}));
// Which of the parts a phone never loads (notOnPhone.ts, bundleBudget.ts R36) the dashboard asks for; they load as usual.
const loaders = vi.hoisted(() => ({ asked: [] as string[] }));
vi.mock("../notOnPhone", async (original) => {
  const real = await original<typeof import("../notOnPhone")>();
  return {
    notOnPhone: <T,>(module: string, load: () => Promise<T>) => {
      const guarded = real.notOnPhone(module, load);
      return () => { loaders.asked.push(module); return guarded(); };
    },
  };
});
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import App, { type DeviceNav } from "../App";
import { partsLoading } from "../lazyPart";
import { defaultProfile } from "../profile";
import { useStandbyOled, useViewBrightness } from "../shell/useDisplay";
import { useHotkeys } from "../shell/useHotkeys";
import { setTransport } from "../transport";

let container: HTMLDivElement;
let root: Root;
let sent: HostRequest[] = [];
let run: ReturnType<typeof vi.fn>;

function asRole(role: HostRole) {
  sent = [];
  setTransport({ kind: role === "panel" ? "webview" : "socket", send: (m) => { sent.push(m); }, onMessage: () => undefined, ready: () => true,
    onState: (fn) => { fn("open"); return () => undefined; } }, role);
}
function setDeck(change: (p: Profile) => void = () => undefined, snapshot: Partial<Snapshot> = {}, version = "") {
  const profile = defaultProfile();
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true }, seenVersion: version || undefined };
  profile.settings.autoMode = false;
  change(profile);
  run = vi.fn(async () => undefined);
  deck.value = {
    profile, version,
    snapshot: { sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet", codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] }, ...snapshot },
    run, update: vi.fn(), toast: vi.fn(), undo: vi.fn(), redo: vi.fn(), replace: vi.fn(), setEditing: vi.fn(), restartHistory: vi.fn(), dismissToast: vi.fn(),
  };
}
async function render(node: ReactNode) {
  await act(async () => { root.render(node); });
  await act(async () => { await Promise.resolve(); });
}
/** Waits until no lazy part is loading any more, also parts that start only after an earlier one arrived and rendered
 *  (since 0.34 the default panel loads more parts; the release notes for what's new may start after one of them). */
async function allPartsLoaded() {
  for (let round = 0; round < 10 && partsLoading(); round++) await act(async () => { await partsLoading(); });
}
const buttonNamed = (name: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent?.trim()) === name);
const methods = () => sent.map((m) => m.method);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  oled.allowed = false;
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("the dashboard on a device", () => {
  it("never asks for a part the phone page leaves out of its budget", async () => {
    // A profile that would start the setup on the PC: there the setup's loader runs (so this test can fail).
    setDeck((p) => { p.settings.onboarding = { step: "welcome" }; });
    asRole("panel");
    loaders.asked = [];
    await render(<App />);
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(loaders.asked).toContain("onboarding/Setup.tsx");
    act(() => root.unmount());
    root = createRoot(container);

    asRole("remote");
    loaders.asked = [];
    await render(<App />);
    await act(async () => { vi.advanceTimersByTime(60_000); });
    expect(loaders.asked).toEqual([]);
  });

  it("shows a projected profile with only some views (no Standby page) without breaking", async () => {
    // The PC sends a device only the views of its device layout, unrepaired (RemoteProjection.Profile: automatic views
    // off = Start only; a custom layout none). The Standby view's page (0.34) must not be needed then (e2e/remote.spec.ts).
    setDeck((p) => { p.layouts = { standard: p.layouts.standard } as typeof p.layouts; });
    asRole("remote");
    await render(<App />);
    await allPartsLoaded();
    expect(document.querySelector(".app")?.getAttribute("data-role")).toBe("device");
    expect(document.querySelectorAll(".grid-stack-item").length).toBeGreaterThan(0);
  });

  it("leaves a fixed page for Start when the PC switches the automatic views off", async () => {
    // The PC then counts the fixed pages' cards no longer as part of this device's dashboard (RemoteDashboard.Views.cs), and
    // the sheet offers no way out of a page that cannot be chosen.
    const layout = (autoViews: boolean): DeviceLayout => ({ id: "lay-1", name: "Handy", form: "phone", mode: "auto", hidden: [], autoViews });
    setDeck((p) => { p.deviceLayouts = [layout(true)]; });
    asRole("remote");
    let nav!: DeviceNav;
    const sheet = (value: DeviceNav) => { nav = value; return null; };
    await render(<App sheet={sheet} />);
    await act(async () => { nav.selectMode("development"); });
    await allPartsLoaded();
    expect([nav.mode, nav.views.length > 1, !!document.querySelector(".device-view-development")]).toEqual(["development", true, true]);
    // The new profile arrives in the same session.
    deck.value = { ...deck.value, profile: { ...(deck.value.profile as Profile), deviceLayouts: [layout(false)] } };
    await render(<App sheet={sheet} />);
    await allPartsLoaded();
    expect([nav.mode, nav.views, !!document.querySelector(".device-view")]).toEqual(["standard", ["standard"], false]);
    expect(document.querySelectorAll(".grid-stack-item").length).toBeGreaterThan(0);
  });

  it("an empty page says on the device where widgets come from; the PC's pictures of it stay empty", async () => {
    // The studio shows its own words over the page on its stage, and a small picture has no room for any.
    const shown: Record<string, [string | undefined, string | undefined]> = {};
    for (const role of ["remote", "preview"] as const) {
      setDeck((p) => { p.layouts.standard = [{ id: "empty", name: "Leer", widgets: [] }]; });
      asRole(role);
      await render(<App />);
      await allPartsLoaded();
      shown[role] = [document.querySelector(".app")?.getAttribute("data-role") ?? undefined, document.querySelector(".empty-dashboard")?.textContent ?? undefined];
      act(() => root.unmount());
      root = createRoot(container);
    }
    expect(shown).toEqual({ remote: ["device", "Diese Seite ist leer.Widgets fügst du am PC hinzu."], preview: ["device", undefined] });
  });

  it("remote role hides settings, setup, tour, updates", async () => {
    // A profile that would start the setup on the PC.
    setDeck((p) => { p.settings.onboarding = { step: "welcome" }; });
    asRole("panel");
    await render(<App />);
    expect(document.querySelectorAll('[role="dialog"]').length).toBeGreaterThan(0);
    act(() => root.unmount());
    root = createRoot(container);

    asRole("remote");
    await render(<App />);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.querySelector(".deck-dock")).toBeNull();
    expect(buttonNamed("Einstellungen")).toBeUndefined();
    expect(document.querySelector(".app")?.getAttribute("data-role")).toBe("device");

    // What's new after an update (shown on the panel) and the browser preview's banner: not on a device.
    act(() => root.unmount());
    root = createRoot(container);
    setDeck(() => undefined, {}, "0.25.2");
    (deck.value.profile as Profile).settings.onboarding!.seenVersion = "0.25.1";
    asRole("panel");
    await render(<App />);
    // What's new waits for the release notes, which load when it may be offered (onboarding/releaseNotes.ts).
    await allPartsLoaded();
    expect(document.querySelector(".hint-card")).not.toBeNull();
    act(() => root.unmount());
    root = createRoot(container);
    asRole("remote");
    await render(<App />);
    await allPartsLoaded();
    expect(document.querySelector(".hint-card")).toBeNull();
    expect(document.querySelector(".connection-banner")).toBeNull();
    expect(document.querySelector(".window-grip")).toBeNull();
  });

  it("remote role does not set pc brightness or oled", async () => {
    const monitors = [{ id: "monitor-1", deviceName: "Testmonitor 1" }, { id: "monitor-2", deviceName: "Testmonitor 2" }] as unknown as Snapshot["monitors"];
    // The PC deck full screen on its panel (no title bar): only that one may start the Standby black-out.
    setDeck((p) => { p.settings.viewBrightness = { standard: 40, standby: 10 } as Profile["settings"]["viewBrightness"]; }, { monitors, dashboardDeviceName: "Testmonitor 1", titleBar: false });
    oled.allowed = true;
    function Probe({ mode }: { mode: Mode }) {
      useViewBrightness(true, mode, 40);
      useStandbyOled(mode, deck.value.profile as Profile);
      return null;
    }
    asRole("panel");
    await render(<Probe mode="standby" />);
    expect(methods()).toContain("display.viewBrightness");
    expect(run.mock.calls.map(([m]) => m)).toContain("oled.toggle");
    act(() => root.unmount());
    root = createRoot(container);

    setDeck((p) => { p.settings.viewBrightness = { standard: 40, standby: 10 } as Profile["settings"]["viewBrightness"]; }, { monitors, dashboardDeviceName: "Testmonitor 1" });
    asRole("remote");
    await render(<Probe mode="standby" />);
    expect(methods()).not.toContain("display.viewBrightness");
    expect(run.mock.calls.map(([m]) => m)).not.toContain("oled.toggle");
  });

  it("remote role sends no hotkeys.set", async () => {
    setDeck();
    function Probe() {
      useHotkeys({ ready: true, profile: deck.value.profile as Profile, mode: "standard", selectMode: () => undefined, startPower: () => undefined });
      return null;
    }
    asRole("panel");
    await render(<Probe />);
    expect(methods()).toContain("hotkeys.set");
    act(() => root.unmount());
    root = createRoot(container);

    asRole("remote");
    await render(<Probe />);
    expect(methods()).not.toContain("hotkeys.set");
    // The whole dashboard neither.
    await render(<App />);
    expect(methods()).not.toContain("hotkeys.set");
    expect(methods()).not.toContain("cursor.touch");
  });
});
