// The device sheet: a modal dialog that takes the focus without a ring after a touch, keeps it inside, closes with
// Escape; the keep-awake help names the device setting first and the "hold on EmberDeck" modes as an addition.
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeviceNav } from "../App";
import { setLanguage } from "../i18n";
import { cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { DeviceSheet } from "./DeviceSheet";
import { forgetWorkedForTests, saysWorked } from "./workedNotice";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteLinkContext, useDeviceName } from "./useLink";

// The page's own address decides about the VPN (route.ts, tested with addresses in remoteAccess.test.tsx); here a switch.
const route = vi.hoisted(() => ({ vpn: false }));
vi.mock("./route", () => ({ onVpnRoute: () => route.vpn, isVpnHost: () => route.vpn }));

const nav: DeviceNav = { pages: [{ id: "p1", name: "Start", widgets: [] }, { id: "p2", name: "Seite 2", widgets: [] }], pageIndex: 0,
  goToPage: vi.fn(), mode: "standard", selectMode: vi.fn(), views: ["standard", "media"] };
const noWake = { available: false, held: false, toggle: vi.fn() };
const tab = (shift = false) => act(async () => {
  document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: shift, bubbles: true, cancelable: true }));
});

afterEach(() => cleanup());

describe("device sheet", () => {
  it("takes the focus onto the sheet itself, keeps it inside and closes with Escape", async () => {
    const close = vi.fn();
    await render(<DeviceSheet nav={nav} platform="iphone" wake={noWake} onClose={close} onForget={vi.fn()} />);
    const sheet = getByRole("dialog", "Dieses Gerät");
    expect(document.activeElement).toBe(sheet);
    // Shift+Tab from the sheet goes to its last control, Tab from the last back to the first.
    await tab(true);
    const buttons = [...sheet.querySelectorAll("button")];
    expect(document.activeElement).toBe(buttons.at(-1));
    await tab();
    expect(document.activeElement).toBe(buttons[0]);
    await act(async () => { sheet.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(close).toHaveBeenCalled();
  });

  it("names the automatic lock first and holding the device on EmberDeck only as an addition", async () => {
    await render(<DeviceSheet nav={nav} platform="iphone" wake={noWake} onClose={vi.fn()} onForget={vi.fn()} />);
    const help = document.querySelector(".remote-keep-awake")!;
    expect(help.querySelector("h3")?.textContent).toBe("Bildschirm wach halten");
    expect(help.textContent).toContain("Automatische Sperre: Nie.");
    // With that alone the phone would stay lit after the PC is off; iOS' own way back (tried on iOS 27).
    expect(help.textContent).toContain("Im Stromsparmodus sperrt iOS nach 30 Sekunden, auch bei „Nie“.");
    expect(help.querySelector("h4")?.textContent).toBe("Zusätzlich: Gerät auf EmberDeck festhalten");
    expect(help.textContent).toContain("Der Bildschirm geht damit trotzdem aus.");
    cleanup();
    // With a wake lock (secure context) the heading and the button do not say the same.
    await render(<DeviceSheet nav={nav} platform="android" wake={{ available: true, held: false, toggle: vi.fn() }} onClose={vi.fn()} onForget={vi.fn()} />);
    const lock = document.querySelector(".remote-keep-awake")!;
    expect(lock.querySelector("h3")?.textContent).toBe("Bildschirm");
    expect(lock.querySelector("button")?.textContent).toBe("Bildschirm wach halten");
  });

  it("says how the device is connected and whether that is encrypted: home network, VPN, cable", async () => {
    const said = async (patch: Partial<LinkState>, vpn = false) => {
      route.vpn = vpn;
      const state = { role: "remote", state: "open", secure: false, ...patch } as LinkState;
      const link = { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: vi.fn(), forget: vi.fn() };
      await render(<RemoteLinkContext.Provider value={link}><DeviceSheet nav={nav} platform="android" wake={noWake} onClose={vi.fn()} onForget={vi.fn()} /></RemoteLinkContext.Provider>);
      const part = document.querySelector(".remote-sheet-link"), words = part && [part.querySelector("h3")?.textContent, part.querySelector("p")?.textContent];
      cleanup();
      route.vpn = false;
      return words;
    };
    expect(await said({ secure: false })).toEqual(["Verbindung", "Unverschlüsselt (Heimnetz)"]);
    expect(await said({ secure: false }, true)).toEqual(["Verbindung", "Über VPN – verschlüsselt durch das VPN"]);
    // Only the link goes to the VPN address, the page keeps the one of home.
    expect(await said({ secure: false, road: true })).toEqual(["Verbindung", "Über VPN – verschlüsselt durch das VPN"]);
    expect(await said({ secure: true })).toEqual(["Verbindung", "Über das USB-Kabel"]);
    // The PC's own preview has no such link.
    expect(await said({ role: "preview" as LinkState["role"] })).toBeNull();
  });

  it("shows what the PC granted, read only, with where it is changed (R43)", async () => {
    const state: LinkState = { role: "remote", pcControl: null, discordControl: null, agentApprovals: null, state: "open", paired: true, pairing: false, compare: null, problem: null,
      scopes: ["system", "media", "discordVoice"], secure: false, tier: "control", name: "Testgerät", haScripts: false, pcActions: true,
      lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null };
    const link = { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: vi.fn(), forget: vi.fn() };
    await render(<RemoteLinkContext.Provider value={link}>
      <DeviceSheet nav={nav} platform="iphone" wake={noWake} onClose={vi.fn()} onForget={vi.fn()} /></RemoteLinkContext.Provider>);
    const rights = document.querySelector<HTMLElement>(".remote-sheet-rights")!;
    expect(rights.querySelector("h3")?.textContent).toBe("Was das Gerät darf");
    expect([...rights.querySelectorAll("dl > div")].map((row) => `${row.querySelector("dt")?.textContent}: ${row.querySelector("dd")?.textContent}`)).toEqual([
      "Rechte: Bedienen",
      "PC-Aktionen: an",
      "Home-Assistant-Skripte und Szenen: aus",
      "Datenbereiche: System, Medien, Discord-Sprachkanal",
      "Nicht freigegeben: Wetter, Spiele, Smart Home, KI-Agenten, Kalender, Notizen, Fotos, Meldungen, Steam-Freunde, Fenster",
    ]);
    expect(rights.querySelector("p")?.textContent).toBe("Ändern lässt sich das am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte.");
    // Read only: nothing to switch here.
    expect(rights.querySelectorAll("button, input")).toHaveLength(0);
  });

  it("names the place on the PC where a card is set up: nothing of that is on the device", async () => {
    const state = { role: "remote", name: "Testgerät" } as LinkState;
    const link = { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: vi.fn(), forget: vi.fn() };
    const says = async () => { await render(<RemoteLinkContext.Provider value={link}><DeviceSheet nav={nav} platform="iphone" wake={noWake} onClose={vi.fn()} /></RemoteLinkContext.Provider>); return document.querySelector(".remote-sheet-note")!.textContent; };
    expect(await says()).toBe("Karten änderst du am PC unter Handy & Tablet → „Testgerät“: Tippe auf eine Karte und dann auf „Einstellen“.");
    cleanup();
    setLanguage("en");
    expect(await says()).toBe("You change cards on the PC under Phone & tablet → “Testgerät”: tap a card, then “Configure”.");
    setLanguage("de");
  });

  it("switches the confirmations of a tap off and on, wherever the device may do something, and keeps it", async () => {
    localStorage.clear(); forgetWorkedForTests();
    const open = async (tier: LinkState["tier"], own = true) => {
      cleanup();
      const state = { role: "remote", name: "Testgerät", tier, scopes: [] as string[] } as unknown as LinkState;
      const link = { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: vi.fn(), forget: vi.fn() };
      await render(<RemoteLinkContext.Provider value={link}><DeviceSheet nav={nav} platform="iphone" wake={noWake} onClose={vi.fn()} onForget={own ? vi.fn() : undefined} /></RemoteLinkContext.Provider>);
      return queryByRole("switch", "Bestätigung nach dem Tippen");
    };
    // A device that only shows never confirms anything.
    expect(await open("view")).toBeNull();
    // The device centre's preview writes nothing into the panel's storage.
    expect(await open("launch", false)).toBeNull();
    // „Bedienen“ is enough: a window brought forward, a sleep timer, the OLED protection.
    expect((await open("control"))?.getAttribute("aria-checked")).toBe("true");
    expect(getByRole("switch", "Bestätigung nach dem Tippen").textContent).toContain("Sagt kurz, dass es geklappt hat, zum Beispiel „… wird gestartet“. Fehler siehst du immer.");
    expect((await open("launch"))?.getAttribute("aria-checked")).toBe("true");
    await click(getByRole("switch", "Bestätigung nach dem Tippen"));
    expect(getByRole("switch", "Bestätigung nach dem Tippen").getAttribute("aria-checked")).toBe("false");
    // Still so after the page was loaded anew.
    forgetWorkedForTests();
    expect(saysWorked()).toBe(false);
    expect((await open("launch"))?.getAttribute("aria-checked")).toBe("false");
    await click(getByRole("switch", "Bestätigung nach dem Tippen"));
    forgetWorkedForTests();
    expect([saysWorked(), localStorage.length]).toEqual([true, 0]);
  });

  it("shows no rights while the PC has not said them", async () => {
    await render(<DeviceSheet nav={nav} platform="iphone" wake={noWake} onClose={vi.fn()} onForget={vi.fn()} />);
    expect(document.querySelector(".remote-sheet-rights")).toBeNull();
  });

  it("gives other texts the device's name through useDeviceName, null outside the phone page", async () => {
    function Probe() { return <span>{useDeviceName() ?? "–"}</span>; }
    await render(<Probe />);
    expect(document.querySelector("span")?.textContent).toBe("–");
    cleanup();
    const state = { role: "remote", name: "Testgerät" } as LinkState;
    const link = { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: vi.fn(), forget: vi.fn() };
    await render(<RemoteLinkContext.Provider value={link}><Probe /></RemoteLinkContext.Provider>);
    expect(document.querySelector("span")?.textContent).toBe("Testgerät");
  });
});
