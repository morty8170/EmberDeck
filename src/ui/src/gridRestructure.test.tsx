// The phone page's grid when the same page gets other cards in one render while the cards it keeps move (lane FX7). The
// device centre's preview switches from the Demo-iPhone to the Demo-iPad in the same frame: the automatic layout's first
// page keeps its id, gains two cards (a tablet holds the whole PC page) and its other cards move (deviceLayouts.ts
// fitDevicePages fills a phone's page, a tablet's stays as on the PC); a PC change that adds a card while the automatic
// layout moves the others does the same on a device. React keeps the cards' elements and writes their new gs-x/-y/-w/-h,
// then the old GridStack is destroyed without removing the DOM – and that writes the OLD places back into the kept
// elements. The new GridStack read those stale places, cards overlapped in a full raster, and _fixCollisions and moveNode
// recursed until the stack ran out: "Die Oberfläche hat einen Fehler" (RangeError: Maximum call stack size exceeded) on
// the iPad preview (showcase scene tablet-landscape, S1c). Also checked: the automatic layout itself at every size of
// preview/deviceSizes.ts, upright and turned, and a page with an impossible layout (overlapping, beyond the raster)
// never brings GridStack to recurse. Layout of the showcase (capture.showcase.ts deviceDashboard); invented ids.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "./test/fakeDeck";
import type { GridItemHTMLElement } from "gridstack";
import { WidgetGrid } from "./Grid";
import { defaultProfile } from "./profile";
import { allCapabilities, applyPreset, presetById } from "./onboarding/presets";
import { resolveDeviceLayout, shownDeviceLayout } from "./deviceLayouts";
import { unitOf } from "./gridUnit";
import { portraitLayout } from "./portrait";
import { deviceSizeIds, deviceSizes, oriented, type PreviewOrientation } from "./preview/deviceSizes";
import { cleanup, render } from "./test/dom";
import { setTransport } from "./transport";
import type { Page, Profile } from "./types";

const grid = (page: Page, orientation: PreviewOrientation) => render(<WidgetGrid page={page} editing={false} gap={12} columns={12}
  orientation={orientation} onLayout={() => undefined} onConfigure={() => undefined} onOpenWidget={() => undefined} />);
const size = (width: number, height: number) => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
};
type Box = { x: number; y: number; w: number; h: number };
/** What GridStack holds for every card on screen, by id. */
const nodes = () => new Map([...document.querySelectorAll<GridItemHTMLElement>(".grid-stack-item")].map((el) => {
  const n = el.gridstackNode;
  return [el.getAttribute("gs-id")!, n ? { x: n.x!, y: n.y!, w: n.w!, h: n.h! } : null] as const;
}));
/** Where the grid means every card to be (Grid.tsx geometry): turned the widget's own place, upright portrait.ts's. */
const meant = (page: Page, orientation: PreviewOrientation): Map<string, Box> => orientation === "portrait"
  ? portraitLayout(page.widgets, unitOf(page))
  : new Map(page.widgets.map((w) => [w.id, { x: w.x, y: w.y, w: w.w, h: w.h }]));
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The showcase's device page: Balanced with the volume tile and the audio device in the media card's place and mute mic
 *  in the controls' place (capture.showcase.ts deviceDashboard). */
function showcaseProfile(): Profile {
  const p = applyPreset(defaultProfile(), presetById("balanced")!, allCapabilities(), "replace");
  const page = p.layouts.standard[0];
  const media = page.widgets.find((w) => w.kind === "media")!, controls = page.widgets.find((w) => w.kind === "controls")!;
  page.widgets.push({ id: "demo-audiodevices", kind: "audiodevices", x: media.x + 3, y: media.y, w: 3, h: media.h, config: {} });
  Object.assign(media, { kind: "volume", w: 3, config: {} });
  Object.assign(controls, { kind: "micmute", config: {} });
  return p;
}
const devicePages = (p: Profile, form: "phone" | "tablet") => resolveDeviceLayout(p, shownDeviceLayout(p, form));

beforeEach(() => {
  fakeDeck.reset();
  setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: () => () => undefined }, "remote");
});
afterEach(() => { cleanup(); size(1024, 768); });

