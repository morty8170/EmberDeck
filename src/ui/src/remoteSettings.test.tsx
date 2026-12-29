// Component tests (happy-dom, no host): Einstellungen → Anzeige & Geräte (the switch "EmberDeck zeigen auf") and the
// area "Handy & Tablet" (status with its reason, firewall, public network, the paired devices' cards and where they lead,
// port), and the notification area's entries (host event remote.open). The host is a stand-in that keeps one status and answers the remote.*
// commands like the contract says (commands.ts); its status events reach the interface through the mocked wrappers of
// remote/remoteApi.ts. Addresses (documentation range 192.0.2.x) and device names are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const remoteEvents = vi.hoisted(() => ({
  status: new Set<(status: unknown) => void>(),
  open: new Set<(open: { target: "pair" | "center" | "settings" }) => void>(),
}));
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
vi.mock("./remote/remoteApi", async (original) => ({
  ...(await original<object>()),
  onRemoteStatus: (fn: (status: unknown) => void) => { remoteEvents.status.add(fn); return () => { remoteEvents.status.delete(fn); }; },
  onRemoteOpen: (fn: (open: { target: "pair" | "center" | "settings" }) => void) => { remoteEvents.open.add(fn); return () => { remoteEvents.open.delete(fn); }; },
}));

import { fakeDeck } from "./test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, type } from "./test/dom";
import { emptySnapshot } from "./snapshotStore";
import { SettingsDialog } from "./dialogs/SettingsDialog";
import { openDeviceCenterEvent, openPairingEvent } from "./devices/openDeviceCenter";
import { useStudioWish, type StudioPlace } from "./devices/studio/openAt";
import { useRemoteOpen } from "./shell/useHostEvents";
import type { DeviceDefaults, RemoteDeviceInfo, RemoteScopeName, RemoteStatus, RemoteUsageName } from "./commands";
import type { PhoneFolder } from "./phone/phoneState";
import { told } from "./remote/send/words";
import type { Monitor } from "./types";

const monitor: Monitor = { id: "D1", deviceName: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 1280, height: 720 };
const device = (over: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id: "d1", name: "Testgerät", form: "phone", tier: "view", scopes: ["system"], haScripts: false, pcActions: false, layoutId: null, viewport: null,
  connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T09:00:00Z", ...over,
});
const status = (over: Partial<RemoteStatus> = {}): RemoteStatus => ({ appAutoUpdate: true,
  usage: "devices", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok",
  category: "private", isolated: false, startHidden: true, pairing: null, devices: [], interfaces: [], interfaceId: null,
  addressChangedAt: null, usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false }, ...over,
});

/** The stand-in host: one status, changed by the remote.* commands as the real host would (contract in commands.ts). */
let current: RemoteStatus;
const allScopes: RemoteScopeName[] = ["system", "media", "weather", "games", "homeAssistant", "agents", "calendar", "notes", "photos", "notifications",
  "discordVoice", "friends", "windows"];
const everything: DeviceDefaults = { tier: "launch", scopes: allScopes, haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true };
/** The device defaults the stand-in host keeps (after the update: everything). */
let defaults: DeviceDefaults = everything;
/** The host refuses saving the defaults (the one-time raise is still pending). */
let refuseDefaults = false;
/** The program that had the port has just ended. */
let portFreeAgain = false;
const fineFolder: PhoneFolder = { path: "C:\\Demo\\Downloads\\EmberDeck", standard: true, state: "fine", refused: null };
let folder: PhoneFolder = fineFolder;
function answer(method: string, args: Record<string, unknown> = {}): unknown {
  switch (method) {
    case "settings.read": return { autostartAvailable: true, autostartEnabled: false };
    case "remote.status": return current;
    case "remote.usage": {
      const usage = args.usage as RemoteUsageName;
      // Back to the panel: the server stops; the devices stay paired and paused (decisions.md A4, E14).
      current = usage === "panel"
        ? { ...current, usage, listening: false, address: null, reason: "off", devices: current.devices.map((d) => ({ ...d, connected: false })) }
        : { ...current, usage, enabled: true, listening: current.firewall === "ok", address: current.firewall === "ok" ? "192.0.2.20" : null, reason: current.firewall === "ok" ? null : "noFirewallRule" };
      return current;
    }
    case "remote.firewall":
      current = args.action === "add"
        ? { ...current, firewall: "ok", listening: true, address: "192.0.2.20", reason: null }
        : { ...current, firewall: "missing", listening: false, address: null, reason: "noFirewallRule" };
      return current;
    case "remote.configure":
      current = { ...current, ...(typeof args.port === "number" ? { port: args.port } : {}), ...(typeof args.startHidden === "boolean" ? { startHidden: args.startHidden } : {}),
        ...(typeof args.enabled === "boolean" ? { enabled: args.enabled, listening: args.enabled, address: args.enabled ? "192.0.2.20" : null, reason: args.enabled ? null : "off" } : {}) };
      return current;
    case "remote.defaults": {
      // As the host: saved normalized ("Nur ansehen" carries no right of its own). Refused: DeckActions' run answers
      // undefined after its message.
      const set = args.set as DeviceDefaults | undefined;
      if (set && refuseDefaults) return undefined;
      if (set) defaults = set.tier === "view" ? { ...set, haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, files: false } : set;
      return defaults;
    }
    // As the host: a free port, everything else as it was (it listens again, or the firewall is asked for the new one).
    case "remote.port.free":
      if (portFreeAgain) current = { ...current, listening: true, address: "192.0.2.20", reason: null, portHolder: null };
      else current = { ...current, port: 47824, firewall: "missing", reason: "noFirewallRule", portHolder: null };
      return current;
    case "phone.folder": return folder;
    case "remote.device.remove": current = { ...current, devices: current.devices.filter((d) => d.id !== args.id) }; return current;
    case "remote.device.removeAll": current = { ...current, devices: [] }; return current;
    case "system.open": return true;
    default: return undefined;
  }
}
const run = () => fakeDeck.actions.run;
const calls = (method: string) => run().mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const toast = () => fakeDeck.actions.toast;
/** The host's "remote" event, as after a change made elsewhere (notification area, a device connecting). */
async function hostSends(next: RemoteStatus) {
  current = next;
  await act(async () => { for (const listener of remoteEvents.status) listener(next); });
}

beforeEach(() => {
  (window as unknown as { happyDOM: { setViewport: (v: { width: number; height: number }) => void } }).happyDOM.setViewport({ width: 1280, height: 720 });
  fakeDeck.reset({ snapshot: { ...emptySnapshot, monitors: [monitor] } });
  run().mockImplementation(async (method: string, args?: unknown) => answer(method, (args ?? {}) as Record<string, unknown>));
  current = status();
  defaults = everything;
  refuseDefaults = false;
  portFreeAgain = false;
  folder = fineFolder;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  remoteEvents.status.clear();
  remoteEvents.open.clear();
});

const open = (tab: string) => render(<SettingsDialog mode="standard" initialTab={tab} onClose={vi.fn()} actions={null} />);
const pane = () => document.querySelector<HTMLElement>(".settings-pane")!;
const usageGroup = () => getByRole("radiogroup", "EmberDeck zeigen auf");
const usageRadio = (name: string) => getByRole("radio", new RegExp(`^${name}`), usageGroup());
const sectionButton = (id: string) => document.querySelector<HTMLElement>(`nav [data-tour="settings-tab-${id}"]`)!;
/** A folded part of the area by its title, and what its head says about it now. */
const part = (title: string) => [...pane().querySelectorAll<HTMLDetailsElement>("details.remote-fold")].find((d) => d.querySelector("summary strong")?.textContent === title)!;
const stateOf = (title: string) => part(title).querySelector("summary .remote-fold-state")?.textContent;
const described = (element: Element) => document.getElementById(element.getAttribute("aria-describedby") ?? "")?.textContent;
/** The panel behind "…" on a device's card. */
async function menuOf(name: string) {
  await click(getByRole("button", `Mehr zu ${name}`));
  return getByRole("dialog", `Mehr zu ${name}`);
}

