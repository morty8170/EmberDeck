// The volume tile and the mixer card on the PC and on a phone or tablet (first test on an iPhone: "+3" on the mixer card
// did not open, the small volume tile "Lautstärke 100 %" did nothing). On a device every way opens the mixer as a sheet
// of rows (the PC's large mixer is a PC dialog). Changing needs the tier "Bedienen": with "Nur ansehen" the values are
// read-only and the page says where to allow it, without sending anything. Invented devices and apps, handles like the
// host's. The cards themselves: widgets/volumeDirect.test.tsx and mixerDirect.test.tsx.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act, type ReactNode } from "react";
import type { RemoteTierName } from "../commands";
import { setLanguage } from "../i18n";
import { normalizeSnapshot } from "../snapshotStore";
import { appSet } from "../test/audioCard";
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
const controlHint = "Für dieses Gerät nicht freigegeben – am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → Bedienen freigeben.";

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
      { id: "hSESSIONCHAT00003", name: "Discord", deviceId: OUT, volume: 0.9, mute: false, playing: true },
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
const sheet = () => queryByRole("dialog", "Audiomixer");
/** On a card that shows every channel. */
const openSheet = async () => click(getByRole("button", "Mixer öffnen"));

beforeEach(() => {
  onOpen.mockReset();
  fakeDeck.reset({ snapshot: snapshot() });
});
afterEach(() => { cleanup(); onDevice("panel"); });

