// The volume tile and the mixer card on the PC and on a phone or tablet (first test on an iPhone: "+3" on the mixer card
// did not open, the small volume tile "Lautstärke 100 %" did nothing). On a device "+N" and the tile's name open the
// mixer as a sheet of rows (the PC's large mixer is a PC dialog); the tile sets the volume itself (a tap on the bar,
// arrow keys, − and +). Changing needs the tier "Bedienen": with "Nur ansehen" the values are read-only and the page
// says where to allow it, without sending anything. Invented devices and apps, handles like the host's.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act } from "react";
import type { RemoteTierName } from "../commands";
import { normalizeSnapshot } from "../snapshotStore";
import { cleanup, click, getByRole, key, queryByRole, render } from "../test/dom";
import { setTransport } from "../transport";
import type { Snapshot, Widget, WidgetKind } from "../types";
import { WidgetContent } from "../widgets";
import { controlHint } from "./deviceControl";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteLinkContext } from "./useLink";

const OUT = "hOUTPUT000000000a", MIC = "hMICROPHONE00000b";
const snapshot = (mute = false): Snapshot => normalizeSnapshot({
  audio: {
    devices: [
      { id: OUT, name: "Lautsprecher (Testgerät)", flow: "Render", active: true, volume: 0.5, mute },
      { id: MIC, name: "Mikrofon (Testgerät)", flow: "Capture", active: true, volume: 0.8, mute: false },
    ],
    sessions: [
      { id: "hSESSIONSPIEL0001", name: "Testspiel", deviceId: OUT, volume: 1, mute: false, playing: true },
      { id: "hSESSIONMUSIK0002", name: "Spotify", deviceId: OUT, volume: 0.6, mute: false, playing: true },
      { id: "hSESSIONCHAT00003", name: "Discord", deviceId: OUT, volume: 0.9, mute: false, playing: false },
      { id: "hSESSIONWEB000004", name: "Firefox", deviceId: OUT, volume: 0.4, mute: false, playing: true },
    ],
  },
} as unknown as Partial<Snapshot>);

function fakeLink(tier: RemoteTierName | null): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null,
    scopes: ["system", "media"], secure: false, tier, lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const widget = (kind: WidgetKind): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 2, h: 2, config: {} });
const onOpen = vi.fn();
/** A widget as Grid draws it: with onOpen (on a device App ignores it: there is no PC dialog to open). */
const show = (kind: WidgetKind, tier?: RemoteTierName | null) => render(tier === undefined
  ? <WidgetContent widget={widget(kind)} onOpen={onOpen} />
  : <RemoteLinkContext.Provider value={fakeLink(tier)}><WidgetContent widget={widget(kind)} onOpen={onOpen} /></RemoteLinkContext.Provider>);
const onDevice = (role: "remote" | "panel") => setTransport({ kind: role === "panel" ? "webview" : "socket", send: () => undefined,
  onMessage: () => undefined, ready: () => true, onState: (fn: (state: "open") => void) => { fn("open"); return () => undefined; } } as never, role);
const calls = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "audio.set").map(([, args]) => args);
const sheet = () => queryByRole("dialog", "Dein Audiomixer");

beforeEach(() => {
  onOpen.mockReset();
  fakeDeck.reset({ snapshot: snapshot() });
});
afterEach(() => { cleanup(); onDevice("panel"); });

