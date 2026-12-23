// The decision "normal controls or direct controls" (lane L9a, ruling R24) and its hook. The PC's panel never changes;
// on a phone or tablet the device's form sets the start (phones direct, tablets the buttons as on the PC), the setting
// „Bedienung“ can say otherwise, and the card's measured size is the safety net. The hook follows the card's size, the
// text size and the setting without a reload. happy-dom does not inherit custom properties into getComputedStyle, so the
// text size (--font-scale) is set on the card itself in these tests; a browser inherits it from the page's root.
import { act, useRef, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../../DeckContext", async (original) => ({ ...(await original()), ...(await import("../../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../../deviceLayouts";
import { defaultProfile } from "../../profile";
import { fakeDeck } from "../../test/fakeDeck";
import { cleanup } from "../../test/dom";
import { asRole } from "../../test/roles";
import type { ControlMode, DeviceLayout, Profile } from "../../types";
import { controlModeOf, controlStyle, ROOMY_PHONE_CARD, useControlStyle, useControlStyleInfo, type CardSize } from "./controlStyle";

const need: CardSize = { width: 300, height: 170 };
const fits: CardSize = { width: 300, height: 170 };
const small: CardSize = { width: 299, height: 400 };
const roomy: CardSize = { width: 300 * ROOMY_PHONE_CARD, height: 170 * ROOMY_PHONE_CARD };

describe("controlStyle (the decision)", () => {
  it("never changes the PC's panel: always the normal controls there", () => {
    for (const form of ["phone", "tablet"] as const)
      for (const setting of ["auto", "direct", "buttons", undefined] as const)
        for (const size of [small, fits, roomy, null])
          expect(controlStyle("panel", form, setting, size, need)).toBe("normal");
  });

  it("automatic on a phone: direct, unless the card is very large (the normal controls fit 1.5 times)", () => {
    expect(controlStyle("remote", "phone", "auto", small, need)).toBe("direct");
    expect(controlStyle("remote", "phone", "auto", fits, need)).toBe("direct");
    expect(controlStyle("remote", "phone", "auto", { width: roomy.width - 1, height: roomy.height }, need)).toBe("direct");
    expect(controlStyle("remote", "phone", "auto", roomy, need)).toBe("normal");
    // Not measured yet: the phone's start.
    expect(controlStyle("remote", "phone", "auto", null, need)).toBe("direct");
    expect(controlStyle("remote", "phone", undefined, { width: 0, height: 0 }, need)).toBe("direct");
  });

  it("automatic on a tablet: the normal controls while they fit, direct as the safety net", () => {
    expect(controlStyle("remote", "tablet", "auto", fits, need)).toBe("normal");
    expect(controlStyle("remote", "tablet", "auto", roomy, need)).toBe("normal");
    expect(controlStyle("remote", "tablet", "auto", small, need)).toBe("direct");
    expect(controlStyle("remote", "tablet", "auto", { width: 900, height: 169 }, need)).toBe("direct");
    expect(controlStyle("remote", "tablet", undefined, null, need)).toBe("normal");
  });

  it("„Direkt“ always uses the direct controls, also on a large tablet card", () => {
    expect(controlStyle("remote", "tablet", "direct", { width: 2000, height: 2000 }, need)).toBe("direct");
    expect(controlStyle("remote", "phone", "direct", roomy, need)).toBe("direct");
  });

  it("„Knöpfe wie am PC“ keeps the buttons while they fit, else the safety net", () => {
    expect(controlStyle("remote", "phone", "buttons", fits, need)).toBe("normal");
    expect(controlStyle("remote", "phone", "buttons", small, need)).toBe("direct");
    expect(controlStyle("remote", "tablet", "buttons", small, need)).toBe("direct");
    expect(controlStyle("remote", "phone", "buttons", null, need)).toBe("normal");
  });

  it("a widget whose direct look is the whole widget shows the normal one only when asked (\"buttons\")", () => {
    const asked = { ...need, asked: true };
    for (const form of ["phone", "tablet"] as const) {
      for (const size of [small, fits, roomy, null]) expect(controlStyle("remote", form, "auto", size, asked)).toBe("direct");
      expect(controlStyle("remote", form, "buttons", fits, asked)).toBe("normal");
      expect(controlStyle("remote", form, "buttons", small, asked)).toBe("direct");
    }
    expect(controlStyle("panel", "tablet", "auto", roomy, asked)).toBe("normal");
  });

  it("shows in the device centre's preview what the device shows", () => {
    expect(controlStyle("preview", "phone", "auto", fits, need)).toBe("direct");
    expect(controlStyle("preview", "tablet", "auto", fits, need)).toBe("normal");
    expect(controlStyle("preview", "tablet", "direct", fits, need)).toBe("direct");
  });

  it("treats an unknown setting as automatic (a device's profile is never repaired there)", () => {
    expect(controlStyle("remote", "tablet", "sideways" as ControlMode, fits, need)).toBe("normal");
    expect(controlStyle("remote", "phone", "sideways" as ControlMode, fits, need)).toBe("direct");
    for (const mode of ["auto", "direct", "buttons"] as const) expect(controlModeOf({ controlMode: mode })).toBe(mode);
    for (const bad of ["Direct", 7, null, {}]) expect(controlModeOf({ controlMode: bad })).toBe("auto");
    expect(controlModeOf(undefined)).toBe("auto");
    expect(controlModeOf(null)).toBe("auto");
  });
});

// ---- useControlStyle ----

/** ResizeObserver under control: the test says when an element changed size. */
class FakeResizeObserver {
  static all: FakeResizeObserver[] = [];
  targets = new Set<Element>();
  constructor(private callback: () => void) { FakeResizeObserver.all.push(this); }
  observe(el: Element) { this.targets.add(el); }
  unobserve(el: Element) { this.targets.delete(el); }
  disconnect() { this.targets.clear(); }
  static fire(el: Element) { for (const o of FakeResizeObserver.all) if (o.targets.has(el)) o.callback(); }
}
const seen: string[] = [];
function Probe() {
  const ref = useRef<HTMLDivElement>(null);
  const style = useControlStyle("discord", ref, need);
  seen.push(style);
  return <div ref={ref} className="probe" data-style={style} />;
}
/** The element the hook is given appears only later (a widget that shows its body once its data is there). */
let reveal: () => void = () => undefined;
function LateProbe() {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  reveal = () => setShown(true);
  const { style, size } = useControlStyleInfo("discord", ref, need);
  return <>{shown && <div ref={ref} className="probe" data-style={style} data-size={size ? `${size.width}x${size.height}` : "none"} />}</>;
}
/** A card (the grid's content box) of `size` with the probe inside, in the page's root (.app). */
async function renderCard(size: CardSize, scale = 1, Inner: () => ReactNode = Probe) {
  const app = document.createElement("div");
  app.className = "app";
  const card = document.createElement("div");
  card.className = "grid-stack-item-content";
  app.append(card);
  document.body.append(app);
  setSize(card, size, scale);
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(card);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => { root.render(<Inner />); });
  return { app, card, root, style: () => card.querySelector<HTMLElement>(".probe")!.dataset.style };
}
function setSize(card: HTMLElement, size: CardSize, scale: number) {
  Object.defineProperty(card, "clientWidth", { configurable: true, value: size.width });
  Object.defineProperty(card, "clientHeight", { configurable: true, value: size.height });
  card.style.setProperty("--font-scale", String(scale));
}
const profileWith = (layout?: Partial<DeviceLayout> & Pick<DeviceLayout, "form">): Profile => {
  const p = defaultProfile();
  if (layout) p.deviceLayouts = [{ ...newDeviceLayout(layout.form, "Gerät"), ...layout }];
  return p;
};

