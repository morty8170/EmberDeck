// "Am PC fragen" on a phone or tablet: the PC's own question comes up on the dashboard (ClipAsk.tsx), says who asked, and only the yes given
// there switches anything on.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
const heard = vi.hoisted(() => new Map<string, (value: unknown) => void>());
vi.mock("../bridge", async (original) => ({ ...(await original<object>()), subscribe: (name: string, listener: (value: unknown) => void) => { heard.set(name, listener); return () => heard.delete(name); } }));
import { setLanguage } from "../i18n";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, click, getByRole, queryByRole, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import type { Snapshot } from "../types";
import { ClipAsk } from "./ClipAsk";
import type { CaptureState } from "./captureTypes";

const state = (replay: Partial<CaptureState["replay"]> = {}): CaptureState => ({ shots: "ok", clips: "unchecked", screens: [], missing: [], game: false, busy: null, result: null, waiting: null, last: null, since: 0, count: 0,
  replay: { mode: "off", asked: false, state: "off", holds: 30, memory: 200, ...replay } });
const show = async (capture: CaptureState) => { fakeDeck.reset({ snapshot: { ...emptySnapshot, capture } as Snapshot }); await render(<div className="app"><ClipAsk /></div>); };
const ask = async (device = "Demo-Pixel") => { await act(async () => { heard.get("capture.ask")?.({ device }); }); await settle(); };
const asked = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "capture.replay").map(([, args]) => args);

beforeEach(() => { setLanguage("de"); asRole("panel"); heard.clear(); });
afterEach(() => { cleanup(); setLanguage("de"); });

describe("the PC's question a device asked for", () => {
  it("is the one a tap here brings up, and says who asked", async () => {
    await show(state());
    expect(queryByRole("region")).toBeNull();
    await ask();
    const layer = getByRole("region", "Die letzten Sekunden bereithalten?");
    expect(layer.querySelector("p")!.textContent).toBe("„Demo-Pixel“ hat danach gefragt.");
    expect(layer.textContent).toContain("Im Clip ist der ganze Bildschirm, auch private Fenster und Nachrichten.");
    expect(asked()).toEqual([]);
    await click(getByRole("button", "Nur in Spielen", layer));
    expect([asked(), queryByRole("region")]).toEqual([[{ mode: "games" }], null]);
  });

  it("changes nothing with a no, and comes again when somebody asks again", async () => {
    await show(state());
    await ask();
    await click(getByRole("button", "Nicht jetzt"));
    expect([asked(), queryByRole("region")]).toEqual([[], null]);
    await ask();
    expect(getByRole("region")).toBeTruthy();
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