describe("the same page with other cards in one render", () => {
  it("previewSwitchesFromIPhoneToIPadWithoutOverflowingTheStack", async () => {
    const p = showcaseProfile();
    const phone = devicePages(p, "phone")[0], tablet = devicePages(p, "tablet")[0];
    // The scene's premise: one page id, more cards on the tablet, kept cards at other places.
    expect(tablet.id).toBe(phone.id);
    expect(tablet.widgets.length).toBeGreaterThan(phone.widgets.length);
    size(393, 852);
    await grid(phone, "portrait");
    expect(nodes()).toEqual(meant(phone, "portrait"));
    size(820, 1180);
    await expect(grid(tablet, "portrait")).resolves.toBeDefined();
    // GridStack holds exactly the tablet's places: nothing stale, nothing pushed.
    expect(nodes()).toEqual(meant(tablet, "portrait"));
    size(1180, 820);
    await grid(tablet, "landscape");
    expect(nodes()).toEqual(meant(tablet, "landscape"));
  });

  it("everyDeviceSizeUprightAndTurnedInARowShowsTheAutomaticLayout", async () => {
    // Every size of the device bar, upright and turned, one after the other in the same grid (as the preview switches
    // devices and turns): each page of the automatic layout lies inside its raster without an overlap, and GridStack
    // holds exactly those places.
    const p = showcaseProfile();
    for (const id of deviceSizeIds) for (const orientation of ["portrait", "landscape"] as const) {
      const shown = oriented(deviceSizes[id], orientation);
      size(shown.width, shown.height);
      for (const page of devicePages(p, shown.form)) {
        const places = meant(page, orientation);
        const cols = orientation === "portrait" ? 6 : 12, rows = orientation === "portrait" ? 12 : 6;
        const boxes = [...places.values()];
        expect(places.size, `${id} ${orientation} ${page.id}: every card has a place`).toBe(page.widgets.length);
        for (const [i, b] of boxes.entries()) {
          expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= cols && b.y + b.h <= rows, `${id} ${orientation}: inside`).toBe(true);
          expect(boxes.slice(i + 1).some((o) => overlap(b, o)), `${id} ${orientation}: no overlap`).toBe(false);
        }
        await grid(page, orientation);
        expect(nodes(), `${id} ${orientation} ${page.id}`).toEqual(places);
      }
    }
  });
});

describe("a page GridStack could not lay out as given", () => {
  const broken = (): Page => ({ id: "p-broken", name: "Kaputt", widgets: [
    { id: "w-clock", kind: "clock", x: 0, y: 0, w: 6, h: 3, config: {} },
    { id: "w-weather", kind: "weather", x: 6, y: 0, w: 6, h: 3, config: {} },
    // Over the clock and the weather card, and one beyond the raster: a full page leaves GridStack no room to push.
    { id: "w-volume", kind: "volume", x: 3, y: 0, w: 6, h: 6, config: {} },
    { id: "w-sensors", kind: "sensors", x: 0, y: 3, w: 12, h: 3, config: {} },
    { id: "w-micmute", kind: "micmute", x: 10, y: 4, w: 4, h: 4, config: {} },
  ] });

  it("anOverlappingPageNeverOverflowsTheStack", async () => {
    size(1180, 820);
    await expect(grid(broken(), "landscape")).resolves.toBeDefined();
    // Every card GridStack holds is inside the raster and on its own cells; the ones without room are named in the note.
    const held = [...nodes().entries()].filter((e): e is [string, Box] => !!e[1]);
    for (const [i, [id, b]] of held.entries()) {
      expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= 12 && b.y + b.h <= 6, `${id} inside`).toBe(true);
      expect(held.slice(i + 1).some(([, o]) => overlap(b, o)), `${id} alone`).toBe(false);
    }
    // The cards that were already valid keep their places.
    expect(nodes().get("w-clock")).toEqual({ x: 0, y: 0, w: 6, h: 3 });
    expect(nodes().get("w-weather")).toEqual({ x: 6, y: 0, w: 6, h: 3 });
    expect(nodes().get("w-sensors")).toEqual({ x: 0, y: 3, w: 12, h: 3 });
    const note = document.querySelector(".grid-device-note")?.textContent ?? "";
    const without = held.length === 5 ? 0 : held.length === 4 ? 1 : Number(note.match(/\d+/)?.[0]);
    expect(held.length + without).toBe(5);
    if (without) expect(note).not.toBe("");
  });

  it("aBrokenPageArrivingLaterNeverOverflowsTheStack", async () => {
    // The same page id first valid, then broken (a new profile from the PC): GridStack's load gets no impossible layout.
    size(1180, 820);
    const page = broken();
    await grid({ ...page, widgets: page.widgets.filter((w) => w.id === "w-clock" || w.id === "w-weather") }, "landscape");
    await expect(grid(page, "landscape")).resolves.toBeDefined();
    const held = [...nodes().values()].filter((b): b is Box => !!b);
    for (const [i, b] of held.entries()) expect(held.slice(i + 1).some((o) => overlap(b, o))).toBe(false);
  });
});