describe("the mixer card", () => {
  it("“+N” opens the PC's large mixer on the PC", async () => {
    onDevice("panel");
    await render(<WidgetContent widget={{ ...widget("mixer"), config: { hideTitle: true } }} onOpen={onOpen} />);
    // No room at all in a test: the card without a title line has "+N" as a strip (with one, MixerHead.tsx says it).
    await click(getByRole("button", /weitere im Mixer öffnen$/));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(sheet()).toBeNull();
  });

  it("opens every channel of the card as a sheet on a phone, and each row sets its volume", async () => {
    onDevice("remote");
    await show("mixer", "control");
    await openSheet();
    expect(onOpen).not.toHaveBeenCalled();
    const dialog = sheet()!;
    // Output, the four apps the card's choice shows and the microphone, each with its bar.
    expect([...dialog.querySelectorAll(".fader-name")].map((n) => n.textContent)).toEqual(["Ausgabe", "Discord", "Firefox", "Spotify", "Testspiel", "Mikro"]);
    // One output: nothing to say about it.
    expect(dialog.querySelector(".fader-detail")).toBeNull();
    const spotify = getByRole("slider", "Spotify Lautstärke", dialog);
    expect(spotify.getAttribute("aria-valuenow")).toBe("60");
    await key(spotify, "ArrowRight");
    await key(spotify, "PageDown");
    expect(calls()).toEqual([
      appSet("hSESSIONMUSIK0002", 0.61),
      appSet("hSESSIONMUSIK0002", 0.51),
    ]);
    await click(getByRole("button", "Firefox stummschalten", dialog));
    expect(calls().at(-1)).toEqual(appSet("hSESSIONWEB000004", { mute: true }));
    await click(getByRole("button", "Schließen", dialog));
    expect(sheet()).toBeNull();
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });

  it("with “Nur ansehen” the sheet and the card show the levels read-only and say where to allow it", async () => {
    onDevice("remote");
    await show("mixer", "view");
    await openSheet();
    const dialog = sheet()!;
    expect(dialog.textContent).toContain(controlHint);
    await key(getByRole("slider", "Spotify Lautstärke", dialog), "ArrowRight");
    await click(getByRole("button", "Firefox stummschalten", dialog));
    expect(calls()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(controlHint);
    expect(getByRole("slider", "Spotify Lautstärke", dialog).getAttribute("aria-valuenow")).toBe("60");
    // The card's own channels say the same.
    await click(getByRole("button", "Schließen", dialog));
    await click(getByRole("button", "Ausgabe stummschalten"));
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
    await openSheet();
    const open = sheet()!;
    expect(asideFor().length).toBeGreaterThan(0);
    expect(asideFor().every((selector) => open.matches(selector) || open.querySelector(selector))).toBe(true);
    await click(getByRole("button", "Schließen", open));
    expect(asideFor()).toEqual([]);
  });
});

describe("the sideways bar and scrolling (review U3, I2)", () => {
  /** A row of the sheet, 200 px wide: its whole surface is the bar. */
  const bar = (name: string) => {
    const row = getByRole("slider", name, sheet()!).closest<HTMLElement>(".mix-channel")!;
    row.getBoundingClientRect = () => ({ left: 100, width: 200, right: 300, top: 0, bottom: 60, height: 60, x: 100, y: 0, toJSON: () => ({}) });
    return row;
  };
  const level = () => getByRole("slider", "Spotify Lautstärke", sheet()!).getAttribute("aria-valuenow");
  const pointer = (target: Element, type: string, x: number, y: number, more: PointerEventInit = {}) =>
    act(async () => { target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 7, isPrimary: true, pointerType: "touch", ...more })); });
  const showSheet = async (tier: RemoteTierName) => {
    onDevice("remote");
    await show("mixer", tier);
    await openSheet();
  };

  it("a scroll that starts on a bar changes nothing (the browser takes it over: pointercancel)", async () => {
    await showSheet("control");
    const spotify = bar("Spotify Lautstärke");
    // Up and down is the browser's: the list scrolls.
    expect(spotify.style.touchAction).toBe("pan-y");
    await pointer(spotify, "pointerdown", 290, 10);
    await pointer(spotify, "pointercancel", 290, 10);
    await pointer(spotify, "pointerdown", 290, 10);
    await pointer(spotify, "pointermove", 292, 40);
    await pointer(spotify, "pointercancel", 292, 40);
    expect(calls()).toEqual([]);
    expect(level()).toBe("60");
  });

  it("a sideways drag follows the finger from where it starts once it is clearly sideways; a tap changes no level", async () => {
    await showSheet("control");
    const spotify = bar("Spotify Lautstärke");
    await pointer(spotify, "pointerdown", 220, 10);
    // A few pixels are no drag yet.
    await pointer(spotify, "pointermove", 223, 11);
    expect(calls()).toEqual([]);
    // 10 px make it a pull, 40 of 200 are 20 %.
    await pointer(spotify, "pointermove", 270, 10);
    expect(level()).toBe("80");
    await pointer(spotify, "pointerup", 270, 10);
    expect(calls().at(-1)).toEqual(appSet("hSESSIONMUSIK0002", 0.8));
    const sent = calls().length;
    // A tap never jumps to a level; it mutes, which is the row's own button (mixerDirect.test.tsx).
    await pointer(spotify, "pointerdown", 150, 10);
    await pointer(spotify, "pointerup", 150, 10);
    await click(spotify);
    expect(calls()).toHaveLength(sent);
  });

  it("a mouse moving without a pressed button never sets a level (integration item 5)", async () => {
    await showSheet("control");
    const spotify = bar("Spotify Lautstärke");
    const mouse = (type: string, x: number, buttons: number) => pointer(spotify, type, x, 10, { pointerId: 9, pointerType: "mouse", buttons });
    // Pressed on the bar, let go outside it (no pointerup here), then back over the bar without a button.
    await mouse("pointerdown", 220, 1);
    await mouse("pointerout", 301, 1);
    await mouse("pointermove", 280, 0);
    await mouse("pointermove", 120, 0);
    await mouse("pointerup", 120, 0);
    expect(calls()).toEqual([]);
    expect(level()).toBe("60");
    // A drag with the button held still follows the mouse.
    await mouse("pointerdown", 220, 1);
    await mouse("pointermove", 270, 1);
    await mouse("pointerup", 270, 0);
    expect(calls().at(-1)).toEqual(appSet("hSESSIONMUSIK0002", 0.8));
  });

  it("with “Nur ansehen” a scroll over a bar says nothing; only a sideways drag gets the hint", async () => {
    await showSheet("view");
    const spotify = bar("Spotify Lautstärke");
    await pointer(spotify, "pointerdown", 290, 10);
    await pointer(spotify, "pointermove", 291, 40);
    await pointer(spotify, "pointercancel", 291, 40);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    await pointer(spotify, "pointerdown", 220, 10);
    await pointer(spotify, "pointermove", 260, 10);
    await pointer(spotify, "pointerup", 260, 10);
    expect(fakeDeck.actions.toast).toHaveBeenCalledTimes(1);
    expect(calls()).toEqual([]);
    expect(level()).toBe("60");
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
    expect(getByRole("img", "Nur ansehen")).toBeTruthy();
    await click(getByRole("button", "Ausgabe stummschalten"));
    expect(calls()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(controlHint);
  });
});

