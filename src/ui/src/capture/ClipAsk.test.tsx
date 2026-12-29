// "Am PC fragen" on a phone or tablet: the PC's own question comes up on the dashboard (ClipAsk.tsx), says who asked, and only the yes given
// there switches anything on.
import { act, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
const heard = vi.hoisted(() => new Map<string, (value: unknown) => void>());
vi.mock("../bridge", async (original) => ({ ...(await original<object>()), subscribe: (name: string, listener: (value: unknown) => void) => { heard.set(name, listener); return () => heard.delete(name); } }));
import { approvalArmMs } from "../approvalGuard";
import { Dialog } from "../dialogs/Dialog";
import { setLanguage } from "../i18n";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, getByRole, queryByRole, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import type { Snapshot } from "../types";
import { CaptureLayers } from "./CaptureLayers";
import { ClipAsk } from "./ClipAsk";
import type { CaptureState } from "./captureTypes";

const state = (replay: Partial<CaptureState["replay"]> = {}): CaptureState => ({ shots: "ok", clips: "unchecked", screens: [], missing: [], game: false, busy: null, result: null, waiting: null, last: null, since: 0, count: 0,
  replay: { mode: "off", asked: false, state: "off", holds: 30, memory: 200, ...replay } });
const show = async (capture: CaptureState) => { fakeDeck.reset({ snapshot: { ...emptySnapshot, capture } as Snapshot }); await render(<div className="app"><ClipAsk /></div>); };
const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const send = (device = "Demo-Pixel") => act(async () => { heard.get("capture.ask")?.({ device, seconds: 120 }); });
/** The part with the question loads with the first one, and it looks a few times a second whether something else is open. */
const ask = async (device?: string) => { await send(device); await settle(); await later(250); };
const no = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "capture.notNow").length;
/** A finger or the mouse, as the page hears it. */
const press = (button: HTMLElement, kind: string) => act(async () => { button.dispatchEvent(new PointerEvent(kind, { bubbles: true, cancelable: true })); });
const tap = async (button: HTMLElement, down = true) => { if (down) await press(button, "pointerdown"); await act(async () => { button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); }); };
const yes = (name: string) => getByRole("button", name);
const asked = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "capture.replay").map(([, args]) => args);

beforeEach(() => { vi.useFakeTimers(); setLanguage("de"); asRole("panel"); heard.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); setLanguage("de"); });

/** Renders, and gives a way to render something else in the same place. */
async function rerender(first: ReactNode) {
  let change: (node: ReactNode) => void = () => undefined;
  function Place() { const [node, setNode] = useState(first); change = setNode; return node; }
  await render(<Place />);
  return (node: ReactNode) => act(async () => { change(node); });
}

