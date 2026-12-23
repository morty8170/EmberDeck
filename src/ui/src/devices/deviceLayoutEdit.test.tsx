// The layouts behind the devices of "Handy & Tablet" (deviceLayoutEdit.ts) on the real profile: none is left behind when its
// device leaves it, and none is lost silently (ruling R31). What is made, shared and copied while arranging:
// studio/store.test.tsx; the controls for it: studio/settings/deviceSettings.test.tsx.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../bridge", async (original) => ({ ...(await original<object>()), ...(await import("../test/deskHost")).deskBridge }));

import { resetHost } from "../test/deskHost";
import { cleanup } from "../test/dom";
import { asked, choose, messages, now, open, own, pc, phone, press, profile, room, second, texts } from "../test/studioDesk";
import type { DeviceLayout } from "../types";
import { addToPage } from "./layout/model";

const auto = (id: string, over: Partial<DeviceLayout> = {}): DeviceLayout => ({ id, name: "Handy", form: "phone", mode: "auto", hidden: [], ...over });
const layouts = () => profile.deviceLayouts ?? [], ids = () => layouts().map((layout) => layout.id), assigned = () => asked("remote.device.set").map((args) => [args.id, args.layoutId]);
/** The device shown gets a layout by its first change, and leaves its layout. */
const change = () => now(() => room.edit.changeLayout((layout) => { layout.hidden = ["w-weather"]; }));
const leave = (next: string | null = null) => now(() => room.edit.chooseLayout(next));

beforeEach(resetHost);
afterEach(cleanup);

describe("a layout its device leaves", () => {
  it("stays when this window did not make it, whoever arranged its pages", async () => {
    await open([phone({ layoutId: "dl-auto" })], { from: pc([auto("dl-auto"), own()]) });
    await leave();
    expect([assigned(), ids(), texts()]).toEqual([[["dev-phone-0001", null]], ["dl-auto", "dl-own"], []]);
    await leave("dl-own");
    await leave();
    expect([ids(), layouts()[1].pages, texts()]).toEqual([["dl-auto", "dl-own"], own().pages, []]);
  });

  it("goes when this window made it; “Rückgängig” brings it back with its device", async () => {
    await open([phone()]);
    await change();
    const made = structuredClone(layouts());
    expect(made).toMatchObject([{ name: "Testgerät", mode: "auto", hidden: ["w-weather"] }]);
    await leave();
    expect([layouts(), room.device!.layoutId, texts(), messages[0].action!.label]).toEqual([[], null, ["Layout „Testgerät“ entfernt."], "Rückgängig"]);
    await press();
    expect([layouts(), room.device!.layoutId]).toEqual([made, made[0].id]);
  });

  it("stays with pages of its own: those are somebody's work", async () => {
    await open([phone()]);
    await now(() => room.apply(addToPage(room.studio.set, 0, { kind: "notes" }, "portrait")!.set));
    const made = ids();
    expect([made.length, layouts()[0].mode]).toEqual([1, "custom"]);
    await leave();
    expect([room.device!.layoutId, ids(), texts().filter((text) => text.includes("entfernt"))]).toEqual([null, made, []]);
  });

  it("stays while another device uses it", async () => {
    await open([phone(), second({ connected: false })]);
    await change();
    const made = ids();
    await choose(second());
    await leave(made[0]);
    await choose(phone());
    await leave();
    expect([room.devices!.map((device) => device.layoutId), ids()]).toEqual([[null, made[0]], made]);
  });

  it("does not take its device away from another layout when it comes back", async () => {
    await open([phone()], { from: pc([auto("dl-other")]) });
    await change();
    const made = ids().at(-1)!;
    await leave();
    const { action } = messages.at(-1)!;
    // Meanwhile the device takes another layout.
    await leave("dl-other");
    const before = assigned();
    await now(() => action!.run());
    expect([ids(), room.device!.layoutId, assigned()]).toEqual([["dl-other", made], "dl-other", before]);
  });

  it("does not come back as a ninth", async () => {
    await open([phone(), second({ connected: false })], { from: pc(Array.from({ length: 7 }, (_, i) => auto(`dl-tablet-${i}`, { form: "tablet" }))) });
    await change();
    await leave();
    const { action } = messages.at(-1)!;
    // The second phone's first change takes the free place.
    await choose(second());
    await change();
    expect(layouts()).toHaveLength(8);
    await now(() => action!.run());
    expect([layouts().length, texts().at(-1)]).toEqual([8, "Höchstens 8 Geräte-Layouts sind möglich. Ein ungenutztes löschst du unter „Einstellungen“ → „Layout“."]);
  });
});

describe("a layout deleted on purpose", () => {
  it("is one no device uses; it comes back to its place and to no device", async () => {
    const before = [auto("dl-old", { name: "Altes Handy", hidden: ["w-clock"] }), auto("dl-used")];
    await open([phone({ layoutId: "dl-used" })], { from: pc(before) });
    await now(() => room.edit.deleteLayout("dl-used"));
    expect(ids()).toEqual(["dl-old", "dl-used"]);
    await now(() => room.edit.deleteLayout("dl-old"));
    expect([ids(), texts()]).toEqual([["dl-used"], ["Layout „Altes Handy“ entfernt."]]);
    await press();
    expect([layouts(), assigned()]).toEqual([before, []]);
  });
});
