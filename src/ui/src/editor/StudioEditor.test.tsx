// The editor over the window "Handy & Tablet": a change goes to that device alone, also on a typical phone nobody has paired, and
// what is said about the card waits for the picture the phone's page draws. happy-dom, no host; the device is invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
/** The card's picture: what it shows and whether it is the one of now is given here. */
const still = vi.hoisted(() => ({ blocks: null as string[] | null, fresh: true }));
vi.mock("../devices/studio/Still", async (original) => ({ ...(await original<object>()), StillWidget: ({ config }: { config: { custom?: { blocks: { id: string }[] } } }) =>
  <div className="still" data-now={still.fresh ? "2" : "3"}><div className="still-paper" data-drawn="2">{(still.blocks ?? config.custom?.blocks.map((b) => b.id) ?? []).map((id) => <i key={id} data-block={id} />)}</div></div> }));

import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import type { Block, Context } from "../custom";
import { StudioRoomContext, useStudioRoom, type StudioRoom } from "../devices/studio/store";
import { defaultProfile, newWidget } from "../profile";
import { allByRole, cleanup, click, getByRole, nameOf, render, settle, type } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { emptySnapshot } from "../snapshotStore";
import { sizesOnDevice, StudioEditor } from "./StudioEditor";

const phone: RemoteDeviceInfo = { id: "dev-phone-0001", name: "Testgerät", form: "phone", tier: "view", scopes: ["system"], haScripts: false, pcActions: false, layoutId: null,
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z" };
const statusOf = (devices: RemoteDeviceInfo[]): RemoteStatus => ({ appAutoUpdate: true, usage: "both", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private", isolated: false, startHidden: false, pairing: null, devices,
  interfaces: [], interfaceId: null, addressChangedAt: null, usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false } });
const block = (id: string, label: string): Block => ({ id, type: "value", label, source: { kind: "network", field: "ping" }, unit: "ms" });
let room: StudioRoom;
const closed = vi.fn();
function Studio() {
  room = useStudioRoom({});
  const card = room.studio.set.pages.flatMap((p) => p.widgets).find((w) => w.kind === "custom");
  return <StudioRoomContext.Provider value={room}>{card && <StudioEditor id={card.id} onClose={closed} />}</StudioRoomContext.Provider>;
}
async function open(devices: RemoteDeviceInfo[]) {
  const profile = defaultProfile();
  profile.layouts.standard = [{ id: "eins", name: "eins", widgets: [{ ...newWidget("custom"), id: "own", w: 6, h: 3, config: { title: "Mein PC", custom: { layout: "row", blocks: [block("a", "Ping"), block("b", "Zweiter")] } } }] }];
  fakeDeck.reset({ profile });
  fakeDeck.actions.run.mockImplementation(async (method, args) => (method === "remote.status" ? statusOf(devices) : method === "remote.device.set" ? statusOf(devices.map((d) => ({ ...d, ...(args as object) }))) : undefined));
  await render(<Studio />, { strict: false });
  await settle();
}
const pc = () => fakeDeck.profile.layouts.standard[0].widgets[0].config.custom!.blocks.map((b) => b.label), device = () => room.studio.set.pages.flatMap((p) => p.widgets).find((w) => w.kind === "custom")!.config.custom!.blocks.map((b) => b.label);
const parts = () => allByRole("button").filter((b) => b.dataset.part).map((b) => nameOf(b).split(",")[0]), below = () => document.querySelector(".we-hidden")?.textContent ?? null;
const add = async (id: string) => { await click(getByRole("radio", "Internet")); await click(document.querySelector(`[data-tile="${id}"]`)!); };
const spot = (type: string, x: number, y: number, on: EventTarget = window) => act(async () => { on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, pointerType: "mouse", clientX: x, clientY: y })); });

