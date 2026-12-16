// The volume tile and the mixer card on the PC and on a phone or tablet (first test on an iPhone: "+3" on the mixer card
// did not open, the small volume tile "Lautstärke 100 %" did nothing). On a device "+N" and the tile's name open the
// mixer as a sheet of rows (the PC's large mixer is a PC dialog); the tile sets the volume itself (a tap on the bar,
// arrow keys, − and +). Changing needs the tier "Bedienen": with "Nur ansehen" the values are read-only and the page
// says where to allow it, without sending anything. Invented devices and apps, handles like the host's.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act, type ReactNode } from "react";
import type { RemoteTierName } from "../commands";
import { setLanguage } from "../i18n";
import { normalizeSnapshot } from "../snapshotStore";
import { cssRules } from "../test/cssRules";
import { cleanup, click, getByRole, key, queryByRole, render } from "../test/dom";
import { setTransport } from "../transport";
import type { Snapshot, Widget, WidgetKind } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { WidgetContent } from "../widgets";
import { commandWay, refusedText } from "./grants";
import { createPreviewLink, type LinkState, type RemoteLink } from "./remoteLink";
import { RemoteLinkContext } from "./useLink";

/** The way to "Bedienen" for this device, as every refusal on the page names it (R43, grants.ts), with its stored name. */
const controlHint = "Für dieses Gerät nicht freigegeben – am PC unter Geräte & Layouts → „Testgerät“ → Rechte → Bedienen freigeben.";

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
  const state = { role: "remote", pcControl: null, discordControl: null, agentApprovals: null, state: "open", paired: true, pairing: false, compare: null, problem: null,
    scopes: ["system", "media"], secure: false, tier, name: "Testgerät", haScripts: false, pcActions: false, lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const widget = (kind: WidgetKind): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 2, h: 2, config: {} });
const onOpen = vi.fn();
/** The phone page around a widget as RemoteApp provides it: the link and the refusal texts from its rights. */
function onPage(link: RemoteLink, children: ReactNode) {
  const refusal = (method: string) => refusedText(link.get(), commandWay(method, link.get()));
  return <RemoteLinkContext.Provider value={link}><RefusalTextContext.Provider value={refusal}>{children}</RefusalTextContext.Provider></RemoteLinkContext.Provider>;
}
/** A widget as Grid draws it: with onOpen (on a device App ignores it: there is no PC dialog to open). */
const show = (kind: WidgetKind, tier?: RemoteTierName | null) => render(tier === undefined
  ? <WidgetContent widget={widget(kind)} onOpen={onOpen} />
  : onPage(fakeLink(tier), <WidgetContent widget={widget(kind)} onOpen={onOpen} />));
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

  it("counts its strips in screen pixels on a smaller level of the card's body, so every level shows the same (fit fix FF4)", async () => {
    // remote.css draws the level z70 at zoom .7: 378 CSS px of strips are 265 px on the screen. Counted in CSS px the
    // level had room for a strip more and stayed (phone fit bench: mixer 289 × 364 "fits only at zoom .7").
    onDevice("remote");
    const strips = (el: HTMLElement) => el.classList.contains("mix-strips");
    const rect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return strips(this) ? 378 : 0; });
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) { return strips(this) ? 378 : 0; });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return strips(this) ? { x: 0, y: 0, left: 0, top: 0, width: 265, height: 200, right: 265, bottom: 200, toJSON: () => ({}) } as DOMRect : rect.call(this);
    });
    try {
      await render(onPage(fakeLink("control"), <div className="widget-body" data-fit="z70"><WidgetContent widget={widget("mixer")} onOpen={onOpen} /></div>));
      // 265 px: three places – output and microphone, the rest behind "+4" (as at the full level; CSS px gave four).
      expect([...document.querySelectorAll(".mix-strip .mix-title")].map((n) => n.textContent)).toEqual(["Ausgabe", "Mikro"]);
      getByRole("button", "4 weitere im Mixer öffnen");
    } finally { vi.restoreAllMocks(); }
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

describe("the sheet and the connection state", () => {
  // Integration item 3: the connection state lies on a layer above the dashboard and steps aside for every sheet and
  // dialog (remote.css, user test finding 12); before the merge it lay on the mixer sheet's close button. The open sheet
  // has to be one of the things the rule names, and nothing of it is left once it closes.
  const rule = cssRules(readFileSync(join(__dirname, "remote.css"), "utf8"), "remote.css")
    .find((r) => r.selector.endsWith(".remote-link-state") && r.declarations.some((d) => d.prop === "opacity" && d.value === "0"));
  const opened = /:has\((.*)\)\s+\.remote-link-state$/.exec(rule?.selector ?? "")?.[1].split(",").map((s) => s.trim()) ?? [];
  const asideFor = () => opened.filter((selector) => document.querySelector(selector));

  it("takes the connection state aside while the mixer sheet is open", async () => {
    expect(opened.length).toBeGreaterThan(2);
    onDevice("remote");
    await show("mixer", "control");
    expect(asideFor()).toEqual([]);
    await click(getByRole("button", /weitere im Mixer öffnen$/));
    const open = sheet()!;
    expect(asideFor().length).toBeGreaterThan(0);
    expect(asideFor().every((selector) => open.matches(selector) || open.querySelector(selector))).toBe(true);
    await click(getByRole("button", "Schließen", open));
    expect(asideFor()).toEqual([]);
  });
});