describe("Anzeige & Geräte: EmberDeck zeigen auf", () => {
  it("usage switch to devices explains and applies", async () => {
    current = status({ usage: "panel", enabled: false, listening: false, address: null, reason: "off" });
    await open("display");
    expect(sectionButton("display").textContent).toBe("Anzeige & Geräte");
    // The switch comes first in the section, each choice with what it does.
    expect(pane().querySelector(".field-label")?.textContent).toBe("EmberDeck zeigen auf");
    expect(usageRadio("Zweiter Bildschirm").getAttribute("aria-checked")).toBe("true");
    expect(usageRadio("Handy & Tablet").textContent).toContain("Dein Dashboard auf Handy und Tablet. Das PC-Fenster zeigt dann „Handy & Tablet“.");
    expect(usageRadio("Beides").textContent).toContain("Dashboard am PC und auf deinen Geräten. „Handy & Tablet“ öffnet sich über dem Dashboard.");

    await click(usageRadio("Handy & Tablet"));
    expect(calls("remote.usage")).toEqual([{ usage: "devices" }]);
    expect(usageRadio("Handy & Tablet").getAttribute("aria-checked")).toBe("true");
    expect(usageRadio("Zweiter Bildschirm").getAttribute("aria-checked")).toBe("false");
    // It says what happened right away.
    expect(toast()).toHaveBeenCalledWith("Handy & Tablet eingestellt. Geräte können sich gleich verbinden, das PC-Fenster zeigt jetzt „Handy & Tablet“.");
    // From here one tap leads to the area with pairing and devices.
    await click(getByRole("button", "Handy & Tablet einrichten"));
    expect(sectionButton("remote").getAttribute("aria-current")).toBe("page");
  });

  it("says so when the host keeps the old choice, and sends nothing for the current one", async () => {
    current = status({ usage: "panel", enabled: false, listening: false, address: null, reason: "off" });
    run().mockImplementation(async (method: string, args?: unknown) => method === "remote.usage" ? current : answer(method, (args ?? {}) as Record<string, unknown>));
    await open("display");
    await click(usageRadio("Zweiter Bildschirm"));
    expect(calls("remote.usage")).toEqual([]);
    await click(usageRadio("Beides"));
    expect(calls("remote.usage")).toEqual([{ usage: "both" }]);
    expect(usageRadio("Zweiter Bildschirm").getAttribute("aria-checked")).toBe("true");
    expect(toast()).toHaveBeenCalledWith("Die Nutzungsart ließ sich nicht umstellen.");
  });

  it("says that with both the dashboard stays and the area opens on top of it, not as a window", async () => {
    current = status({ usage: "panel", enabled: false, listening: false, address: null, reason: "off" });
    await open("display");
    expect(usageRadio("Beides").textContent).toContain("„Handy & Tablet“ öffnet sich über dem Dashboard.");
    expect(usageRadio("Beides").textContent).not.toContain("als Fenster");
    // The names the area had before are gone everywhere on the page.
    expect(pane().textContent).not.toMatch(/Gerätezentrale|Geräte & Layouts/);
  });

  it("keeps the hint about the PC's new address in the settings until the next pairing, with the way to pair", async () => {
    // Before, only the device centre said it, the settings did not.
    const seen: string[] = [];
    const pair = () => seen.push("pair");
    const hint = () => [...pane().querySelectorAll<HTMLElement>(".remote-hint")].find((h) => h.textContent?.includes("Adresse geändert"));
    const text = "Die Adresse des PCs hat sich geändert. Auf iPhone und iPad das EmberDeck-Symbol löschen und neu koppeln. Ein Android-Handy einmal per USB anstecken, dann kennt die App die neue Adresse.";
    window.addEventListener(openPairingEvent, pair);
    try {
      // "Anzeige & Geräte" has no way to pair of its own: the hint brings it.
      current = status({ addressChangedAt: "2026-12-13T09:30:00Z" });
      await open("display");
      expect(hint()!.textContent).toContain(text);
      await click(getByRole("button", "Gerät koppeln", hint()));
      expect(seen).toEqual(["pair"]);
      // In the area it is the one "Gerät koppeln" of the page, below the hint.
      await click(sectionButton("remote"));
      expect(hint()!.textContent).toContain(text);
      const ways = allByRole("button", pane()).filter((b) => nameOf(b) === "Gerät koppeln");
      expect(ways).toHaveLength(1);
      expect(hint()!.compareDocumentPosition(ways[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      await click(ways[0]);
      expect(seen).toEqual(["pair", "pair"]);
    } finally { window.removeEventListener(openPairingEvent, pair); }
    // Paired again (the host clears the time): the hint goes.
    await hostSends(status());
    expect(hint()).toBeUndefined();
  });

  it("explains why an isolated copy needs a separate rule and never grants it automatically", async () => {
    current = status({ isolated: true, port: 47901, listening: false, address: null, reason: "noFirewallRule", firewall: "missing" });
    await open("remote");
    expect(pane().querySelector(".remote-status-row + p")?.textContent).toContain("Testkopie braucht eine eigene Freigabe für ihre Programmdatei und Port 47901");
    expect(pane().textContent).toContain("Android per USB-Kabel funktioniert auch ohne sie.");
    expect(calls("remote.firewall")).toEqual([]);
    await click(getByRole("button", "Firewall freigeben"));
    expect(calls("remote.firewall")).toEqual([{ action: "add" }]);
    expect(pane().textContent).not.toContain("Testkopie");
  });

  it("missing firewall shows button", async () => {
    current = status({ listening: false, address: null, reason: "noFirewallRule", firewall: "missing" });
    await open("display");
    const hint = pane().querySelector<HTMLElement>(".remote-hint")!;
    expect(hint.textContent).toContain("Firewall-Freigabe fehlt");
    expect(hint.textContent).not.toContain("Testkopie");
    await click(getByRole("button", "Freigeben", hint));
    expect(calls("remote.firewall")).toEqual([{ action: "add" }]);
    expect(pane().querySelector(".remote-hint")).toBeNull();
    expect(toast()).toHaveBeenCalledWith("Firewall-Freigabe angelegt.");
  });

  it("says when the Windows prompt for the firewall rule was declined, with the next step", async () => {
    current = status({ listening: false, address: null, reason: "noFirewallRule", firewall: "missing" });
    // Declined: the host reports no error and answers with the rule still missing (FirewallRule.AddAsync → false).
    run().mockImplementation(async (method: string, args?: unknown) => method === "remote.firewall" ? current : answer(method, (args ?? {}) as Record<string, unknown>));
    await open("display");
    await click(getByRole("button", "Freigeben", pane().querySelector<HTMLElement>(".remote-hint")!));
    expect(toast()).toHaveBeenCalledWith("Firewall-Freigabe nicht angelegt: Windows hat nicht zugestimmt.");
    expect(toast()).not.toHaveBeenCalledWith("Firewall-Freigabe angelegt.");
    const alert = getByRole("alert", /Windows hat die Firewall-Freigabe nicht erlaubt/);
    expect(alert.textContent).toContain("Erneut „Freigeben“ wählen und die Abfrage mit „Ja“ bestätigen.");
    expect(alert.textContent).toContain("für alle Benutzer");
    // It replaces the plain "missing" hint, and asking again works from it.
    expect([...pane().querySelectorAll(".remote-hint")].some((h) => h.textContent?.includes("Firewall-Freigabe fehlt"))).toBe(false);
    run().mockImplementation(async (method: string, args?: unknown) => answer(method, (args ?? {}) as Record<string, unknown>));
    await click(getByRole("button", "Erneut freigeben", alert));
    expect(calls("remote.firewall")).toEqual([{ action: "add" }, { action: "add" }]);
    expect(toast()).toHaveBeenLastCalledWith("Firewall-Freigabe angelegt.");
    expect(queryByRole("alert", /Windows hat die Firewall-Freigabe nicht erlaubt/)).toBeNull();
  });

  it("shows a declined prompt the host's diagnosis found, in the firewall part of the area", async () => {
    current = status({ listening: false, address: null, reason: "noFirewallRule", firewall: "missing", diagnostics: {
      checks: [{ id: "firewall-rule", state: "fail", code: "uac-declined", params: null }], running: false, lastRun: "2026-12-15T12:00:00Z",
      refusals: { counts: {} as never, total: 0, last: null, documentServed: { loopback: null, lan: null } }, phone: [] } });
    await open("remote");
    const alert = getByRole("alert", /Windows hat die Firewall-Freigabe nicht erlaubt/);
    // The firewall part has its own "Freigeben" right below: no second button in the hint.
    expect(queryByRole("button", "Erneut freigeben", alert)).toBeNull();
    expect(allByRole("button", pane()).filter((b) => b.textContent === "Freigeben")).toHaveLength(2);
    // The rule is there now: the hint goes although the old diagnosis still says so.
    await hostSends({ ...current, firewall: "ok", listening: true, address: "192.0.2.20", reason: null });
    expect(queryByRole("alert", /Windows hat die Firewall-Freigabe nicht erlaubt/)).toBeNull();
  });

  it("hides the panel's monitor settings with Handy & Tablet alone and says where to get them back", async () => {
    current = status({ usage: "devices" });
    await open("display");
    expect(pane().textContent).toContain("Nur für einen Bildschirm am PC");
    expect(queryByRole("radiogroup", "Dashboard-Monitor")).toBeNull();
    expect(pane().textContent).toContain("Ohne Panel startet EmberDeck trotzdem, damit sich Handy und Tablet verbinden können.");
  });

  it("names the devices' own standby under Feste Seiten, with the way there, only while devices are used", async () => {
    const places: StudioPlace[] = [];
    function Studio() { useStudioWish((place) => { places.push(place); }); return null; }
    const link = () => queryByRole("button", "Standby eines Geräts öffnen");
    current = status({ usage: "both" });
    await render(<><SettingsDialog mode="standard" initialTab="pages" onClose={vi.fn()} actions={null} /><Studio /></>);
    expect(getByRole("radiogroup", "Standby-Vorlage")).toBeTruthy();
    await click(link()!);
    expect(places).toEqual([{ half: "settings", group: "standby" }]);
    // The panel's standby has no use without a panel; the way to the devices' stays.
    await hostSends(status({ usage: "devices" }));
    expect(queryByRole("radiogroup", "Standby-Vorlage")).toBeNull();
    expect(link()).toBeTruthy();
    await hostSends(status({ usage: "panel", enabled: false }));
    expect(getByRole("radiogroup", "Standby-Vorlage")).toBeTruthy();
    expect(link()).toBeNull();
  });

  it("shows a failed read instead of a guessed choice, and reads again on request", async () => {
    run().mockImplementation(async (method: string, args?: unknown) => method === "remote.status" ? undefined : answer(method, (args ?? {}) as Record<string, unknown>));
    await open("display");
    expect(queryByRole("radiogroup", "EmberDeck zeigen auf")).toBeNull();
    expect(pane().textContent).toContain("Der Stand von Handy & Tablet ließ sich nicht lesen.");
    run().mockImplementation(async (method: string, args?: unknown) => answer(method, (args ?? {}) as Record<string, unknown>));
    await click(getByRole("button", "Erneut lesen"));
    expect(usageRadio("Handy & Tablet").getAttribute("aria-checked")).toBe("true");
  });
});

describe("Handy & Tablet", () => {
  it("shows the status with its reason and the address large", async () => {
    current = status({ devices: [device()] });
    await open("remote");
    const line = pane().querySelector<HTMLElement>('[role="status"]')!;
    expect(line.textContent).toContain("Bereit");
    expect(pane().querySelector(".remote-address")?.textContent).toBe("http://192.0.2.20:47823");
    expect(pane().textContent).toContain("Unverschlüsselt im WLAN – nur im eigenen Heimnetz nutzen");
    for (const [reason, text] of [
      ["portInUse", "Port 47823 benutzt schon ein anderes Programm."],
      ["portReserved", "Windows hat Port 47823 reserviert."],
      ["addressChanged", "Die Adresse des PCs hat sich geändert."],
      ["noAddress", "Kein WLAN oder LAN gefunden."],
      ["notAvailable", "Der lokale Server ist nicht verfügbar."],
      ["off", "Aus."],
    ] as const) {
      await hostSends(status({ listening: false, address: null, reason }));
      expect(line.textContent, reason).toContain(text);
      expect(pane().querySelector(".remote-address"), reason).toBeNull();
    }
  });

  it("public network explained", async () => {
    current = status({ listening: false, address: null, reason: "publicProfile", category: "public" });
    await open("remote");
    const hint = pane().querySelector<HTMLElement>(".remote-hint")!;
    expect(hint.textContent).toContain("Das Netzwerk ist in Windows „Öffentlich“");
    expect(hint.textContent).toContain("auf „Privat“ stellen");
    await click(getByRole("button", "Netzwerk in Windows öffnen", hint));
    expect(calls("system.open")).toEqual([{ name: "network" }]);
    // A company network (domain) cannot be switched there: no button, only what it means.
    await hostSends(status({ listening: false, address: null, reason: "publicProfile", category: "domain" }));
    expect(pane().querySelector(".remote-hint")?.textContent).toContain("Firmennetz");
    expect(queryByRole("button", "Netzwerk in Windows öffnen")).toBeNull();
  });

  it("never calls a profile Windows does not name public", async () => {
    current = status({ listening: false, address: null, reason: "publicProfile", category: "unknown" });
    await open("remote");
    expect(pane().querySelector('.remote-status-row [role="status"]')?.textContent).toBe("Eingeschaltet, aber noch nicht erreichbar: Windows nennt für das Netzwerk kein Profil.");
    expect(pane().textContent).not.toContain("Öffentlich");
    const hint = pane().querySelector<HTMLElement>(".remote-hint")!;
    expect(hint.textContent).toContain("Windows nennt kein Netzwerkprofil");
    await click(getByRole("button", "Netzwerk in Windows öffnen", hint));
    expect(calls("system.open")).toEqual([{ name: "network" }]);
  });

  it("says honestly: switched on but not reachable, with the reason and the way, and why pairing waits", async () => {
    current = status({ listening: false, address: null, reason: "noFirewallRule", firewall: "missing" });
    await open("remote");
    const access = getByRole("switch", "Handy & Tablet") as HTMLInputElement;
    // The switch shows the wish and claims nothing; the status line says what is true.
    expect(access.checked).toBe(true);
    expect(access.closest(".toggle-row")?.textContent).toBe("Handy & Tablet");
    expect(pane().textContent).not.toContain("Aus. Die Firewall-Freigabe fehlt.");
    const row = pane().querySelector<HTMLElement>(".remote-status-row")!;
    expect(row.querySelector('[role="status"]')?.textContent).toBe("Eingeschaltet, aber noch nicht erreichbar: Die Firewall-Freigabe fehlt.");
    // The firewall part below has a "Freigeben" of its own; this one names what it allows.
    expect(getByRole("button", "Firewall freigeben", row).textContent).toBe("Freigeben");
    // Pairing: visibly off, with the reason next to it and as its description.
    const pair = getByRole("button", "Gerät koppeln") as HTMLButtonElement;
    expect(pair.disabled).toBe(true);
    const reason = document.getElementById(pair.getAttribute("aria-describedby")!)!;
    expect(reason.textContent).toBe("Erst die Firewall freigeben.");
    // Every other reason names itself (from the same mapping as the status line) and offers no firewall button.
    await hostSends(status({ listening: false, address: null, reason: "portInUse", firewall: "ok" }));
    expect(pane().querySelector('.remote-status-row [role="status"]')?.textContent).toBe("Eingeschaltet, aber noch nicht erreichbar: Port 47823 benutzt schon ein anderes Programm.");
    expect(allByRole("button", row).filter((b) => b.textContent === "Freigeben")).toHaveLength(0);
    expect(document.getElementById(getByRole("button", "Gerät koppeln").getAttribute("aria-describedby")!)?.textContent).toBe("Port 47823 benutzt schon ein anderes Programm.");
    // Ready: nothing in the way, the card says how pairing goes.
    await hostSends(status());
    expect(described(getByRole("button", "Gerät koppeln"))).toBe("Per QR-Code oder USB");
    expect((getByRole("button", "Gerät koppeln") as HTMLButtonElement).disabled).toBe(false);
  });

  it("pairing is no reason to give up the dashboard on the PC: off or on the second screen only, it opens the same window, which switches it on", async () => {
    const pair = vi.fn();
    window.addEventListener(openPairingEvent, pair);
    try {
      await open("remote");
      for (const [n, off] of [status({ usage: "panel", enabled: false, listening: false, address: null, reason: "off" }), status({ enabled: false, listening: false, address: null, reason: "off" })].entries()) {
        await hostSends(off);
        const button = getByRole("button", "Gerät koppeln") as HTMLButtonElement;
        expect(button.disabled).toBe(false);
        expect(described(button)).toBe("Per QR-Code oder USB");
        await click(button);
        expect(pair).toHaveBeenCalledTimes(n + 1);
      }
      // The page itself changes nothing for it.
      expect(calls("remote.usage")).toEqual([]);
      expect(calls("remote.configure")).toEqual([]);
    } finally { window.removeEventListener(openPairingEvent, pair); }
  });

  it("warns of the unencrypted network without opening its part, and explains it inside", async () => {
    await open("remote");
    const address = part("Adresse und Verschlüsselung");
    expect(address.open).toBe(false);
    // The warning is the part's own line, always in sight, with the address in use beside it.
    expect(address.querySelector("summary small")?.textContent).toBe("Unverschlüsselt im WLAN – nur im eigenen Heimnetz nutzen");
    expect(stateOf("Adresse und Verschlüsselung")).toBe("192.0.2.20:47823");
    expect(getByRole("note", undefined, address).textContent).toBe("Andere im selben Netz könnten mitlesen. Nicht in Gast-, Hotel- oder Firmennetzen einschalten.");
    await hostSends(status({ listening: false, address: null, reason: "noAddress" }));
    expect(stateOf("Adresse und Verschlüsselung")).toBe("Keine Adresse");
    expect(address.textContent).toContain("Sobald Geräte sich verbinden können, steht hier die Adresse.");
  });

  it("folds what is rarely needed away, each part with one line about it and how it stands", async () => {
    await open("remote");
    const parts = () => [...pane().querySelectorAll<HTMLDetailsElement>("details.remote-fold")];
    expect(parts().map((p) => [p.querySelector("summary strong")?.textContent, p.querySelector(".remote-fold-state")?.textContent])).toEqual([
      ["Standardrechte für neue Geräte", "Alles erlaubt"], ["Ordner für Empfangenes", "EmberDeck"], ["Per USB (Android)", "Aus"], ["Unterwegs (über Tailscale)", "Aus"],
      ["Adresse und Verschlüsselung", "192.0.2.20:47823"], ["Firewall-Freigabe", "Aktiv"], ["Erweitert: Port und Netzwerkadapter", "Port 47823"]]);
    expect(parts().filter((p) => p.open)).toEqual([]);
    for (const p of parts()) expect(p.querySelector("summary small")?.textContent, p.textContent ?? "").toMatch(/[.a-z]$/);
    // The states follow the host.
    await hostSends(status({ firewall: "missing", listening: false, address: null, reason: "noFirewallRule", port: 47900,
      usb: { ...status().usb!, enabled: true, devices: [{ serial: "sample", state: "unauthorized" }] } as unknown as RemoteStatus["usb"] }));
    expect(stateOf("Firewall-Freigabe")).toBe("Fehlt");
    expect(stateOf("Erweitert: Port und Netzwerkadapter")).toBe("Port 47900");
    expect(stateOf("Per USB (Android)")).toBe("Am Handy erlauben");
  });

  it("adds and removes the firewall rule", async () => {
    current = status({ listening: false, address: null, reason: "noFirewallRule", firewall: "missing" });
    await open("remote");
    // One button next to the status, one in the firewall part; the hints in this area carry none. Two different names for
    // a screen reader (finding C2-8).
    expect(allByRole("button", pane()).filter((b) => b.textContent === "Freigeben")).toHaveLength(2);
    expect(allByRole("button", pane()).filter((b) => b.textContent === "Freigeben").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Firewall freigeben", "Freigeben"]);
    // The one at the status line does what the one in the firewall part does.
    await click(allByRole("button", pane()).filter((b) => b.textContent === "Freigeben")[0]);
    expect(calls("remote.firewall")).toEqual([{ action: "add" }]);
    await click(getByRole("button", "Firewall-Freigabe entfernen"));
    expect(calls("remote.firewall")).toEqual([{ action: "add" }, { action: "remove" }]);
    expect(toast()).toHaveBeenCalledWith("Firewall-Freigabe entfernt.");
  });

  it("switches the access off and on (emergency stop) without forgetting devices", async () => {
    current = status({ devices: [device()] });
    await open("remote");
    const access = getByRole("switch", "Handy & Tablet") as HTMLInputElement;
    expect(access.checked).toBe(true);
    await click(access);
    expect(calls("remote.configure")).toEqual([{ enabled: false }]);
    expect((getByRole("switch", "Handy & Tablet") as HTMLInputElement).checked).toBe(false);
    expect(pane().querySelector(".remote-devices")?.textContent).toContain("Testgerät");
    expect(pane().querySelector(".remote-devices")?.textContent).toContain("1 Gerät pausiert");
    expect(pane().querySelector(".remote-device-state")?.textContent).toBe("Pausiert");
    expect(calls("remote.device.remove")).toEqual([]);
  });

  it("opens the pairing and the area itself, each from one place", async () => {
    const seen: string[] = [];
    const pair = () => seen.push("pair"), center = () => seen.push("center");
    window.addEventListener(openPairingEvent, pair);
    window.addEventListener(openDeviceCenterEvent, center);
    try {
      await open("remote");
      await click(getByRole("button", "Gerät koppeln"));
      await click(getByRole("button", "Handy & Tablet öffnen"));
      expect(seen).toEqual(["pair", "center"]);
      for (const name of ["Gerät koppeln", "Handy & Tablet öffnen"]) expect(allByRole("button", pane()).filter((b) => nameOf(b) === name), name).toHaveLength(1);
      // Pairing needs the server: without it the button waits and the status says why.
      await hostSends(status({ listening: false, address: null, reason: "noFirewallRule", firewall: "missing" }));
      expect((getByRole("button", "Gerät koppeln") as HTMLButtonElement).disabled).toBe(true);
    } finally {
      window.removeEventListener(openPairingEvent, pair);
      window.removeEventListener(openDeviceCenterEvent, center);
    }
  });

  it("a device's card opens exactly that device, and its menu the place each entry names", async () => {
    current = status({ devices: [device(), device({ id: "d2", name: "Testtablet", form: "tablet" })] });
    const places: StudioPlace[] = [];
    let opened = 0;
    const center = () => { opened++; };
    function Studio() { useStudioWish((place) => { places.push(place); }); return null; }
    window.addEventListener(openDeviceCenterEvent, center);
    try {
      await render(<><SettingsDialog mode="standard" initialTab="remote" onClose={vi.fn()} actions={null} /><Studio /></>);
      expect(part("Standardrechte für neue Geräte").open).toBe(false);
      await click(getByRole("button", "Testtablet Verbunden"));
      await click(getByRole("button", "Rechte ändern", await menuOf("Testtablet")));
      expect(queryByRole("dialog", "Mehr zu Testtablet")).toBeNull();
      await click(getByRole("button", "Einstellungen öffnen", await menuOf("Testgerät")));
      expect(places).toEqual([{ half: "design", deviceId: "d2" }, { half: "settings", group: "rights", deviceId: "d2" }, { half: "settings", deviceId: "d1" }]);
      // The way named under the default rights goes to a device's rights as well.
      await click(getByRole("button", "Rechte eines Geräts öffnen", part("Standardrechte für neue Geräte")));
      expect(places.at(-1)).toEqual({ half: "settings", group: "rights" });
      expect(opened).toBe(4);
      expect(calls("remote.device.remove")).toEqual([]);
    } finally { window.removeEventListener(openDeviceCenterEvent, center); }
  });

  it("shows the devices as cards with their state and follows the host's status events", async () => {
    current = status({ devices: [device(), device({ id: "d2", name: "Testtablet", form: "tablet", connected: false, tier: "control" })] });
    await open("remote");
    const cards = () => [...pane().querySelectorAll<HTMLElement>(".remote-device")];
    expect(cards().map((card) => [card.querySelector("strong")?.textContent, card.querySelector(".remote-device-state")?.textContent])).toEqual([["Testgerät", "Verbunden"], ["Testtablet", "Nicht verbunden"]]);
    // What a device may do and when it was last here: one tap away, behind "…".
    const first = await menuOf("Testgerät");
    expect(first.textContent).toContain("Handy · Nur ansehen");
    expect(first.textContent).not.toContain("zuletzt gesehen");
    await click(getByRole("button", "Mehr zu Testgerät"));
    expect(queryByRole("dialog", "Mehr zu Testgerät")).toBeNull();
    expect((await menuOf("Testtablet")).textContent).toMatch(/Tablet · Teilweise erlaubt · zuletzt gesehen /);
    await hostSends(status({ devices: [device({ connected: false })] }));
    expect(cards()).toHaveLength(1);
    expect(cards()[0].querySelector(".remote-device-state")?.textContent).toBe("Nicht verbunden");
    // The last card is the way to one more device, also with none at all.
    await hostSends(status({ devices: [] }));
    expect(pane().textContent).toContain("Noch kein Gerät gekoppelt.");
    expect(pane().querySelector(".remote-device-list")!.lastElementChild!.contains(getByRole("button", "Gerät koppeln"))).toBe(true);
  });

  it("defaultsSectionSavesThroughRemoteDefaults", async () => {
    current = status({ devices: [device()] });
    await open("remote");
    const rightsPart = part("Standardrechte für neue Geräte");
    // The first of the folded parts (the setup and the installer name it).
    expect(rightsPart).toBe(pane().querySelector(".remote-groups")!.firstElementChild);
    // Read from the host (only reads so far); the same choice as a device's own rights, everything allowed after the update.
    expect(calls("remote.defaults").length).toBeGreaterThan(0);
    expect(calls("remote.defaults").every((args) => JSON.stringify(args) === "{}")).toBe(true);
    const choice = getByRole("radiogroup", "Was darf ein neues Gerät?", rightsPart);
    const answer = (name: string) => getByRole("radio", new RegExp(`^${name}`), choice);
    const switches = () => getByRole("group", "Das darf es tun", rightsPart);
    expect(allByRole("radio", choice).map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
    expect(rightsPart.textContent).toContain("Gekoppelte Geräte änderst du unter Handy & Tablet → Gerät → Einstellungen → Rechte.");
    // The warning about the open Wi-Fi goes with every right that acts on the PC.
    expect(rightsPart.textContent).toContain("Im WLAN ist die Verbindung unverschlüsselt. Nur im eigenen Heimnetz einschalten.");
    await click(answer("Selbst wählen"));
    expect(allByRole("switch", switches()).map((s) => [nameOf(s), (s as HTMLInputElement).checked])).toEqual([
      ["Bedienen", true], ["Home-Assistant-Skripte und Szenen", true], ["Programme und Shortcuts starten", true], ["PC-Aktionen", true],
      ["PC-Steuerung", true], ["Discord bedienen", true], ["KI-Freigaben", true], ["Dateien an den PC senden", true]]);
    expect(allByRole("switch", getByRole("group", "Datenbereiche", rightsPart)).every((s) => (s as HTMLInputElement).checked)).toBe(true);
    expect(switches().querySelector(".rights-hint")?.textContent).toContain("Im WLAN gehen Befehle und Pfade der Anfragen unverschlüsselt übers Netz");

    // Each change goes to the host as the whole defaults ("remote.defaults" set), never to a paired device.
    await click(getByRole("switch", "PC-Steuerung", switches()));
    expect(calls("remote.defaults").at(-1)).toEqual({ set: { ...everything, pcControl: false } });
    expect((getByRole("switch", "PC-Steuerung", switches()) as HTMLInputElement).checked).toBe(false);
    expect(stateOf("Standardrechte für neue Geräte")).toBe("Teilweise erlaubt");
    await click(answer("Nur ansehen"));
    expect(calls("remote.defaults").at(-1)).toEqual({ set: { ...everything, tier: "view", haScripts: false, pcActions: false, pcControl: false,
      discordControl: false, agentApprovals: false, files: false } });
    expect(stateOf("Standardrechte für neue Geräte")).toBe("Nur ansehen");
    await click(getByRole("switch", "Fenster", getByRole("group", "Datenbereiche", rightsPart)));
    expect(calls("remote.defaults").at(-1)).toEqual({ set: { tier: "view", scopes: allScopes.filter((s) => s !== "windows"), haScripts: false, pcActions: false,
      pcControl: false, discordControl: false, agentApprovals: false, files: false } });
    await click(answer("Alles erlauben"));
    expect(calls("remote.defaults").at(-1)).toEqual({ set: everything });
    expect(stateOf("Standardrechte für neue Geräte")).toBe("Alles erlaubt");
    await click(answer("Selbst wählen"));
    expect(allByRole("switch", switches()).every((s) => (s as HTMLInputElement).checked)).toBe(true);
    expect(calls("remote.device.set")).toEqual([]);
  });

  it("shows the host's defaults again when saving them is refused (review M2)", async () => {
    await open("remote");
    const choice = getByRole("radiogroup", "Was darf ein neues Gerät?", part("Standardrechte für neue Geräte"));
    const checked = () => allByRole("radio", choice).filter((r) => r.getAttribute("aria-checked") === "true").map(nameOf);
    await click(getByRole("radio", /^Selbst wählen/, choice));
    const rights = getByRole("group", "Das darf es tun", part("Standardrechte für neue Geräte"));
    const reads = () => calls("remote.defaults").filter((args) => JSON.stringify(args) === "{}").length;
    const before = reads();
    refuseDefaults = true;
    await click(getByRole("switch", "PC-Steuerung", rights));
    // Not saved: the switch is back as the host keeps it (read again), nothing stays as if it were saved.
    expect((getByRole("switch", "PC-Steuerung", rights) as HTMLInputElement).checked).toBe(true);
    expect(reads()).toBe(before + 1);
    await click(getByRole("radio", /^Nur ansehen/, choice));
    expect(checked()).toEqual([expect.stringMatching(/^Alles erlauben/)]);
    expect(stateOf("Standardrechte für neue Geräte")).toBe("Alles erlaubt");
    // Saving works again.
    refuseDefaults = false;
    await click(getByRole("radio", /^Nur ansehen/, choice));
    expect(checked()).toEqual([expect.stringMatching(/^Nur ansehen/)]);
    expect(stateOf("Standardrechte für neue Geräte")).toBe("Nur ansehen");
  });

  it("remove asks for confirmation", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    current = status({ devices: [device(), device({ id: "d2", name: "Testtablet", form: "tablet" })] });
    await open("remote");
    await click(getByRole("button", "Entfernen", await menuOf("Testgerät")));
    expect(calls("remote.device.remove")).toEqual([]);
    // The menu goes, the question comes.
    expect(queryByRole("dialog", "Mehr zu Testgerät")).toBeNull();
    const dialog = getByRole("dialog", "„Testgerät“ entfernen?");
    expect(dialog.textContent).toContain("muss es neu gekoppelt werden");
    await click(getByRole("button", "Abbrechen", dialog));
    expect(queryByRole("dialog", "„Testgerät“ entfernen?")).toBeNull();
    expect(calls("remote.device.remove")).toEqual([]);

    await click(getByRole("button", "Entfernen", await menuOf("Testgerät")));
    await act(async () => { vi.advanceTimersByTime(900); });
    await click(getByRole("button", "Entfernen", getByRole("dialog", "„Testgerät“ entfernen?")));
    expect(calls("remote.device.remove")).toEqual([{ id: "d1" }]);
    expect([...pane().querySelectorAll(".remote-device strong")].map((s) => s.textContent)).toEqual(["Testtablet"]);

    // All at once asks as well.
    await hostSends(status({ devices: [device(), device({ id: "d2", name: "Testtablet", form: "tablet" })] }));
    await click(getByRole("button", "Alle Geräte entfernen"));
    expect(calls("remote.device.removeAll")).toEqual([]);
    await act(async () => { vi.advanceTimersByTime(900); });
    await click(getByRole("button", "Alle entfernen", getByRole("dialog", "Alle 2 Geräte entfernen?")));
    expect(calls("remote.device.removeAll")).toHaveLength(1);
    expect(pane().textContent).toContain("Noch kein Gerät gekoppelt.");
  });

  it("changes port and start behaviour under Erweitert, and refuses a port out of range", async () => {
    await open("remote");
    // The help for a taken port jumps to this class: it stands on this part alone.
    const [advanced, ...others] = pane().querySelectorAll<HTMLDetailsElement>("details.remote-advanced");
    expect(advanced).toBe(part("Erweitert: Port und Netzwerkadapter"));
    expect(others).toEqual([]);
    expect(advanced.querySelector("summary small")?.textContent).toBe("Nur nötig, wenn der Port belegt ist oder der PC mehrere Netze hat.");
    const port = getByRole("textbox", /^Port/) as HTMLInputElement;
    expect(port.value).toBe("47823");
    await type(port, "80");
    await click(getByRole("button", "Port übernehmen"));
    expect(calls("remote.configure")).toEqual([]);
    expect(port.getAttribute("aria-invalid")).toBe("true");
    expect(advanced.textContent).toContain("Eine Zahl von 1024 bis 65535");
    await type(port, "47900");
    await click(getByRole("button", "Port übernehmen"));
    expect(calls("remote.configure")).toEqual([{ port: 47900 }]);
    expect(toast()).toHaveBeenCalledWith("Port 47900 übernommen.");
    await click(getByRole("switch", "Unsichtbar im Infobereich starten"));
    expect(calls("remote.configure")).toEqual([{ port: 47900 }, { startHidden: false }]);
  });

  it("opens the USB and Tailscale parts when they matter and never closes them under a finger", async () => {
    const usb = (over: object) => ({ ...status().usb!, enabled: true, ...over });
    const vpn = (enabled: boolean) => ({ vpn: { enabled } }) as unknown as Partial<RemoteStatus>;
    const phone = { serial: "sample", state: "device" };
    current = status({ devices: [device()], usb: usb({ devices: [] }), ...vpn(false) });
    await open("remote");
    const both = () => [part("Per USB (Android)").open, part("Unterwegs (über Tailscale)").open];
    expect(both()).toEqual([false, false]);
    await hostSends(status({ devices: [device()], usb: usb({ devices: [phone] }) as unknown as RemoteStatus["usb"], ...vpn(true) }));
    expect(both()).toEqual([true, true]);
    expect([stateOf("Per USB (Android)"), stateOf("Unterwegs (über Tailscale)")]).toEqual(["Handy erkannt", "Noch nicht bereit"]);
    // The phone is unplugged and Tailscale switched off: both parts stay as they are.
    await hostSends(status({ devices: [device()], usb: usb({ devices: [] }), ...vpn(false) }));
    expect(both()).toEqual([true, true]);
    expect(stateOf("Unterwegs (über Tailscale)")).toBe("Aus");
  });

  it("keeps the USB part closed for a phone that is connected or on Wi-Fi debugging: nothing to do there", async () => {
    const usb = { ...status().usb!, enabled: true, devices: [{ serial: "sample", state: "device" }] } as unknown as RemoteStatus["usb"];
    current = status({ devices: [device({ secure: true })], usb });
    await open("remote");
    expect([part("Per USB (Android)").open, stateOf("Per USB (Android)")]).toEqual([false, "Verbunden"]);
    await hostSends(status({ usb: { ...usb!, devices: [{ serial: "sample", state: "wireless" }] } as unknown as RemoteStatus["usb"] }));
    expect([part("Per USB (Android)").open, stateOf("Per USB (Android)")]).toEqual([false, "An"]);
  });

  it("says for the cable and Tailscale what would work right now, not only that they are switched on", async () => {
    const usb = (over: object) => ({ ...status().usb!, enabled: true, listening: true, ...over }) as RemoteStatus["usb"];
    const vpn = { enabled: true, listening: false, reason: "off" } as unknown as RemoteStatus["vpn"];
    current = status({ usb: usb({ adb: "ok" }) });
    await open("remote");
    const seen: (string | null | undefined)[] = [];
    for (const over of [{ adb: "ok" }, { adb: "missing" }, { adb: "versionMismatch" }, { adb: "ok", listening: false, reason: "portInUse" }, { enabled: false }]) {
      await hostSends(status({ usb: usb(over) }));
      seen.push(stateOf("Per USB (Android)"));
    }
    expect(seen).toEqual(["An", "Noch nicht eingerichtet", "Noch nicht bereit", "Noch nicht bereit", "Aus"]);
    // Switched off as a whole: both wait with it, and nothing opens by itself.
    await hostSends(status({ enabled: false, listening: false, address: null, reason: "off", usb: usb({ adb: "ok", listening: false, devices: [{ serial: "sample", state: "device" }] }), vpn }));
    expect([stateOf("Per USB (Android)"), stateOf("Unterwegs (über Tailscale)")]).toEqual(["Pausiert", "Pausiert"]);
    expect([part("Per USB (Android)").open, part("Unterwegs (über Tailscale)").open]).toEqual([false, false]);
  });

  it("marks the missing firewall rule once per part, and not while only the panel is used", async () => {
    current = status({ firewall: "missing", listening: false, reason: "noFirewallRule" });
    await open("remote");
    const marked = () => [...pane().querySelectorAll("[data-firewall-missing]")];
    expect(marked().length).toBeGreaterThan(0);
    expect(marked().filter((element) => element.parentElement?.closest("[data-firewall-missing]"))).toEqual([]);
    await hostSends(status({ usage: "panel", enabled: false, firewall: "missing", listening: false, reason: "off" }));
    expect(marked()).toEqual([]);
  });

  describe("a port that is taken", () => {
    const taken = (over: Partial<RemoteStatus> = {}) => status({ listening: false, address: null, reason: "portInUse", ...over });
    const line = () => pane().querySelector('.remote-status-row [role="status"]')?.textContent;
    const hint = () => pane().querySelector<HTMLElement>(".remote-hint");

    it("is said with who has it, as far as Windows knows", async () => {
      current = taken({ portHolder: { emberDeck: true, name: null } });
      await open("remote");
      expect(line()).toBe("Eingeschaltet, aber noch nicht erreichbar: Port 47823 benutzt gerade ein anderes EmberDeck auf diesem PC.");
      await hostSends(taken({ portHolder: { emberDeck: false, name: "Beispiel {port}" } }));
      expect(line()).toContain("Port 47823 benutzt gerade „Beispiel {port}“.");
      await hostSends(taken({ portHolder: { emberDeck: false, name: null } }));
      expect(line()).toContain("Port 47823 benutzt schon ein anderes Programm.");
      // Windows also refuses a port somebody holds: whoever has it counts, "reserved" only without anybody.
      await hostSends(taken({ reason: "portReserved", portHolder: { emberDeck: true, name: null } }));
      expect(line()).toContain("ein anderes EmberDeck auf diesem PC");
      await hostSends(taken({ reason: "portReserved" }));
      expect(line()).toContain("Windows hat Port 47823 reserviert.");
    });

    it("has one button for a free one, and the port to type is open below", async () => {
      current = taken();
      await open("remote");
      expect(hint()!.textContent).toContain("Port 47823 ist nicht frei");
      expect(hint()!.textContent).toContain("Wird er frei, geht es von selbst weiter. Du kannst auch einen anderen nehmen.");
      expect(hint()!.textContent).not.toContain("koppeln");
      expect(pane().querySelector<HTMLDetailsElement>("details.remote-advanced")!.open).toBe(true);
      await click(getByRole("button", "Freien Port nehmen", hint()!));
      expect(calls("remote.port.free")).toHaveLength(1);
      expect(toast()).toHaveBeenCalledWith("EmberDeck benutzt jetzt Port 47824.");
      // The next thing in the way is the firewall, for the new port.
      expect(line()).toContain("Die Firewall-Freigabe fehlt.");
      expect(hint()).toBeNull();
    });

    it("says that paired devices have to be paired again, before and after", async () => {
      current = taken({ devices: [device({ connected: false })] });
      await open("remote");
      expect(hint()!.textContent).toContain("Nimmst du einen anderen, musst du deine Geräte neu koppeln.");
      await click(getByRole("button", "Freien Port nehmen", hint()!));
      expect(toast()).toHaveBeenCalledWith("EmberDeck benutzt jetzt Port 47824. Kopple deine Geräte neu.");
    });

    it("keeps the port when it is free again by then", async () => {
      portFreeAgain = true;
      current = taken({ devices: [device({ connected: false })] });
      await open("remote");
      await click(getByRole("button", "Freien Port nehmen", hint()!));
      expect(toast()).toHaveBeenCalledWith("Port 47823 ist wieder frei.");
    });

    const cable = { ...status().usb!, enabled: true, listening: false, reason: "portInUse" };
    const above = () => [...pane().querySelectorAll(".remote-settings > .remote-hint")];

    it("that only the cable cannot have is said at the cable, with what another one would cost", async () => {
      current = status({ usb: cable, portHolder: { emberDeck: true, name: null }, devices: [device()] });
      await open("remote");
      // The home network works, so nothing at the top and nothing that opens looks as if the port were lost.
      expect(line()).toContain("Bereit.");
      expect(above()).toEqual([]);
      expect(["Per USB (Android)", "Erweitert: Port und Netzwerkadapter"].map((title) => part(title).open)).toEqual([false, false]);
      const usb = part("Per USB (Android)"), box = usb.querySelector(".remote-hint")!;
      expect(usb.querySelector('[role="status"]')!.textContent).toBe("Per USB geht es gerade nicht: Port 47823 benutzt gerade ein anderes EmberDeck auf diesem PC.");
      expect(box.querySelector("strong")!.textContent).toBe("Nur das Kabel ist betroffen");
      expect(box.querySelector("p")!.textContent).toBe("Wird der Port frei, geht es von selbst weiter. Ein anderer Port gilt auch fürs WLAN: Dort geht es erst weiter, wenn du die Firewall neu freigibst. Alle Geräte musst du dann neu koppeln.");
      await click(getByRole("button", "Freien Port nehmen", box));
      expect(calls("remote.port.free")).toHaveLength(1);
      // The page where phones are switched on says nothing of it.
      cleanup();
      current = status({ usage: "both", usb: cable });
      await open("display");
      expect(pane().querySelector(".remote-hint")).toBeNull();
    });

    it("that only the way on the road cannot have is said there", async () => {
      const vpn = { enabled: true, listening: false, reason: "portReserved", firewall: "unknown", category: "private", adapterFound: true, adapterUp: true, address: "192.0.2.30", name: null } as RemoteStatus["vpn"];
      current = status({ vpn });
      await open("remote");
      expect(above()).toEqual([]);
      const road = part("Unterwegs (über Tailscale)");
      expect(road.querySelector(".remote-hint")!.textContent).toContain("Nur der Weg unterwegs ist betroffen");
      // Nobody is asked for a firewall rule for a port EmberDeck cannot have.
      expect(queryByRole("button", "Firewall für VPN freigeben", road)).toBeNull();
      expect(road.textContent).toContain("Die Freigabe gilt für einen Port. Erst muss einer frei sein.");
    });

    it("is said once when the home network cannot have it either, and not at all while phones are off", async () => {
      current = taken({ usb: cable });
      await open("remote");
      expect(pane().querySelectorAll(".remote-hint")).toHaveLength(1);
      expect(above()).toHaveLength(1);
      // Without a home network (here: no rule yet) the cable has the plain words, nothing else would stop.
      await hostSends(status({ listening: false, address: null, reason: "noFirewallRule", firewall: "missing", usb: cable }));
      expect(above()).toEqual([]);
      expect(part("Per USB (Android)").querySelector(".remote-hint")!.textContent).toBe("Port 47823 ist nicht freiWird er frei, geht es von selbst weiter. Du kannst auch einen anderen nehmen.Freien Port nehmen");
      await hostSends(status({ usb: { ...cable, enabled: false } }));
      expect(hint()).toBeNull();
      await hostSends(taken({ enabled: false, usb: cable }));
      expect(hint()).toBeNull();
    });

    it("comes before the firewall: nobody is asked to allow a port EmberDeck cannot have", async () => {
      current = taken({ firewall: "unknown", diagnostics: { checks: [{ id: "firewall-rule", state: "fail", code: "uac-declined", params: null }] } as unknown as RemoteStatus["diagnostics"] });
      await open("remote");
      expect(allByRole("button", pane()).map((b) => b.textContent).filter((text) => /reigeben/.test(text!))).toEqual([]);
      expect(part("Firewall-Freigabe").textContent).toContain("Die Freigabe gilt für einen Port. Erst muss einer frei sein.");
      cleanup();
      current = taken({ usage: "both", firewall: "unknown" });
      await open("display");
      expect(allByRole("button", pane()).map((b) => b.textContent).filter((text) => /reigeben/.test(text!))).toEqual([]);
    });

    it("has the button on the page where phones are switched on, too", async () => {
      current = taken({ usage: "both", portHolder: { emberDeck: true, name: null } });
      await open("display");
      expect(hint()!.textContent).toContain("Port 47823 benutzt gerade ein anderes EmberDeck auf diesem PC.");
      await click(getByRole("button", "Freien Port nehmen", hint()!));
      expect(calls("remote.port.free")).toHaveLength(1);
    });
  });

  describe("the folder for what comes from the phone", () => {
    const title = "Ordner für Empfangenes";

    /** The phone sends people here: the way it names has to be there on the PC. */
    it("stands where the phone says it does", async () => {
      await open("remote");
      expect(sectionButton("remote").textContent).toBe("Handy & Tablet");
      expect([part(title).open, stateOf(title)]).toEqual([false, "EmberDeck"]);
      expect(part(title).querySelector(".field-label")).toBeNull(); // the part has the name already
      const lost = { rows: [{ state: "failed", why: "folder", name: "a.jpg", size: 1, sent: 0 }], busy: false, reloaded: null } as unknown as Parameters<typeof told>[0];
      expect(told(lost).text).toBe(`Am PC unter Einstellungen → ${sectionButton("remote").textContent} einen anderen Ordner wählen.`);
    });

    it("opens by itself with the reason when it takes nothing, and another one is chosen there", async () => {
      folder = { ...fineFolder, state: "programs" };
      await open("remote");
      expect([part(title).open, stateOf(title)]).toEqual([true, "Nimmt nichts an"]);
      expect(part(title).querySelector('[role="alert"]')!.textContent).toContain("weil von dort Programme starten können");
      folder = { path: "D:\\Fotos\\Handy", standard: false, state: "fine", refused: null };
      await click(getByRole("button", "Ändern", part(title)));
      expect(calls("phone.folder").at(-1)).toEqual({ action: "choose" });
      expect([stateOf(title), part(title).querySelector(".phone-folder-path")!.textContent]).toEqual(["Handy", folder.path]);
      expect(part(title).querySelector('[role="alert"]')).toBeNull();
    });

    it("is not there while EmberDeck shows on the second screen only", async () => {
      current = status({ usage: "panel", enabled: false, listening: false, address: null, reason: "off" });
      await open("remote");
      expect(part(title)).toBeUndefined();
    });
  });

  it("offers the network adapters the host names and says which one is in use", async () => {
    current = status({ interfaces: [{ id: "eth0", name: "Ethernet", address: "192.0.2.20" }, { id: "wlan0", name: "WLAN", address: "192.0.2.30" }] });
    await open("remote");
    const adapters = getByRole("group", "Netzwerkadapter");
    expect(adapters.textContent).toContain("Zurzeit: Ethernet (192.0.2.20).");
    expect((getByRole("button", "Ethernet verwenden 192.0.2.20", adapters) as HTMLButtonElement).disabled).toBe(true);
    await click(getByRole("button", "WLAN verwenden 192.0.2.30", adapters));
    await click(getByRole("button", "Automatisch wählen", adapters));
    expect(calls("remote.configure")).toEqual([{ interfaceId: "wlan0" }, { interfaceId: null }]);
    expect(toast()).toHaveBeenCalledWith("Netzwerkadapter übernommen.");
    // No private adapter: said plainly, nothing to choose.
    await hostSends(status({ listening: false, address: null, reason: "noAddress" }));
    expect(getByRole("group", "Netzwerkadapter").textContent).toContain("Kein Netzwerkadapter mit privater Adresse gefunden.");
    expect(queryByRole("button", "Automatisch wählen")).toBeNull();
  });

  it("switch back to panel keeps devices paused", async () => {
    // Review focus 5: Panel → Handy → Beides → Panel; the devices stay paired (paused), nothing removes them.
    current = status({ usage: "panel", enabled: false, listening: false, address: null, reason: "off",
      devices: [device({ connected: false }), device({ id: "d2", name: "Testtablet", form: "tablet", connected: false })] });
    await open("display");
    for (const [name, usage] of [["Handy & Tablet", "devices"], ["Beides", "both"], ["Zweiter Bildschirm", "panel"]] as const) {
      await click(usageRadio(name));
      expect(current.usage).toBe(usage);
      expect(usageRadio(name).getAttribute("aria-checked")).toBe("true");
    }
    expect(calls("remote.usage")).toEqual([{ usage: "devices" }, { usage: "both" }, { usage: "panel" }]);
    expect(toast()).toHaveBeenLastCalledWith("Zweiter Bildschirm eingestellt. Gekoppelte Geräte sind pausiert und bleiben gespeichert.");
    await click(sectionButton("remote"));
    const list = pane().querySelector<HTMLElement>(".remote-devices")!;
    expect([...list.querySelectorAll(".remote-device strong")].map((s) => s.textContent)).toEqual(["Testgerät", "Testtablet"]);
    expect(list.textContent).toContain("2 Geräte pausiert");
    // In the area the choice is offered again to switch phones and tablets back on.
    expect(usageRadio("Zweiter Bildschirm").getAttribute("aria-checked")).toBe("true");
    expect(queryByRole("switch", "Handy & Tablet")).toBeNull();
    expect(calls("remote.device.remove")).toEqual([]);
    expect(calls("remote.device.removeAll")).toEqual([]);
  });
});

describe("notification area (remote.open)", () => {
  function Listener({ onSettings }: { onSettings: (tab: string) => void }) {
    useRemoteOpen(onSettings);
    return null;
  }
  it("tray open pair opens pair dialog", async () => {
    const seen: string[] = [];
    const pair = () => seen.push("pair"), center = () => seen.push("center");
    window.addEventListener(openPairingEvent, pair);
    window.addEventListener(openDeviceCenterEvent, center);
    const onSettings = vi.fn();
    try {
      await render(<Listener onSettings={onSettings} />);
      const send = (target: "pair" | "center" | "settings") => act(async () => { for (const listener of remoteEvents.open) listener({ target }); });
      await send("pair");
      expect(seen).toEqual(["pair"]);
      await send("center");
      expect(seen).toEqual(["pair", "center"]);
      expect(onSettings).not.toHaveBeenCalled();
      await send("settings");
      expect(onSettings).toHaveBeenCalledWith("remote");
      // Listens once (StrictMode runs effects twice) and stops when unmounted.
      expect(remoteEvents.open.size).toBe(1);
      cleanup();
      expect(remoteEvents.open.size).toBe(0);
    } finally {
      window.removeEventListener(openPairingEvent, pair);
      window.removeEventListener(openDeviceCenterEvent, center);
    }
  });
});