describe("the volume tile", () => {
  it("uses the local mixer even when Grid passed its desktop opener, and turns down a full output", async () => {
    onDevice("remote");
    const state = snapshot(false);
    state.audio!.devices[0].volume = 1;
    fakeDeck.reset({ snapshot: state });
    await show("controls", "control");
    await click(getByRole("button", "Mixer öffnen"));
    expect(onOpen).not.toHaveBeenCalled();
    expect(sheet()).toBeTruthy();
    const slider = sheet()!.querySelector<HTMLElement>('[role="slider"][aria-valuenow="100"]')!;
    await key(slider, "ArrowLeft");
    expect(calls()[0]).toMatchObject({ deviceId: OUT, volume: 0.99 });
  });
  /** A card of a usual size (px). */
  const roomy = () => { vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(240); vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(200); };
  afterEach(() => { vi.restoreAllMocks(); });

  it("sets the volume on the PC with the keys; its own button opens the mixer", async () => {
    onDevice("panel");
    roomy();
    await show("volume");
    await key(getByRole("slider", "Lautstärke"), "ArrowRight");
    await key(getByRole("slider", "Lautstärke"), "ArrowRight");
    expect(calls()).toEqual([{ deviceId: OUT, volume: 0.51 }, { deviceId: OUT, volume: 0.52 }]);
    // The level follows at once (before Windows confirms it).
    expect(getByRole("slider", "Lautstärke").getAttribute("aria-valuenow")).toBe("52");
    await click(getByRole("button", "Mixer öffnen"));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(sheet()).toBeNull();
  });

  it("a muted output is unmuted by a change, as in Windows", async () => {
    onDevice("panel");
    roomy();
    fakeDeck.reset({ snapshot: snapshot(true) });
    await show("volume");
    expect(getByRole("button", "Ausgabe: Stummschaltung aufheben").getAttribute("aria-pressed")).toBe("true");
    await key(getByRole("slider", "Lautstärke"), "ArrowUp");
    expect(calls()).toEqual([{ deviceId: OUT, volume: 0.51, mute: false }]);
  });

  it("works on a phone with “Bedienen”: the card sends audio.set with the output's handle, its button opens the mixer sheet", async () => {
    onDevice("remote");
    await show("volume", "control");
    await key(getByRole("slider", "Lautstärke"), "ArrowUp");
    expect(calls()).toEqual([{ deviceId: OUT, volume: 0.51 }]);
    await openSheet();
    expect(onOpen).not.toHaveBeenCalled();
    expect(sheet()).not.toBeNull();
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });

  it("names the device and the way in English too (integration, R43)", async () => {
    setLanguage("en");
    try {
      onDevice("remote");
      await show("volume", "view");
      await click(getByRole("button", "Mute Output"));
      expect(calls()).toEqual([]);
      expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Not shared with this device – enable it on the PC under Phone & tablet → “Testgerät” → Settings → Rights → Control.");
    } finally { setLanguage("de"); }
  });
});
