// Component tests (happy-dom, no host): Einstellungen → Anzeige & Geräte (the switch "EmberDeck zeigen auf") and the
// area "Handy & Tablet" (status with its reason, firewall, public network, paired devices, port), and the notification
// area's entries (host event remote.open). The host is a stand-in that keeps one status and answers the remote.*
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
import { useRemoteOpen } from "./shell/useHostEvents";
import type { DeviceDefaults, RemoteDeviceInfo, RemoteScopeName, RemoteStatus, RemoteUsageName } from "./commands";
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
const everything: DeviceDefaults = { tier: "launch", scopes: allScopes, haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true };
/** The device defaults the stand-in host keeps (after the update: everything). */
let defaults: DeviceDefaults = everything;
/** The host refuses saving the defaults (the one-time raise is still pending). */
let refuseDefaults = false;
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
      if (set) defaults = set.tier === "view" ? { ...set, haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false } : set;
      return defaults;
    }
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

describe("Anzeige & Geräte: EmberDeck zeigen auf", () => {
  it("usage switch to devices explains and applies", async () => {
    current = status({ usage: "panel", enabled: false, listening: false, address: null, reason: "off" });
    await open("display");
    expect(sectionButton("display").textContent).toBe("Anzeige & Geräte");
    // The switch comes first in the section, each choice with what it does.
    expect(pane().querySelector(".field-label")?.textContent).toBe("EmberDeck zeigen auf");
    expect(usageRadio("Zweiter Bildschirm").getAttribute("aria-checked")).toBe("true");
    expect(usageRadio("Handy & Tablet").textContent).toContain("Der lokale Server startet, das PC-Fenster wird zur Gerätezentrale.");
    expect(usageRadio("Beides").textContent).toContain("Das Panel bleibt wie bisher");

    await click(usageRadio("Handy & Tablet"));
    expect(calls("remote.usage")).toEqual([{ usage: "devices" }]);
    expect(usageRadio("Handy & Tablet").getAttribute("aria-checked")).toBe("true");
    expect(usageRadio("Zweiter Bildschirm").getAttribute("aria-checked")).toBe("false");
    // It says what happened right away.
    expect(toast()).toHaveBeenCalledWith("Handy & Tablet eingestellt. Der Server startet, das PC-Fenster wird zur Gerätezentrale.");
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

  it("says that with both the device centre opens as a dialog, not as a window", async () => {
    // Finding C2-7.
    current = status({ usage: "panel", enabled: false, listening: false, address: null, reason: "off" });
    await open("display");
    expect(usageRadio("Beides").textContent).toContain("Die Gerätezentrale öffnet sich als Dialog.");
    expect(usageRadio("Beides").textContent).not.toContain("als Fenster");
  });

  it("keeps the hint about the PC's new address in the settings until the next pairing, with the way to pair", async () => {
    // Finding C2-3 (ruling R21): the device centre said it, the settings did not.
    const seen: string[] = [];
    const pair = () => seen.push("pair");
    window.addEventListener(openPairingEvent, pair);
    current = status({ addressChangedAt: "2026-12-13T09:30:00Z" });
    await open("remote");
    const hint = [...pane().querySelectorAll<HTMLElement>(".remote-hint")].find((h) => h.textContent?.includes("Adresse geändert"))!;
    expect(hint.textContent).toContain("Die Adresse des PCs hat sich geändert. Gekoppelte Geräte finden den PC erst wieder, wenn sie neu gekoppelt werden oder den neuen QR-Code scannen.");
    await click(getByRole("button", "Gerät koppeln", hint));
    window.removeEventListener(openPairingEvent, pair);
    expect(seen).toEqual(["pair"]);
    // Paired again (the host clears the time): the hint goes.
    await hostSends(status());
    expect([...pane().querySelectorAll(".remote-hint")].some((h) => h.textContent?.includes("Adresse geändert"))).toBe(false);
  });

  it("missing firewall shows button", async () => {
    current = status({ listening: false, address: null, reason: "noFirewallRule", firewall: "missing" });
    await open("display");
    const hint = pane().querySelector<HTMLElement>(".remote-hint")!;
    expect(hint.textContent).toContain("Firewall-Freigabe fehlt");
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
    // The switch shows the wish and says only what "on" means; the status line says what is true.
    expect(access.checked).toBe(true);
    expect(pane().textContent).toContain("An: Geräte im Heimnetz dürfen sich verbinden.");
    expect(pane().textContent).not.toContain("Aus. Die Firewall-Freigabe fehlt.");
    const row = pane().querySelector<HTMLElement>(".remote-status-row")!;
    expect(row.querySelector('[role="status"]')?.textContent).toBe("Eingeschaltet, aber noch nicht erreichbar: Die Firewall-Freigabe fehlt.");
    // Finding C2-8: the firewall part below has a "Freigeben" of its own; this one names what it allows.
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
    // Switched off: no reason for the server, pairing says what to do first.
    await hostSends(status({ enabled: false, listening: false, address: null, reason: "off" }));
    expect(document.getElementById(getByRole("button", "Gerät koppeln").getAttribute("aria-describedby")!)?.textContent).toBe("Erst Handy & Tablet einschalten.");
    // Ready: nothing to explain.
    await hostSends(status());
    expect(getByRole("button", "Gerät koppeln").hasAttribute("aria-describedby")).toBe(false);
    expect((getByRole("button", "Gerät koppeln") as HTMLButtonElement).disabled).toBe(false);
  });

  it("the unencrypted-network warning has its heading on a line of its own", async () => {
    await open("remote");
    const box = pane().querySelector<HTMLElement>(".remote-plain")!;
    expect([...box.children].map((c) => c.tagName)).toEqual(["STRONG", "SPAN"]);
    expect(box.querySelector("strong")?.textContent).toBe("Unverschlüsselt im WLAN – nur im eigenen Heimnetz nutzen");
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
    expect(pane().querySelector(".remote-devices")?.textContent).toContain("pausiert");
    expect(calls("remote.device.remove")).toEqual([]);
  });

  it("opens the pairing and the device centre", async () => {
    const seen: string[] = [];
    const pair = () => seen.push("pair"), center = () => seen.push("center");
    window.addEventListener(openPairingEvent, pair);
    window.addEventListener(openDeviceCenterEvent, center);
    try {
      await open("remote");
      await click(getByRole("button", "Gerät koppeln"));
      await click(getByRole("button", "Geräte & Layouts öffnen"));
      expect(seen).toEqual(["pair", "center"]);
      // Pairing needs the server: without it the button waits and the status says why.
      await hostSends(status({ listening: false, address: null, reason: "noFirewallRule", firewall: "missing" }));
      expect((getByRole("button", "Gerät koppeln") as HTMLButtonElement).disabled).toBe(true);
    } finally {
      window.removeEventListener(openPairingEvent, pair);
      window.removeEventListener(openDeviceCenterEvent, center);
    }
  });

  it("lists the devices compactly and follows the host's status events", async () => {
    current = status({ devices: [device(), device({ id: "d2", name: "Testtablet", form: "tablet", connected: false, tier: "control" })] });
    await open("remote");
    const rows = [...pane().querySelectorAll<HTMLElement>(".remote-device")];
    expect(rows.map((row) => row.querySelector("strong")?.textContent)).toEqual(["Testgerät", "Testtablet"]);
    expect(rows[0].textContent).toContain("verbunden");
    expect(rows[0].textContent).toContain("Nur ansehen");
    expect(rows[1].textContent).toContain("Teilweise erlaubt");
    expect(rows[1].textContent).not.toContain(" verbunden");
    await hostSends(status({ devices: [device({ connected: false })] }));
    expect(pane().querySelectorAll(".remote-device")).toHaveLength(1);
    expect(pane().querySelector(".remote-device")?.textContent).toContain("getrennt");
  });

  it("defaultsSectionSavesThroughRemoteDefaults", async () => {
    current = status({ devices: [device()] });
    await open("remote");
    const part = pane().querySelector<HTMLElement>(".remote-defaults")!;
    expect(part.querySelector("h3")?.textContent).toBe("Standardrechte für neue Geräte");
    // Read from the host (only reads so far); the same list as in the device centre, everything on after the update.
    expect(calls("remote.defaults").length).toBeGreaterThan(0);
    expect(calls("remote.defaults").every((args) => JSON.stringify(args) === "{}")).toBe(true);
    const rights = getByRole("group", "Was darf ein neues Gerät?", part);
    expect(allByRole("switch", rights).map((s) => [nameOf(s), (s as HTMLInputElement).checked])).toEqual([
      ["Bedienen", true], ["Home-Assistant-Skripte und Szenen", true], ["Programme und Shortcuts starten", true], ["PC-Aktionen", true],
      ["PC-Steuerung", true], ["Discord bedienen", true], ["KI-Freigaben", true]]);
    expect(allByRole("switch", getByRole("group", "Datenbereiche", part)).every((s) => (s as HTMLInputElement).checked)).toBe(true);
    expect(rights.querySelector(".rights-hint")?.textContent).toContain("Im WLAN gehen Befehle und Pfade der Anfragen unverschlüsselt übers Netz");

    // Each change goes to the host as the whole defaults ("remote.defaults" set), never to a paired device.
    await click(getByRole("switch", "PC-Steuerung", rights));
    expect(calls("remote.defaults").at(-1)).toEqual({ set: { ...everything, pcControl: false } });
    expect((getByRole("switch", "PC-Steuerung", rights) as HTMLInputElement).checked).toBe(false);
    await click(getByRole("button", "Nur ansehen", part));
    expect(calls("remote.defaults").at(-1)).toEqual({ set: { ...everything, tier: "view", haScripts: false, pcActions: false, pcControl: false,
      discordControl: false, agentApprovals: false } });
    expect(allByRole("switch", rights).some((s) => (s as HTMLInputElement).checked)).toBe(false);
    await click(getByRole("switch", "Fenster", getByRole("group", "Datenbereiche", part)));
    expect(calls("remote.defaults").at(-1)).toEqual({ set: { tier: "view", scopes: allScopes.filter((s) => s !== "windows"), haScripts: false, pcActions: false,
      pcControl: false, discordControl: false, agentApprovals: false } });
    await click(getByRole("button", "Alles erlauben", part));
    expect(calls("remote.defaults").at(-1)).toEqual({ set: everything });
    expect(allByRole("switch", rights).every((s) => (s as HTMLInputElement).checked)).toBe(true);
    expect(calls("remote.device.set")).toEqual([]);
  });

  it("shows the host's defaults again when saving them is refused (review M2)", async () => {
    await open("remote");
    const part = pane().querySelector<HTMLElement>(".remote-defaults")!;
    const rights = getByRole("group", "Was darf ein neues Gerät?", part);
    const reads = () => calls("remote.defaults").filter((args) => JSON.stringify(args) === "{}").length;
    const before = reads();
    refuseDefaults = true;
    await click(getByRole("switch", "PC-Steuerung", rights));
    // Not saved: the switch is back as the host keeps it (read again), nothing stays as if it were saved.
    expect((getByRole("switch", "PC-Steuerung", rights) as HTMLInputElement).checked).toBe(true);
    expect(reads()).toBe(before + 1);
    await click(getByRole("button", "Nur ansehen", part));
    expect(allByRole("switch", rights).every((s) => (s as HTMLInputElement).checked)).toBe(true);
    // Saving works again.
    refuseDefaults = false;
    await click(getByRole("switch", "PC-Steuerung", rights));
    expect((getByRole("switch", "PC-Steuerung", rights) as HTMLInputElement).checked).toBe(false);
  });

  it("remove asks for confirmation", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    current = status({ devices: [device(), device({ id: "d2", name: "Testtablet", form: "tablet" })] });
    await open("remote");
    await click(getByRole("button", "Testgerät entfernen"));
    expect(calls("remote.device.remove")).toEqual([]);
    const dialog = getByRole("dialog", "„Testgerät“ entfernen?");
    expect(dialog.textContent).toContain("muss es neu gekoppelt werden");
    await click(getByRole("button", "Abbrechen", dialog));
    expect(queryByRole("dialog", "„Testgerät“ entfernen?")).toBeNull();
    expect(calls("remote.device.remove")).toEqual([]);

    await click(getByRole("button", "Testgerät entfernen"));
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
    const advanced = pane().querySelector<HTMLDetailsElement>("details.remote-advanced")!;
    expect(advanced.querySelector("summary")?.textContent).toBe("Erweitert: Port und Netzwerkadapter");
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

  it("opens Erweitert by itself when the port is the reason", async () => {
    current = status({ listening: false, address: null, reason: "portInUse" });
    await open("remote");
    expect(pane().querySelector<HTMLDetailsElement>("details.remote-advanced")?.open).toBe(true);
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