describe("useControlStyle (the hook)", () => {
  beforeEach(() => {
    FakeResizeObserver.all = [];
    seen.length = 0;
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); asRole("panel"); });

  it("measures as soon as its element appears (rendered later), and tells the measured card box", async () => {
    asRole("remote");
    fakeDeck.reset({ profile: profileWith({ form: "tablet" }) });
    const { card, root } = await renderCard({ width: 280, height: 240 }, 1, LateProbe);
    expect(card.querySelector(".probe")).toBeNull();
    expect(card.dataset.controlStyle).toBeUndefined();
    await act(async () => { reveal(); });
    // Without a measurement a tablet would start with the buttons; measured, the card is too small for them.
    const probe = card.querySelector<HTMLElement>(".probe")!;
    expect(probe.dataset.style).toBe("direct");
    expect(probe.dataset.size).toBe("280x240");
    expect(card.dataset.controlStyle).toBe("direct");
    act(() => root.unmount());
  });

  it("the phone fit bench's measurement (data-control-normal on the page's root): the normal controls at any size", async () => {
    // Test-Fit.ps1 -Target phone -NormalSizes searches the smallest card that shows a widget's normal controls whole; for
    // that it needs them on cards smaller than the widget's constant says.
    asRole("remote");
    fakeDeck.reset({ profile: profileWith({ form: "phone", controlMode: "direct" }) });
    document.documentElement.setAttribute("data-control-normal", "");
    try {
      const { card, root, style } = await renderCard({ width: 120, height: 80 });
      expect(style()).toBe("normal");
      expect(card.dataset.controlStyle).toBe("normal");
      act(() => root.unmount());
    } finally { document.documentElement.removeAttribute("data-control-normal"); }
    const { root, style } = await renderCard({ width: 120, height: 80 });
    expect(style()).toBe("direct");
    act(() => root.unmount());
  });

  it("panel: the normal controls, nothing measured, the card left as it is", async () => {
    asRole("panel");
    fakeDeck.reset({ profile: profileWith({ form: "phone", controlMode: "direct" }) });
    const { card, root, style } = await renderCard({ width: 10, height: 10 });
    expect(style()).toBe("normal");
    expect(FakeResizeObserver.all).toHaveLength(0);
    expect(card.dataset.controlStyle).toBeUndefined();
    act(() => root.unmount());
  });

  it("phone: direct on a small card, the buttons on a very large one – on resize, without a reload", async () => {
    asRole("remote");
    fakeDeck.reset({ profile: profileWith({ form: "phone" }) });
    const { card, root, style } = await renderCard({ width: 320, height: 180 });
    expect(style()).toBe("direct");
    // The card says which style it shows (and for which widget), for the phone fit bench and the stylesheets.
    expect([card.dataset.controlStyle, card.dataset.controlKind]).toEqual(["direct", "discord"]);
    setSize(card, { width: 460, height: 260 }, 1);
    await act(async () => { FakeResizeObserver.fire(card); });
    expect(style()).toBe("normal");
    expect(card.dataset.controlStyle).toBe("normal");
    act(() => root.unmount());
    expect(card.dataset.controlStyle).toBeUndefined();
    expect(card.dataset.controlKind).toBeUndefined();
  });

  it("tablet: the buttons while they fit, direct when the card gets too small (turned, resized in the editor)", async () => {
    asRole("remote");
    fakeDeck.reset({ profile: profileWith({ form: "tablet" }) });
    const { card, root, style } = await renderCard({ width: 400, height: 240 });
    expect(style()).toBe("normal");
    setSize(card, { width: 280, height: 240 }, 1);
    await act(async () => { window.dispatchEvent(new Event("resize")); });
    expect(style()).toBe("direct");
    act(() => root.unmount());
  });

  it("follows the text size: larger text needs more room for the buttons", async () => {
    asRole("remote");
    fakeDeck.reset({ profile: profileWith({ form: "tablet" }) });
    const { app, card, root, style } = await renderCard({ width: 400, height: 240 });
    expect(style()).toBe("normal");
    // The text size changes on the page's root (--font-scale in its style), the card's size stays.
    setSize(card, { width: 400, height: 240 }, 1.5);
    await act(async () => { app.style.setProperty("--font-scale", "1.5"); await Promise.resolve(); });
    expect(style()).toBe("direct");
    act(() => root.unmount());
  });

  it("follows the setting at once (the device centre's preview, a new profile on the device)", async () => {
    asRole("preview");
    fakeDeck.reset({ profile: profileWith({ form: "tablet" }) });
    const { root, style } = await renderCard({ width: 400, height: 240 });
    expect(style()).toBe("normal");
    await act(async () => { fakeDeck.actions.update((p) => { p.deviceLayouts![0].controlMode = "direct"; }); });
    expect(style()).toBe("direct");
    await act(async () => { fakeDeck.actions.update((p) => { p.deviceLayouts![0].controlMode = "buttons"; }); });
    expect(style()).toBe("normal");
    act(() => root.unmount());
  });

  it("without a layout of its own, a device follows the form of its screen (the PC's stored form comes only with a layout)", async () => {
    asRole("remote");
    fakeDeck.reset({ profile: profileWith() });
    const width = window.innerWidth, height = window.innerHeight;
    const screen = (w: number, h: number) => { Object.defineProperty(window, "innerWidth", { configurable: true, value: w }); Object.defineProperty(window, "innerHeight", { configurable: true, value: h }); };
    try {
      screen(412, 915);
      let shown = await renderCard({ width: 400, height: 240 });
      expect(shown.style()).toBe("direct");
      act(() => shown.root.unmount());
      screen(800, 1280);
      shown = await renderCard({ width: 400, height: 240 });
      expect(shown.style()).toBe("normal");
      act(() => shown.root.unmount());
    } finally { screen(width, height); }
  });
});