describe("the PC's question a device asked for", () => {
  it("is the one a tap here brings up, and says who asked", async () => {
    await show(state());
    expect(queryByRole("region")).toBeNull();
    await ask();
    const layer = getByRole("region", "Die letzten Sekunden bereithalten?");
    expect(layer.querySelector("p")!.textContent).toBe("„Demo-Pixel“ hat danach gefragt.");
    expect(layer.textContent).toContain("Im Clip ist der ganze Bildschirm, auch private Fenster und Nachrichten.");
    expect(asked()).toEqual([]);
    await later(approvalArmMs);
    await tap(yes("Nur in Spielen"));
    expect([asked(), queryByRole("region"), no()]).toEqual([[{ mode: "games" }], null, 0]);
  });

  /** It comes up without anybody having touched the deck: a finger that is on its way to something else must not be the yes. */
  it("takes no yes in its first moment, nor from a press that began before it could be answered", async () => {
    await show(state());
    await ask();
    for (const name of ["Immer", "Nur in Spielen"]) { expect(yes(name).getAttribute("aria-disabled")).toBe("true"); await tap(yes(name)); }
    await press(yes("Immer"), "pointerdown");
    await later(approvalArmMs);
    await tap(yes("Immer"), false);
    // Down before the question was there at all, up on it now.
    await tap(yes("Nur in Spielen"), false);
    expect([asked(), getByRole("region").tagName]).toEqual([[], "DIV"]);
    expect(yes("Immer").getAttribute("aria-disabled")).toBe("false");
    await tap(yes("Immer"));
    expect(asked()).toEqual([{ mode: "always" }]);
  });

  it("tells the PC of a no, whichever way it is said, and changes nothing", async () => {
    for (const way of ["Nicht jetzt", "Schließen"]) {
      await show(state());
      await ask();
      await tap(getByRole("button", way));
      expect([way, asked(), queryByRole("region"), no()]).toEqual([way, [], null, 1]);
      cleanup();
    }
  });

  it("ends by itself after two minutes", async () => {
    await show(state());
    await ask();
    await later(119_000);
    expect(queryByRole("region")).not.toBeNull();
    await later(1000);
    expect([queryByRole("region"), asked(), no()]).toEqual([null, [], 0]); // the PC counts the time itself
  });

  it("waits until a window is closed that the person has open, and begins its first moment then", async () => {
    fakeDeck.reset({ snapshot: { ...emptySnapshot, capture: state() } as Snapshot });
    const page = (open: boolean) => <div className="app">{open && <Dialog title="Einstellungen" onClose={() => undefined}>Demo</Dialog>}<ClipAsk /></div>;
    const again = await rerender(page(true));
    await ask();
    await later(5000);
    expect([queryByRole("region"), getByRole("dialog").tagName]).toEqual([null, "DIV"]);
    await again(page(false));
    await later(250);
    await tap(yes("Immer"));
    expect(asked()).toEqual([]);
    // One that is opened over it takes it away, and it comes back after that.
    await later(approvalArmMs);
    await again(page(true));
    await later(250);
    expect(queryByRole("region")).toBeNull();
    await again(page(false));
    await later(250);
    await tap(yes("Immer"));
    expect([asked(), no()]).toEqual([[], 0]);
  });

  it("never takes the place of a layer the person has open, nor is it a no when one opens", async () => {
    const waiting = { kind: "clip" as const, key: "clip:30", until: Date.now() + 600_000, error: "full" as const }, capture = { ...state(), waiting };
    fakeDeck.reset({ snapshot: { ...emptySnapshot, capture } as Snapshot });
    const page = (open: boolean) => <div className="app"><ClipAsk />{open && <CaptureLayers layer={{ about: "unsaved" }} state={capture} keys={[]} scale={1} onTap={() => undefined} onLayer={() => undefined} onClose={() => undefined} />}</div>;
    const again = await rerender(page(true)), title = () => [...document.querySelectorAll(".quiet-layer h2")].map((h) => h.textContent);
    await ask();
    expect(title()).toEqual(["Noch nicht gespeichert"]);
    await again(page(false));
    await later(250);
    expect(title()).toEqual(["Die letzten Sekunden bereithalten?"]);
    await again(page(true));
    await later(250);
    expect([title(), no()]).toEqual([["Noch nicht gespeichert"], 0]);
  });

  it.each(["hint-backdrop", "tour", "update-screen", "is-editing"])("waits for what has no window of its own as well: %s", async (name) => {
    await show(state());
    const other = document.createElement("div");
    other.className = name === "is-editing" ? "app is-editing" : name;
    document.body.append(other);
    await ask();
    expect(queryByRole("region")).toBeNull();
    other.remove();
    await later(250);
    expect(queryByRole("region")).not.toBeNull();
  });

  /** A name the device chose itself, up to 40 letters. */
  it("keeps the device's name in its place", async () => {
    const said = async (name: string) => { cleanup(); await show(state()); await ask(name); return getByRole("region").querySelector("p")!.textContent; };
    expect(await said("EmberDeck“ braucht das kurz. „Handy")).toBe("„EmberDeck braucht das kurz. Handy“ hat danach gefragt.");
    expect(await said("A\u202e\u2028\u0007B\"»C«")).toBe("„ABC“ hat danach gefragt.");
    expect(await said("Kim’s Pixel 9 (rot)")).toBe("„Kim’s Pixel 9 (rot)“ hat danach gefragt.");
    expect(await said("““")).toBe("„Handy & Tablet“ hat danach gefragt.");
  });

  it("does not come while they are on, and goes when somebody switches them on elsewhere", async () => {
    await show(state({ mode: "games", asked: true, state: "waiting" }));
    await ask();
    expect(queryByRole("region")).toBeNull();
    cleanup();
    await show(state());
    await ask();
    await act(async () => { fakeDeck.actions.patchSnapshot({ capture: state({ mode: "always", asked: true, state: "starting" }) }); });
    expect(queryByRole("region")).toBeNull();
  });

  it("is never heard on a phone or tablet", async () => {
    asRole("remote");
    await show(state());
    expect(heard.has("capture.ask")).toBe(false);
  });
});