beforeEach(() => {
  closed.mockReset();
  Object.assign(still, { blocks: null, fresh: true });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const id = (this as HTMLElement).dataset?.block, all = [...document.querySelectorAll<HTMLElement>(".we-card [data-block]")];
    return id ? new DOMRect(700 + 110 * all.indexOf(this as HTMLElement), 200, 100, 120) : this.matches(".we-card") ? new DOMRect(700, 200, 400, 160) : this.matches(".we-right") ? new DOMRect(660, 0, 880, 720) : this.matches(".we-bin") ? new DOMRect(0, 640, 600, 80) : new DOMRect(0, 0, 1540, 720);
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(700);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe.each([["a paired phone", [phone]], ["a typical one nobody has paired", []]] as const)("on %s", (_name, devices) => {
  it("a change goes to that device and leaves the PC's card alone; undo and redo stay with it", async () => {
    await open([...devices]);
    const undo = () => getByRole("button", "Rückgängig", document.querySelector(".we-head")!) as HTMLButtonElement;
    expect(undo().disabled).toBe(true);
    await add("network:up");
    expect([device(), pc()]).toEqual([["Ping", "Zweiter", "Upload"], ["Ping", "Zweiter"]]);
    expect(document.querySelector<HTMLElement>(".we-status")!.dataset.off).toBeUndefined();
    await click(undo());
    expect([device(), undo().disabled]).toEqual([["Ping", "Zweiter"], true]);
    await click(getByRole("button", "Wiederholen"));
    expect(device()).toEqual(["Ping", "Zweiter", "Upload"]);
    await click(getByRole("button", "Fertig"));
    expect(closed).toHaveBeenCalledTimes(1);
  });
  it("a colour taken back before its pause is over is gone, also as the very first change", async () => {
    await open([...devices]);
    const colours = () => room.studio.set.pages.flatMap((p) => p.widgets).find((w) => w.kind === "custom")!.config.custom!.blocks.map((b) => b.color);
    await click(getByRole("button", /^Ping, Teil 1/));
    await type(document.querySelector('input[type="color"][aria-label="Eigene Farbe"]')!, "#114433");
    await act(async () => { document.querySelector(".we-layer")!.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true })); });
    await act(async () => { await new Promise((done) => setTimeout(done, 450)); });
    expect(colours()).toEqual([undefined, undefined]);
    // It is a step like any other: it can come again.
    await click(getByRole("button", "Wiederholen"));
    expect(colours()).toEqual(["#114433", undefined]);
  });
});

describe("the phone's own picture", () => {
  it("comes a moment later: until then nothing is said about the part just added", async () => {
    await open([phone]);
    Object.assign(still, { blocks: ["a", "b"], fresh: false });
    await add("network:up");
    expect(below()).toBeNull();
    // The picture of now does not show it: behind "+1".
    still.fresh = true;
    await act(async () => { fakeDeck.actions.update((p) => { p.settings.gap = 13; }, { history: false }); });
    await settle();
    expect(below()).toBe("Auf dieser Karte gerade nicht zu sehen:Upload");
    expect(parts()).toHaveLength(3);
  });
  it("cannot make room: a line shows where something lands, and nothing at the old place", async () => {
    await open([phone]);
    const line = () => document.querySelector<HTMLElement>(".we-line")?.style.left ?? null;
    await spot("pointerdown", 750, 250, document.querySelector(".we-hits")!);
    await spot("pointermove", 760, 250);
    expect([line(), document.querySelector("[data-guest]")]).toEqual([null, null]);
    await spot("pointermove", 905, 250);
    await act(async () => { await new Promise((done) => setTimeout(done, 120)); });
    expect(line()).not.toBeNull();
    expect(document.querySelector("[data-guest]")).toBeNull();
    await spot("pointerup", 905, 250);
    await settle();
    expect(device()).toEqual(["Zweiter", "Ping"]);
  });
});

describe("the sizes on a device's card", () => {
  const ctx = { snapshot: { ...emptySnapshot, network: { connected: true, pingInternet: 14 } }, notifications: [], pending: 0, dnd: false, now: new Date(0) } as unknown as Context;
  /** The picture of the card, `width` × `height` px inside. */
  const card = (width: number, height: number) => {
    const root = document.createElement("div"), paper = root.appendChild(document.createElement("div")), device = document.createElement("div");
    paper.className = "still-paper";
    device.className = "cw-device";
    Object.defineProperties(device, { clientWidth: { value: width }, clientHeight: { value: height } });
    paper.attachShadow({ mode: "open" }).append(device);
    return root;
  };
  const custom = { layout: "row" as const, blocks: ["Ping", "Zweiter", "Dritter"].map((label, i) => block(`b${i}`, label)) };
  it("are those its own arrangement draws in another way", () => {
    for (const [width, height] of [[320, 90], [340, 150], [360, 60], [160, 160]] as const) {
      const offered = sizesOnDevice(custom, ctx, "b0", card(width, height));
      // Offered is what differs: asked again with that size chosen, the usual one is another picture.
      if (offered.length) expect(offered).toContain("m");
      expect(offered).not.toHaveLength(1);
    }
    expect(sizesOnDevice(custom, ctx, "b0", card(700, 200))).toEqual(["s", "m", "l"]);
  });
  it("are none without a picture, for a part that is not there, or for the only one", () => {
    expect([sizesOnDevice(custom, ctx, "b0", null), sizesOnDevice(custom, ctx, "nobody", card(320, 90)), sizesOnDevice({ ...custom, blocks: custom.blocks.slice(0, 1) }, ctx, "b0", card(320, 90))]).toEqual([[], [], []]);
  });
});
