// Component and rule tests (happy-dom, no host) of the remote access over a private VPN: the sub-area "Unterwegs (über
// Tailscale)" of Handy & Tablet (the switch off by default, the folded guide with the official links, the checklist, the
// firewall rule, the check, the MagicDNS name) and the search, the pairing dialog without an address choice, the page's
// VPN route and handover helpers, and the help's VPN steps. The host is a stand-in answering the remote.* commands like
// the contract (commands.ts). Every address and name is invented (documentation range 192.0.2.x, 100.101.102.103,
// pc.example-tailnet.ts.net).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const remoteEvents = vi.hoisted(() => ({ status: new Set<(status: unknown) => void>() }));
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
vi.mock("./remote/remoteApi", async (original) => ({
  ...(await original<object>()),
  onRemoteStatus: (fn: (status: unknown) => void) => { remoteEvents.status.add(fn); return () => { remoteEvents.status.delete(fn); }; },
}));

import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, queryByRole, render, settle, type } from "./test/dom";
import { emptySnapshot } from "./snapshotStore";
import { SettingsDialog } from "./dialogs/SettingsDialog";
import { TAILSCALE_LINKS, validTailnetName, vpnStatusLine } from "./dialogs/RemoteAccessSettings";
import { PairDialog } from "./devices/PairDialog";
import { canPair } from "./devices/statusLine";
import { checksFor, refusalOf, troubleshootSteps, VPN_CHECKS } from "./dialogs/troubleshootRules";
import { findLabel } from "./dialogs/searchHit";
import { settingIndex } from "./settingsSearch";
import { t } from "./i18n";
import type { RemoteStatus, RemoteVpnStatus } from "./commands";
import type { RemoteDiagnosticCheck } from "./remote/diagnostics";
import { isVpnHost } from "./remote/route";
import type { Monitor } from "./types";

const monitor: Monitor = { id: "D1", deviceName: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 1280, height: 720 };
const vpnOf = (over: Partial<RemoteVpnStatus> = {}): RemoteVpnStatus => ({
  enabled: false, listening: false, address: "100.101.102.103", reason: "off", firewall: "missing", category: "public", adapterFound: true, adapterUp: true, name: null, ...over,
});
const status = (over: Partial<RemoteStatus> = {}): RemoteStatus => ({ appAutoUpdate: true,
  usage: "devices", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok",
  category: "private", isolated: false, startHidden: true, pairing: null, devices: [], interfaces: [], interfaceId: null,
  addressChangedAt: null, usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false },
  vpn: vpnOf(), ...over,
});

/** The stand-in host: one status, changed by remote.vpn, remote.vpn.firewall and remote.diagnose like the real host. */
let current: RemoteStatus;
const selfTest = (state: RemoteDiagnosticCheck["state"]): RemoteDiagnosticCheck => ({ id: "vpn-self-reach", state, code: state === "ok" ? "ok" : "self-unreachable", params: null });
function answer(method: string, args: Record<string, unknown> = {}): unknown {
  const vpn = current.vpn!;
  const listens = (v: RemoteVpnStatus) => v.enabled && v.firewall === "ok" && v.adapterUp && !!v.address;
  switch (method) {
    case "settings.read": return { autostartAvailable: true, autostartEnabled: false };
    case "remote.status": return current;
    case "remote.vpn": {
      const next = { ...vpn, ...(typeof args.enabled === "boolean" ? { enabled: args.enabled } : {}), ...("name" in args ? { name: (args.name as string | null) || null } : {}) };
      current = { ...current, vpn: { ...next, listening: listens(next), reason: listens(next) ? null : next.enabled ? "noFirewallRule" : "off" } };
      return current;
    }
    case "remote.vpn.firewall": {
      const next = { ...vpn, firewall: args.action === "add" ? "ok" as const : "missing" as const };
      current = { ...current, vpn: { ...next, listening: listens(next), reason: listens(next) ? null : next.enabled ? "noFirewallRule" : "off" } };
      return current;
    }
    case "remote.diagnose":
      current = { ...current, diagnostics: { checks: [selfTest("ok")], running: false, lastRun: "2026-12-20T12:00:00Z",
        refusals: { counts: {} as never, total: 0, last: null, documentServed: { loopback: null, lan: null, vpn: null } }, phone: [] } };
      return current;
    case "shortcut.run": return true;
    default: return undefined;
  }
}
const run = () => fakeDeck.actions.run;
const calls = (method: string) => run().mock.calls.filter(([m]) => m === method).map(([, a]) => a);