describe("the sideways bar and scrolling (review U3, I2)", () => {
  /** A bar of the sheet whose track spans x 100-300. */
  const bar = (name: string) => {
    const slider = getByRole("slider", name, sheet()!);
    slider.querySelector<HTMLElement>(".volume-slider-track")!.getBoundingClientRect = () =>
      ({ left: 100, width: 200, right: 300, top: 0, bottom: 6, height: 6, x: 100, y: 0, toJSON: () => ({}) });
    return slider;
  };
  const pointer = (target: Element, type: string, x: number, y: number) =>
    act(async () => { target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 7 })); });
  const openSheet = async (tier: RemoteTierName) => {
    onDevice("remote");
    await show("mixer", tier);
    await click(getByRole("button", /weitere im Mixer öffnen$/));
  };

  it("a scroll that starts on a bar changes nothing (the browser takes it over: pointercancel)", async () => {
    await openSheet("control");
    const spotify = bar("Spotify Lautstärke");
    await pointer(spotify, "pointerdown", 290, 10);
    await pointer(spotify, "pointercancel", 290, 10);
    await pointer(spotify, "pointerdown", 290, 10);
    await pointer(spotify, "pointermove", 292, 40);
    await pointer(spotify, "pointercancel", 292, 40);
    expect(calls()).toEqual([]);
    expect(spotify.getAttribute("aria-valuenow")).toBe("60");
  });

  it("a sideways drag follows the finger once it is clearly sideways; a tap sets the level when the finger lifts", async () => {
    await openSheet("control");
    const spotify = bar("Spotify Lautstärke");
    await pointer(spotify, "pointerdown", 220, 10);
    // A few pixels are no drag yet.
    await pointer(spotify, "pointermove", 223, 11);
    expect(calls()).toEqual([]);
    await pointer(spotify, "pointermove", 260, 12);
    expect(calls()).toEqual([{ deviceId: OUT, sessionId: "hSESSIONMUSIK0002", volume: 0.8 }]);
    await pointer(spotify, "pointerup", 260, 12);
    expect(calls()).toHaveLength(1);
    // A tap: nothing on the way down, the level once on the way up.
    await pointer(spotify, "pointerdown", 150, 10);
    expect(calls()).toHaveLength(1);
    await pointer(spotify, "pointerup", 150, 10);
    expect(calls().at(-1)).toEqual({ deviceId: OUT, sessionId: "hSESSIONMUSIK0002", volume: 0.25 });
  });

  it("a mouse moving without a pressed button ends the gesture: hovering never sets a level (integration item 5)", async () => {
    await openSheet("control");
    const spotify = bar("Spotify Lautstärke");
    const mouse = (type: string, x: number, buttons: number) =>
      act(async () => { spotify.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: 10, pointerId: 9, pointerType: "mouse", buttons })); });
    // Pressed on the bar, let go outside it (no pointerup here), then back over the bar without a button.
    await mouse("pointerdown", 220, 1);
    await mouse("pointermove", 280, 0);
    await mouse("pointermove", 120, 0);
    await mouse("pointerup", 120, 0);
    expect(calls()).toEqual([]);
    expect(spotify.getAttribute("aria-valuenow")).toBe("60");
    // A drag with the button held still follows the mouse.
    await mouse("pointerdown", 220, 1);
    await mouse("pointermove", 260, 1);
    expect(calls()).toEqual([{ deviceId: OUT, sessionId: "hSESSIONMUSIK0002", volume: 0.8 }]);
    await mouse("pointerup", 260, 0);
    expect(calls()).toHaveLength(1);
  });

  it("with “Nur ansehen” a scroll over a bar says nothing; only a tap or a sideways drag gets the hint", async () => {
    await openSheet("view");
    const spotify = bar("Spotify Lautstärke");
    await pointer(spotify, "pointerdown", 290, 10);
    await pointer(spotify, "pointermove", 291, 40);
    await pointer(spotify, "pointercancel", 291, 40);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    await pointer(spotify, "pointerdown", 150, 10);
    await pointer(spotify, "pointerup", 150, 10);
    expect(fakeDeck.actions.toast).toHaveBeenCalledTimes(1);
    expect(calls()).toEqual([]);
  });
});

describe("the preview of a device", () => {
  it("shows the volume read-only for a “Nur ansehen” device, as the device does (review U3, I3)", async () => {
    const handlers: ((e: MessageEvent) => void)[] = [];
    const parent = { postMessage: vi.fn() };
    const page = { parent, location: { origin: "https://emberdeck.local" }, addEventListener: (_: string, h: (e: MessageEvent) => void) => handlers.push(h), localStorage: undefined };
    const link = createPreviewLink(page as unknown as Window);
    setTransport(link.transport, "preview");
    for (const h of handlers) h({ origin: "https://emberdeck.local", source: parent, data: { t: "scopes", scopes: ["media"], name: "Testgerät", tier: "view", haScripts: false, pcActions: false } } as unknown as MessageEvent);
    await render(onPage(link, <WidgetContent widget={widget("volume")} onOpen={onOpen} />));
    expect(getByRole("slider", "Lautstärke").getAttribute("aria-disabled")).toBe("true");
    expect(document.body.textContent).toContain("Nur ansehen");
    await click(getByRole("button", "Lautstärke erhöhen"));
    expect(calls()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(controlHint);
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

  it("names the device and the way in English too (integration, R43)", async () => {
    setLanguage("en");
    try {
      onDevice("remote");
      await show("volume", "view");
      await click(getByRole("button", "Increase Volume"));
      expect(calls()).toEqual([]);
      expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Not shared with this device – enable it on the PC under Devices & layouts → “Testgerät” → Rights → Control.");
    } finally { setLanguage("de"); }
  });
});
