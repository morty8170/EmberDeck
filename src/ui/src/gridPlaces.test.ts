// The places GridStack gets (gridPlaces.ts, lane FX7): never a collision, a valid layout unchanged – and the automatic
// device layouts of every preset are valid as they are, so on a phone or tablet the guard never has to move a card.
import { describe, expect, it } from "vitest";
import { collisionFreePlaces } from "./gridPlaces";
import { defaultProfile } from "./profile";
import { allCapabilities, applyPreset, presets } from "./onboarding/presets";
import { resolveDeviceLayout, shownDeviceLayout } from "./deviceLayouts";
import { unitOf } from "./gridUnit";
import { portraitLayout, type Placement } from "./portrait";

const map = (entries: Record<string, Placement>) => new Map(Object.entries(entries));
const overlap = (a: Placement, b: Placement) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("collisionFreePlaces", () => {
  it("aValidLayoutComesBackUnchanged", () => {
    const drawn = map({ a: { x: 0, y: 0, w: 6, h: 3 }, b: { x: 6, y: 0, w: 6, h: 3 }, c: { x: 0, y: 3, w: 12, h: 3 } });
    expect(collisionFreePlaces(["a", "b", "c"], drawn, 12, 6)).toEqual(drawn);
  });

  it("anOverlappingCardMovesToTheFirstFreePlaceAndNeverTakesALaterCardsPlace", () => {
    // "x" lies over "a" (earlier: "a" keeps its place) and reaches past the last row over "b"'s cells: "b" still keeps
    // its place, "x" takes the first free cells at its size within the raster.
    const drawn = map({ a: { x: 0, y: 0, w: 6, h: 3 }, x: { x: 5, y: 0, w: 3, h: 9 }, b: { x: 6, y: 0, w: 3, h: 3 } });
    expect(collisionFreePlaces(["a", "x", "b"], drawn, 12, 6)).toEqual(map({
      a: { x: 0, y: 0, w: 6, h: 3 }, b: { x: 6, y: 0, w: 3, h: 3 }, x: { x: 9, y: 0, w: 3, h: 6 } }));
  });

  it("aCardBeyondTheRasterIsClampedAndOneWithoutRoomGetsNoPlace", () => {
    const drawn = map({ a: { x: 0, y: 0, w: 12, h: 3 }, wide: { x: 4, y: 3, w: 14, h: 3 }, late: { x: 0, y: 2, w: 2, h: 2 } });
    const out = collisionFreePlaces(["a", "wide", "late"], drawn, 12, 6);
    expect(out.get("wide")).toEqual({ x: 0, y: 3, w: 12, h: 3 });
    expect(out.has("late")).toBe(false);
  });

  it("aPlaceThatIsNoNumberNeverReachesGridStack", () => {
    const out = collisionFreePlaces(["n"], map({ n: { x: Number.NaN, y: 0, w: Number.NaN, h: 2 } }), 12, 6);
    expect(out.get("n")).toEqual({ x: 0, y: 0, w: 1, h: 2 });
  });
});

describe("the automatic device layouts", () => {
  it("everyPresetsAutomaticLayoutNeedsNoGuardOnAPhoneOrTabletEitherWay", () => {
    // The producer itself (deviceLayouts.ts fitDevicePages) never hands GridStack an impossible layout: every card of
    // every page has its place, inside the raster, on cells of its own – turned and upright, phone and tablet.
    for (const preset of presets) for (const form of ["phone", "tablet"] as const) {
      const p = applyPreset(defaultProfile(), preset, allCapabilities(), "replace");
      for (const page of resolveDeviceLayout(p, shownDeviceLayout(p, form))) {
        const unit = unitOf(page), ids = page.widgets.map((w) => w.id);
        const turned = new Map(page.widgets.map((w) => [w.id, { x: w.x, y: w.y, w: w.w, h: w.h }]));
        const upright = portraitLayout(page.widgets, unit);
        expect(upright.size, `${preset.id} ${form} ${page.name}: upright every card`).toBe(page.widgets.length);
        expect(collisionFreePlaces(ids, turned, unit.cols, unit.rows), `${preset.id} ${form} ${page.name} turned`).toEqual(turned);
        expect(collisionFreePlaces(ids, upright, unit.portraitCols, unit.portraitRows), `${preset.id} ${form} ${page.name} upright`).toEqual(upright);
        const boxes = [...turned.values()];
        expect(boxes.some((a, i) => boxes.slice(i + 1).some((b) => overlap(a, b)))).toBe(false);
      }
    }
  });
});