beforeEach(() => {
  (window as unknown as { happyDOM: { setViewport: (v: { width: number; height: number }) => void } }).happyDOM.setViewport({ width: 1280, height: 720 });
  fakeDeck.reset({ snapshot: { ...emptySnapshot, monitors: [monitor] } });
  run().mockImplementation(async (method: string, a?: unknown) => answer(method, (a ?? {}) as Record<string, unknown>));
  current = status();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  remoteEvents.status.clear();
});

const open = (tab: string) => render(<SettingsDialog mode="standard" initialTab={tab} onClose={vi.fn()} actions={null} />);
const pane = () => document.querySelector<HTMLElement>(".settings-pane")!;
const checks = () => [...pane().querySelectorAll<HTMLElement>(".vpn-check")].map((li) => `${li.querySelector("strong")!.textContent}=${li.dataset.state}`);

const road = () => pane().querySelector<HTMLElement>(".remote-access")!;

describe("Einstellungen → Handy & Tablet → Unterwegs (über Tailscale)", () => {
  it("is a sub-area of Handy & Tablet, no section of its own, and the search reaches it", async () => {
    await open("remote");
    expect(road().querySelector("h3")!.textContent).toBe("Unterwegs (über Tailscale)");
    expect(document.querySelector('[data-tour="settings-tab-access"]')).toBeNull();
    const entries = settingIndex.filter((e) => /Tailscale|unterwegs/.test(e.label) || /Tailscale/.test(e.words ?? ""));
    expect(entries.map((e) => e.label)).toEqual(["Unterwegs (über Tailscale)", "Auch unterwegs erreichbar", "So richtest du Tailscale ein", "Tailscale-Name des PCs"]);
    for (const entry of entries) {
      expect(entry.tab).toBe("remote");
      expect(entry.words).toMatch(/Fernzugriff/);
      expect(findLabel(pane(), t(entry.label)), entry.label).not.toBeNull();
    }
  });

  it("says what it does, folds the guide with the official downloads away and is off by default", async () => {
    await open("remote");
    expect(road().textContent).toContain("mit derselben Kopplung und denselben Rechten");
    const toggle = getByRole("switch", "Auch unterwegs erreichbar") as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(road().querySelector(".remote-status")!.textContent).toBe("Aus.");
    // Off: no checklist, no address, nothing to handle.
    expect(checks()).toEqual([]);
    const guide = road().querySelector<HTMLDetailsElement>("details.vpn-guide-more")!;
    expect(guide.querySelector("summary")!.textContent).toBe("So richtest du Tailscale ein");
    expect(guide.open).toBe(false);
    expect(guide.textContent).toContain("Keine Portweiterleitung im Router, kein offener Zugang ins Internet und keine Cloud von EmberDeck.");
    expect(guide.textContent).toContain("Tailscale ist für private Nutzung kostenlos – Bedingungen auf der Tailscale-Website.");
    guide.open = true;
    await click(getByRole("button", "Tailscale für Windows"));
    await click(getByRole("button", "Für Android"));
    await click(getByRole("button", "Für iPhone und iPad"));
    expect(calls("shortcut.run")).toEqual([
      { type: "url", target: "https://tailscale.com/download/windows" },
      { type: "url", target: "https://tailscale.com/download/android" },
      { type: "url", target: "https://tailscale.com/download/ios" },
    ]);
    expect(Object.values(TAILSCALE_LINKS).every((url) => url.startsWith("https://tailscale.com/download/"))).toBe(true);
    // No second pairing and no address choice to understand: the paired devices take the way themselves.
    expect(guide.textContent).toContain("Fertig: Gekoppelte Geräte nutzen den Weg von selbst.");
    for (const limit of ["Der PC muss eingeschaltet sein und EmberDeck laufen.", "Handys erlauben nur ein VPN zur selben Zeit.",
      "EmberDeck nutzt hier kein HTTPS. Die Verbindung verschlüsselt das VPN."])
      expect(guide.textContent).toContain(limit);
    expect(pane().textContent).not.toContain("Über VPN koppeln");
    expect(queryByRole("button", "Gerät über VPN koppeln")).toBeNull();
  });

  it("switches on, allows the firewall and is then ready for the paired devices", async () => {
    await open("remote");
    await click(getByRole("switch", "Auch unterwegs erreichbar"));
    expect(calls("remote.vpn")).toEqual([{ enabled: true }]);
    expect(road().querySelector(".remote-status")!.textContent).toBe("Eingeschaltet, aber noch nicht erreichbar: Die Firewall-Freigabe für VPN fehlt.");
    expect(checks()).toEqual(["Tailscale-Adapter gefunden=ok", "VPN-Adresse vorhanden=ok", "Firewall-Freigabe für VPN=fail", "Zugang über VPN aktiv=fail", "Selbsttest über die VPN-Adresse=off"]);
    await click(getByRole("button", "Firewall für VPN freigeben"));
    expect(calls("remote.vpn.firewall")).toEqual([{ action: "add" }]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Firewall-Freigabe für VPN angelegt.");
    expect(road().querySelector(".remote-status")!.textContent).toBe("Bereit. Gekoppelte Geräte erreichen EmberDeck auch unterwegs.");
    expect(checks()).toContain("Zugang über VPN aktiv=ok");
    expect(road().textContent).toContain("Gekoppelte Geräte bekommen den Weg für unterwegs automatisch.");
    expect(road().textContent).toContain("Adresse des PCs im VPN: 100.101.102.103");
    // The profile is information only.
    expect(road().textContent).toContain("Netzwerkprofil des VPN-Adapters in Windows: Öffentlich. Für unterwegs ist das in Ordnung.");
    // "Verbindung prüfen" runs the diagnosis; the self-test row follows it.
    await click(getByRole("button", "Verbindung prüfen"));
    expect(calls("remote.diagnose")).toEqual([{ run: true }]);
    expect(checks()).toContain("Selbsttest über die VPN-Adresse=ok");
  });

  it("names what is missing when Tailscale is not there or not connected", async () => {
    current = status({ vpn: vpnOf({ enabled: true, adapterFound: false, adapterUp: false, address: null, reason: "noVpnAdapter" }) });
    await open("remote");
    expect(checks().slice(0, 2)).toEqual(["Tailscale-Adapter gefunden=fail", "VPN-Adresse vorhanden=fail"]);
    expect(road().textContent).toContain("Auf diesem PC ist kein Tailscale-Adapter zu finden. Tailscale installieren (siehe „So richtest du Tailscale ein“).");
    expect(road().querySelector(".remote-status")!.textContent).toBe("Eingeschaltet, aber noch nicht erreichbar: Am PC ist kein Tailscale-Adapter zu finden.");
    cleanup();
    current = status({ vpn: vpnOf({ enabled: true, adapterUp: false, address: null, reason: "noVpnAdapter" }) });
    await open("remote");
    expect(road().textContent).toContain("Tailscale ist installiert, aber nicht verbunden. Tailscale am PC öffnen und anmelden.");
  });

  it("takes only a valid MagicDNS name and can remove it", async () => {
    current = status({ vpn: vpnOf({ enabled: true, firewall: "ok", listening: true, reason: null }) });
    await open("remote");
    const field = getByRole("textbox", "Tailscale-Name des PCs") as HTMLInputElement;
    await type(field, "evil.example");
    await click(getByRole("button", "Name übernehmen"));
    expect(calls("remote.vpn")).toEqual([]);
    expect(getByRole("alert", undefined, road()).textContent).toContain("er endet auf „.ts.net“");
    await type(field, "PC.Example-Tailnet.ts.net");
    await click(getByRole("button", "Name übernehmen"));
    expect(calls("remote.vpn")).toEqual([{ name: "pc.example-tailnet.ts.net" }]);
    await click(getByRole("button", "Name entfernen"));
    expect(calls("remote.vpn")).toEqual([{ name: "pc.example-tailnet.ts.net" }, { name: null }]);
  });

  it("is not there while EmberDeck shows on the panel alone", async () => {
    current = status({ usage: "panel", listening: false, reason: "off" });
    await open("remote");
    expect(queryByRole("switch", "Auch unterwegs erreichbar")).toBeNull();
    expect(pane().querySelector(".remote-access")).toBeNull();
  });
});

describe("the pairing dialog", () => {
  const pairing = (over: Partial<NonNullable<RemoteStatus["pairing"]>> = {}) => ({ url: "http://192.0.2.20:47823/#pair=TESTSECRET", code: "ABCD-EFGH-JKMN-PQRS",
    expires: new Date(Date.now() + 120_000).toISOString(), manualExpires: new Date(Date.now() + 600_000).toISOString(), ...over });
  function pairingHost(initial: RemoteStatus, over: Partial<NonNullable<RemoteStatus["pairing"]>>) {
    current = initial;
    run().mockImplementation(async (method: string) => {
      if (method === "remote.pair.start") { current = { ...current, pairing: pairing(over) }; return current; }
      if (method === "remote.status") return current;
      return undefined;
    });
  }
  const address = () => document.querySelector(".device-pair-address")!.textContent;
  const iphone = () => click(getByRole("button", /^iPhone/, getByRole("group", "Welches Gerät möchtest du nutzen?")));

  it("pairs at home as before, with no address choice while the way on the road runs", async () => {
    pairingHost(status({ vpn: vpnOf({ enabled: true, listening: true, firewall: "ok", reason: null }) }), {});
    await render(<PairDialog onClose={() => undefined} onSetUp={() => undefined} />);
    await settle();
    // Only the kind of device is asked for, never an address.
    await iphone();
    expect(document.querySelector('[role="radiogroup"], select')).toBeNull();
    expect(address()).toBe("http://192.0.2.20:47823");
    expect(document.body.textContent).toContain("PC und iPhone brauchen dasselbe WLAN.");
    expect(document.body.textContent).toContain("Unverschlüsselt im WLAN – nur im eigenen Heimnetz nutzen");
    expect(document.body.textContent).not.toMatch(/VPN|Tailscale/);
    await click(getByRole("button", "Weiter")); await click(getByRole("button", "Weiter"));
    expect(document.body.textContent).toContain("ABCD-EFGH-JKMN-PQRS");
  });

  it("shows the host's only address while only the VPN listener runs", async () => {
    pairingHost(status({ listening: false, address: null, reason: "publicProfile", category: "public", vpn: vpnOf({ enabled: true, listening: true, firewall: "ok", reason: null }) }),
      { url: "http://100.101.102.103:47823/#pair=TESTSECRET" });
    await render(<PairDialog onClose={() => undefined} onSetUp={() => undefined} />);
    await settle();
    await iphone();
    expect(calls("remote.pair.start")).toHaveLength(1);
    expect(address()).toBe("http://100.101.102.103:47823");
    // The device reaches the PC over the VPN then: being on the same Wi-Fi is not what it needs, and nothing goes
    // unencrypted through one.
    expect(document.body.textContent).not.toContain("WLAN");
    expect(document.body.textContent).toContain("Dein iPhone muss dafür mit Tailscale verbunden sein.");
  });
});

describe("rules and words", () => {
  it("pairs over the VPN listener alone", () => {
    expect(canPair(status({ listening: false, vpn: vpnOf({ listening: true }) }))).toBe(true);
    expect(canPair(status({ listening: false }))).toBe(false);
  });

  it("checks a MagicDNS name like the host", () => {
    expect(validTailnetName(" PC.Example-Tailnet.TS.NET ")).toBe("pc.example-tailnet.ts.net");
    for (const bad of ["ts.net", "tail.ts.net", "pc..ts.net", "-pc.tail.ts.net", "pc.tail.ts.net.", "pc.tail.ts.net:47823", "evil.example", "100.101.102.103", "pc_1.tail.ts.net", ""])
      expect(validTailnetName(bad), bad).toBeNull();
  });

  it("knows the phone page's VPN route by its own address (the chip on the phone)", () => {
    for (const host of ["100.101.102.103", "100.64.0.7", "100.127.0.1", "pc.example-tailnet.ts.net", "PC.Example-Tailnet.TS.NET", "[fd7a:115c:a1e0::5]"])
      expect(isVpnHost(host), host).toBe(true);
    for (const host of ["192.168.1.20", "10.2.0.1", "100.63.0.1", "100.128.0.1", "127.0.0.1", "[::1]", "[fd00::5]", "emberdeck.local", "pc.ts.net.example", ""])
      expect(isVpnHost(host), host).toBe(false);
  });

  it("says what is true in the status line", () => {
    expect(vpnStatusLine(status()).text).toBe("Aus.");
    expect(vpnStatusLine(status({ usage: "panel" })).tone).toBe("off");
    expect(vpnStatusLine(status({ vpn: vpnOf({ enabled: true, listening: true, reason: null }) })).tone).toBe("ok");
    expect(vpnStatusLine(status({ vpn: vpnOf({ enabled: true, reason: "noVpnAddress" }) })).text).toContain("Der Tailscale-Adapter hat noch keine Adresse.");
    expect(vpnStatusLine(status({ vpn: vpnOf({ enabled: true, reason: "portInUse" }) })).text).toContain("Port 47823 benutzt schon ein anderes Programm.");
  });
});

describe("Es klappt nicht? over the VPN", () => {
  const check = (id: RemoteDiagnosticCheck["id"], state: RemoteDiagnosticCheck["state"], code: RemoteDiagnosticCheck["code"]): RemoteDiagnosticCheck => ({ id, state, code, params: null });
  const withChecks = (s: RemoteStatus, list: RemoteDiagnosticCheck[]): RemoteStatus => ({ ...s, diagnostics: { checks: list, running: false, lastRun: "2026-12-20T12:00:00Z",
    refusals: { counts: {} as never, total: 0, last: null, documentServed: { loopback: null, lan: null, vpn: null } }, phone: [] } });
  const ids = (s: RemoteStatus, symptom: "timeout" | "pairing" | "blank" | "refused" = "timeout", device: "android" | "iphone" = "android") =>
    troubleshootSteps({ symptom, via: "vpn", device, status: s }).map((step) => step.id);

  it("shows the VPN checks for the VPN", () => {
    expect(checksFor("vpn")).toBe(VPN_CHECKS);
    expect(VPN_CHECKS).toEqual(["vpn-adapter", "vpn-profile", "vpn-firewall", "vpn-listener", "vpn-self-reach", "phone-reached", "phone-boot"]);
  });

  it("leads to switching it on, installing Tailscale and the firewall rule", () => {
    expect(ids(status())[0]).toBe("vpn-off");
    expect(ids(status({ vpn: vpnOf({ enabled: true, adapterFound: false, adapterUp: false, address: null, reason: "noVpnAdapter" }) }))).toContain("vpn-no-adapter");
    expect(ids(status({ vpn: vpnOf({ enabled: true, adapterUp: false, address: null, reason: "noVpnAdapter" }) }))).toContain("vpn-adapter-down");
    expect(ids(status({ vpn: vpnOf({ enabled: true, address: null, reason: "noVpnAddress" }) }))).toContain("vpn-no-address");
    const missing = troubleshootSteps({ symptom: "timeout", via: "vpn", device: "android", status: status({ vpn: vpnOf({ enabled: true, reason: "noFirewallRule" }) }) });
    expect(missing.find((s) => s.id === "vpn-rule-missing")?.action).toBe("vpn-firewall");
    expect(ids(withChecks(status({ vpn: vpnOf({ enabled: true, reason: "noFirewallRule" }) }), [check("vpn-firewall", "fail", "uac-declined")]))).toContain("vpn-uac-declined");
    expect(ids(withChecks(status({ vpn: vpnOf({ enabled: true, firewall: "ok", listening: true, reason: null }) }), [check("vpn-self-reach", "fail", "self-unreachable")]))).toContain("vpn-self-unreachable");
    expect(ids(withChecks(status({ vpn: vpnOf({ enabled: true, firewall: "ok", listening: true, reason: null }) }), [check("vpn-profile", "warn", "profile-domain")]))).toContain("vpn-profile-domain");
  });

  it("asks to check the VPN on the phone and to pair over the VPN address, never to switch it off or take the cable", () => {
    const ready = status({ vpn: vpnOf({ enabled: true, firewall: "ok", listening: true, reason: null }) });
    expect(ids(ready, "timeout")).toContain("vpn-phone");
    expect(ids(ready, "pairing")).toEqual(expect.arrayContaining(["vpn-pair", "pair-again"]));
    expect(ids(ready, "pairing", "iphone")).toContain("vpn-pair");
    expect(ids(ready, "timeout")).not.toContain("switch-usb");
    expect(ids(ready, "timeout")).not.toContain("network-check");
    expect(ids(ready, "timeout")).not.toContain("usb-reverse");
  });

  it("reads the refusal of the VPN listener for the VPN only", () => {
    const now = Date.parse("2026-12-20T12:00:00Z");
    const refused: RemoteStatus = { ...withChecks(status(), []), diagnostics: { ...withChecks(status(), []).diagnostics!,
      refusals: { counts: {} as never, total: 1, last: { code: "host-mismatch", routeClass: "doc", listener: "vpn", at: "2026-12-20T11:59:00Z" }, documentServed: { loopback: null, lan: null, vpn: null } } } };
    expect(refusalOf({ symptom: "refused", via: "vpn", status: refused, now })).toBe("host-mismatch");
    expect(refusalOf({ symptom: "refused", via: "wlan", status: refused, now })).toBeNull();
  });
});
