// The audio island on a phone or tablet (user test 1, findings 11 and 15): a slim capsule without text in the strip above
// the cards, opened a black panel; previous, play and next only for a device allowed to control ("Bedienen"). Closes on a
// tap outside, Escape and a swipe up. The panel keeps its own island. Invented media data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { cssRules } from "../test/cssRules";
import { cleanup, render } from "../test/dom";
import { setTransport } from "../transport";
import type { HostRole } from "../transportTypes";
import type { Media, Snapshot } from "../types";
import { DeviceIsland, islandControls } from "./DeviceIsland";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteLinkContext } from "./useLink";

const media: Media = { available: true, source: "Demo-Player", title: "Slow Ember", artist: "Demo Ensemble", playing: false, duration: 200, position: 30,
  controls: { play: true, previous: true, next: true, seek: true } } as Media;
function link(tier: LinkState["tier"]): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, scopes: ["media"], secure: false, tier, everOpen: true, identify: null } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
function asRole(role: HostRole) {
  setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => false, onState: () => () => undefined }, role);
}
const island = (tier: LinkState["tier"]) => render(<RemoteLinkContext.Provider value={link(tier)}><DeviceIsland /></RemoteLinkContext.Provider>);
const pill = () => document.querySelector<HTMLButtonElement>(".di-pill")!;
const player = () => document.querySelector<HTMLElement>(".di-player");
const named = (name: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.getAttribute("aria-label") === name);

beforeEach(() => {
  const profile = defaultProfile();
  profile.settings.reducedMotion = true;
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, media } as Snapshot });
  asRole("remote");
});
afterEach(() => cleanup());

describe("the audio island on a device", () => {
  it("offers previous, play and next only with Bedienen", () => {
    expect(islandControls("remote", "view")).toBe(false);
    expect(islandControls("remote", null)).toBe(false);
    expect(islandControls("remote", "control")).toBe(true);
    expect(islandControls("remote", "launch")).toBe(true);
    // The preview does not know the device's tier unless it may start (it shows the widgets' buttons as well).
    expect(islandControls("preview", null)).toBe(true);
    expect(islandControls("preview", "view")).toBe(false);
  });

  it("is a capsule without text: the cover and a pause mark, named for screen readers", async () => {
    await island("view");
    expect(pill().textContent).toBe("");
    expect(pill().getAttribute("aria-label")).toBe("Slow Ember: Player öffnen");
    expect(pill().getAttribute("aria-expanded")).toBe("false");
    expect(pill().querySelector(".di-cover")).not.toBeNull();
    expect(pill().querySelector(".di-paused")).not.toBeNull();
    // Nothing of the panel's island.
    expect(document.querySelector(".media-island, .mi-pill")).toBeNull();
  });

  it("islandSlotKeepsTheStripRowWithoutMusic", async () => {
    // Nothing plays at the PC: no capsule, but an empty, hidden slot – the strip keeps the island's row (remote.css), so
    // the cards do not move when music starts or stops.
    fakeDeck.reset({ snapshot: { ...emptySnapshot, media: { ...media, available: false } } as Snapshot });
    await island("view");
    expect(document.querySelector(".device-island")).toBeNull();
    const slot = document.querySelector<HTMLElement>(".device-island-slot")!;
    expect(slot.hidden).toBe(true);
    expect(slot.getAttribute("aria-hidden")).toBe("true");
    const rules = cssRules(readFileSync(join(__dirname, "remote.css"), "utf8"));
    expect(rules.find((r) => r.selector === ":root:has(.device-island,.device-island-slot)")?.declarations).toContainEqual({ prop: "--device-status-h", value: "var(--device-island-h)", important: false });
    expect(rules.some((r) => r.selector.startsWith(":root:not(:has(") && r.selector.includes(".device-island-slot"))).toBe(true);
  });

  it("opens read-only for a device that may only look", async () => {
    await island("view");
    await act(async () => { pill().click(); });
    expect(player()?.textContent).toContain("Slow Ember");
    expect(player()?.textContent).toContain("Demo Ensemble");
    expect(named("Abspielen")).toBeUndefined();
    expect(named("Vorheriger Titel")).toBeUndefined();
    expect(document.querySelector('[role="slider"]')?.getAttribute("aria-disabled")).toBe("true");
  });

  it("controls the music with Bedienen", async () => {
    await island("control");
    await act(async () => { pill().click(); });
    expect(named("Vorheriger Titel")).toBeDefined();
    expect(named("Nächster Titel")).toBeDefined();
    await act(async () => { named("Abspielen")!.click(); });
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("media.control", { action: "toggle", source: "Demo-Player" });
  });

  it("closes on Escape (focus back on the capsule), a swipe up and a tap outside", async () => {
    await island("control");
    await act(async () => { pill().click(); });
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(player()).toBeNull();
    expect(document.activeElement).toBe(pill());

    await act(async () => { pill().click(); });
    const touch = (type: string, y: number) => {
      const event = new Event(type, { bubbles: true }) as Event & { touches: unknown; changedTouches: unknown };
      Object.assign(event, { touches: [{ clientY: y }], changedTouches: [{ clientY: y }] });
      player()!.dispatchEvent(event);
    };
    await act(async () => { touch("touchstart", 120); touch("touchend", 60); });
    expect(player()).toBeNull();

    await act(async () => { pill().click(); });
    await act(async () => { document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); });
    expect(player()).toBeNull();
  });

  it("is shaped like a phone's island and grows without a spring with reduced motion", () => {
    const rules = cssRules(readFileSync(join(__dirname, "remote.css"), "utf8"));
    const value = (selector: string, prop: string) => rules.find((r) => r.selector === selector && !r.context.length)?.declarations.find((d) => d.prop === prop)?.value;
    expect(value(".di-pill", "height")).toBe("var(--device-island-h)");
    expect(value(".di-pill", "border-radius")).toBe("calc(var(--device-island-h) / 2)");
    expect(value(".di-pill", "background")).toBe("#000");
    expect(value(".di-cover", "border-radius")).toBe("50%");
    expect(value(".di-cover", "width")).toBe("24px");
    expect(value(".di-player", "width")).toBe("min(360px, 94vw)");
    expect(value(".di-player", "border-radius")).toBe("40px");
    // The cover never turns on a device, and every motion needs motion allowed.
    expect(rules.some((r) => /\.di-cover/.test(r.selector) && r.declarations.some((d) => d.prop === "animation"))).toBe(false);
    for (const rule of rules.filter((r) => /\.(di-|device-island)/.test(r.selector) && r.declarations.some((d) => d.prop === "animation"))) {
      expect(rule.context).toEqual(["@media (prefers-reduced-motion: no-preference)"]);
      expect(rule.selector).toContain(".device-island:not([data-still])");
    }
  });
});