describe("the mixer card", () => {
  it("“+N” opens the PC's large mixer on the PC", async () => {
    onDevice("panel");
    await show("mixer");
    await click(getByRole("button", /weitere im Mixer öffnen$/));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(sheet()).toBeNull();
  });

  it("“+N” opens every channel of the card as a sheet on a phone, and each row sets its volume", async () => {
    onDevice("remote");
    await show("mixer", "control");
    const more = getByRole("button", /weitere im Mixer öffnen$/);
    await click(more);
    expect(onOpen).not.toHaveBeenCalled();
    const dialog = sheet()!;
    expect(dialog).not.toBeNull();
    // Output, the four apps the card's choice shows and the microphone, each with its bar.
    expect([...dialog.querySelectorAll(".device-mixer-row strong")].map((n) => n.textContent)).toEqual(["Ausgabe", "Testspiel", "Spotify", "Discord", "Firefox", "Mikro"]);
    const spotify = getByRole("slider", "Spotify Lautstärke", dialog);
    expect(spotify.getAttribute("aria-valuenow")).toBe("60");
    await key(spotify, "ArrowRight");
    await key(spotify, "PageDown");
    expect(calls()).toEqual([
      { deviceId: OUT, sessionId: "hSESSIONMUSIK0002", volume: 0.61 },
      { deviceId: OUT, sessionId: "hSESSIONMUSIK0002", volume: 0.51 },
    ]);
    // A tap on the bar sets that level (a sideways move would follow the finger).
    const output = getByRole("slider", "Master-Lautstärke", dialog);
    const track = output.querySelector<HTMLElement>(".volume-slider-track")!;
    track.getBoundingClientRect = () => ({ left: 100, width: 200, right: 300, top: 0, bottom: 6, height: 6, x: 100, y: 0, toJSON: () => ({}) });
    await act(async () => { output.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 250, pointerId: 1 })); });
    await act(async () => { output.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientX: 250, pointerId: 1 })); });
    // Sent once for one tap (not again when the finger lifts).
    expect(calls().slice(2)).toEqual([{ deviceId: OUT, volume: 0.75 }]);
    await click(getByRole("button", "Firefox stummschalten", dialog));
    expect(calls().at(-1)).toEqual({ deviceId: OUT, sessionId: "hSESSIONWEB000004", mute: true });
    // Closes with its button, the focus goes back to “+N”.
    await click(getByRole("button", "Schließen", dialog));
    expect(sheet()).toBeNull();
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });

  it("with “Nur ansehen” the sheet and the card show the levels read-only and say where to allow it", async () => {
    onDevice("remote");
    await show("mixer", "view");
    await click(getByRole("button", /weitere im Mixer öffnen$/));
    const dialog = sheet()!;
    expect(dialog.textContent).toContain(controlHint);
    const spotify = getByRole("slider", "Spotify Lautstärke", dialog);
    expect(spotify.getAttribute("aria-disabled")).toBe("true");
    await key(spotify, "ArrowRight");
    await click(getByRole("button", "Firefox stummschalten", dialog));
    expect(calls()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(controlHint);
    // The card's own fader says the same.
    await click(getByRole("button", "Schließen", dialog));
    const fader = getByRole("slider", "Master-Lautstärke");
    expect(fader.getAttribute("aria-disabled")).toBe("true");
    await act(async () => { fader.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientY: 10, pointerId: 2 })); });
    expect(calls()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledTimes(3);
  });
});

describe("the volume tile", () => {
  it("sets the volume on the PC with − and + and the bar; its name still opens the mixer", async () => {
    onDevice("panel");
    await show("volume");
    expect(getByRole("button", "Lautstärke 50 %, Mixer öffnen")).toBeTruthy();
    await click(getByRole("button", "Lautstärke erhöhen"));
    await click(getByRole("button", "Lautstärke erhöhen"));
    await click(getByRole("button", "Lautstärke verringern"));
    await key(getByRole("slider", "Lautstärke"), "ArrowRight");
    expect(calls()).toEqual([{ deviceId: OUT, volume: 0.55 }, { deviceId: OUT, volume: 0.6 }, { deviceId: OUT, volume: 0.55 }, { deviceId: OUT, volume: 0.56 }]);
    // The level follows at once (before Windows confirms it).
    expect(getByRole("slider", "Lautstärke").getAttribute("aria-valuenow")).toBe("56");
    await click(getByRole("button", "Lautstärke 56 %, Mixer öffnen"));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(sheet()).toBeNull();
  });

  it("a muted output is unmuted by a change, as in Windows", async () => {
    onDevice("panel");
    fakeDeck.reset({ snapshot: snapshot(true) });
    await show("volume");
    expect(getByRole("button", "Lautstärke Stumm, Mixer öffnen")).toBeTruthy();
    await click(getByRole("button", "Lautstärke erhöhen"));
    expect(calls()).toEqual([{ deviceId: OUT, volume: 0.55, mute: false }]);
  });

  it("works on a phone with “Bedienen”: the bar sends audio.set with the output's handle, the name opens the mixer sheet", async () => {
    onDevice("remote");
    await show("volume", "control");
    await click(getByRole("button", "Lautstärke erhöhen"));
    expect(calls()).toEqual([{ deviceId: OUT, volume: 0.55 }]);
    await click(getByRole("button", /^Lautstärke 55 %, Mixer öffnen$/));
    expect(onOpen).not.toHaveBeenCalled();
    expect(sheet()).not.toBeNull();
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });

  it("with “Nur ansehen” shows the volume read-only and says where to allow it, without sending", async () => {
    onDevice("remote");
    await show("volume", "view");
    expect(document.body.textContent).toContain("Nur ansehen");
    await click(getByRole("button", "Lautstärke erhöhen"));
    await key(getByRole("slider", "Lautstärke"), "ArrowUp");
    expect(calls()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(controlHint);
    expect(getByRole("slider", "Lautstärke").getAttribute("aria-disabled")).toBe("true");
  });
});
