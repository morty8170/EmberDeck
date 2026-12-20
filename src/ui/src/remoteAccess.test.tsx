// Component and rule tests (happy-dom, no host) of the remote access over a private VPN ("Fernzugriff", plan 14): the
// settings section (guide with the official links, the switch off by default, the checklist, the firewall rule, the
// check, the MagicDNS name), its place in the settings window and the search, the pairing dialog's address choice, and
// the help's VPN steps. The host is a stand-in answering the remote.* commands like the contract (commands.ts). Every
// address and name is invented (documentation range 192.0.2.x, 100.101.102.103, pc.example-tailnet.ts.net).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const remoteEvents = vi.hoisted(() => ({ status: new Set<(status: unknown) => void>() }));
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
vi.mock("./remote/remoteApi", async (original) => ({
  ...(await original<object>()),
  onRemoteStatus: (fn: (status: unknown) => void) => { remoteEvents.status.add(fn); return () => { remoteEvents.status.delete(fn); }; },
}));

import { fakeDeck } from "./test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle, type } from "./test/dom";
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

describe("Einstellungen → Fernzugriff", () => {
  it("sits under System next to Handy & Tablet and the search reaches its controls", async () => {
    await open("access");
    const tab = document.querySelector<HTMLElement>('nav [data-tour="settings-tab-access"]')!;
    expect(tab.textContent).toBe("Fernzugriff");
    expect(tab.getAttribute("aria-current")).toBe("page");
    expect(tab.previousElementSibling?.getAttribute("data-tour")).toBe("settings-tab-remote");
    const entries = settingIndex.filter((e) => e.tab === "access");
    expect(entries.map((e) => e.label)).toEqual(["Zugriff über VPN erlauben", "Firewall-Freigabe für VPN", "Tailscale-Name des PCs"]);
    for (const entry of entries) expect(findLabel(pane(), t(entry.label)), entry.label).not.toBeNull();
  });

  it("explains what it is and is not, links the official downloads and is off by default", async () => {
    await open("access");
    expect(pane().textContent).toContain("Dein EmberDeck von unterwegs");
    expect(pane().textContent).toContain("Keine Portweiterleitung im Router, kein offener Zugang ins Internet und keine Cloud von EmberDeck.");
    expect(pane().textContent).toContain("Tailscale ist für private Nutzung kostenlos – Bedingungen auf der Tailscale-Website.");
    await click(getByRole("button", "Tailscale für Windows"));
    await click(getByRole("button", "Für Android"));
    await click(getByRole("button", "Für iPhone und iPad"));
    expect(calls("shortcut.run")).toEqual([
      { type: "url", target: "https://tailscale.com/download/windows" },
      { type: "url", target: "https://tailscale.com/download/android" },
      { type: "url", target: "https://tailscale.com/download/ios" },
    ]);
    expect(Object.values(TAILSCALE_LINKS).every((url) => url.startsWith("https://tailscale.com/download/"))).toBe(true);
    const toggle = getByRole("switch", "Zugriff über VPN erlauben") as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(pane().querySelector(".remote-status")!.textContent).toBe("Aus.");
    // The limits are said plainly.
    for (const limit of ["Der PC muss eingeschaltet sein und EmberDeck laufen.", "Handys erlauben nur ein VPN zur selben Zeit.",
      "Über die VPN-Adresse einmal neu koppeln.", "EmberDeck nutzt hier kein HTTPS. Die Verbindung verschlüsselt das VPN."])
      expect(pane().textContent).toContain(limit);
  });

  it("switches on, allows the firewall and then shows the address for the road", async () => {
    await open("access");
    expect(checks()).toEqual(["Tailscale-Adapter gefunden=ok", "VPN-Adresse vorhanden=ok", "Firewall-Freigabe für VPN=fail", "Zugang über VPN aktiv=off", "Selbsttest über die VPN-Adresse=off"]);
    await click(getByRole("switch", "Zugriff über VPN erlauben"));
    expect(calls("remote.vpn")).toEqual([{ enabled: true }]);
    expect(pane().querySelector(".remote-status")!.textContent).toBe("Eingeschaltet, aber noch nicht erreichbar: Die Firewall-Freigabe für VPN fehlt.");
    await click(getByRole("button", "Firewall für VPN freigeben"));
    expect(calls("remote.vpn.firewall")).toEqual([{ action: "add" }]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Firewall-Freigabe für VPN angelegt.");
    expect(pane().querySelector(".remote-status")!.textContent).toBe("Bereit. Geräte in deinem VPN können sich verbinden.");
    expect(pane().querySelector(".remote-address")!.textContent).toBe("http://100.101.102.103:47823");
    expect(checks()).toContain("Zugang über VPN aktiv=ok");
    expect(getByRole("button", "Gerät über VPN koppeln")).toBeTruthy();
    // The profile is information only.
    expect(pane().textContent).toContain("Netzwerkprofil des VPN-Adapters in Windows: Öffentlich. Für den Fernzugriff ist das in Ordnung.");
    // "Verbindung prüfen" runs the diagnosis; the self-test row follows it.
    await click(getByRole("button", "Verbindung prüfen"));
    expect(calls("remote.diagnose")).toEqual([{ run: true }]);
    expect(checks()).toContain("Selbsttest über die VPN-Adresse=ok");
  });

  it("names what is missing when Tailscale is not there or not connected", async () => {
    current = status({ vpn: vpnOf({ enabled: true, adapterFound: false, adapterUp: false, address: null, reason: "noVpnAdapter" }) });
    await open("access");
    expect(checks().slice(0, 2)).toEqual(["Tailscale-Adapter gefunden=fail", "VPN-Adresse vorhanden=fail"]);
    expect(pane().textContent).toContain("Auf diesem PC ist kein Tailscale-Adapter zu finden. Tailscale installieren (Schritt 1).");
    expect(pane().querySelector(".remote-status")!.textContent).toBe("Eingeschaltet, aber noch nicht erreichbar: Am PC ist kein Tailscale-Adapter zu finden.");
    cleanup();
    current = status({ vpn: vpnOf({ enabled: true, adapterUp: false, address: null, reason: "noVpnAdapter" }) });
    await open("access");
    expect(pane().textContent).toContain("Tailscale ist installiert, aber nicht verbunden. Tailscale am PC öffnen und anmelden.");
  });

  it("takes only a valid MagicDNS name and can remove it", async () => {
    current = status({ vpn: vpnOf({ enabled: true, firewall: "ok", listening: true, reason: null }) });
    await open("access");
    const field = getByRole("textbox", "Tailscale-Name des PCs") as HTMLInputElement;
    await type(field, "evil.example");
    await click(getByRole("button", "Name übernehmen"));
    expect(calls("remote.vpn")).toEqual([]);
    expect(getByRole("alert", undefined, pane()).textContent).toContain("er endet auf „.ts.net“");
    await type(field, "PC.Example-Tailnet.ts.net");
    await click(getByRole("button", "Name übernehmen"));
    expect(calls("remote.vpn")).toEqual([{ name: "pc.example-tailnet.ts.net" }]);
    expect([...pane().querySelectorAll(".remote-address")].map((p) => p.textContent)).toEqual(["http://100.101.102.103:47823", "http://pc.example-tailnet.ts.net:47823"]);
    await click(getByRole("button", "Name entfernen"));
    expect(calls("remote.vpn")).toEqual([{ name: "pc.example-tailnet.ts.net" }, { name: null }]);
  });

  it("waits for the usage with phones and tablets", async () => {
    current = status({ usage: "panel", listening: false, reason: "off" });
    await open("access");
    expect(queryByRole("switch", "Zugriff über VPN erlauben")).toBeNull();
    expect(pane().textContent).toContain("Erst „Handy & Tablet“ als Nutzungsart wählen.");
  });

  it("is pointed to from Handy & Tablet", async () => {
    await open("remote");
    expect(getByRole("button", "Von unterwegs verbinden: Fernzugriff")).toBeTruthy();
  });
});

describe("the pairing dialog's address", () => {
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

  it("lets the person choose Wi-Fi or VPN while both listeners run", async () => {
    pairingHost(status({ vpn: vpnOf({ enabled: true, listening: true, firewall: "ok", reason: null }) }), { vpnUrl: "http://100.101.102.103:47823/#pair=TESTSECRET" });
    await render(<PairDialog onClose={() => undefined} onSetUp={() => undefined} />);
    await settle();
    const choice = getByRole("radiogroup", "Adresse im QR-Code");
    expect(allByRole("radio", choice).map(nameOf)).toEqual(["Über WLAN", "Über VPN"]);
    expect(address()).toBe("http://192.0.2.20:47823");
    expect(document.body.textContent).toContain("Ein Handy oder Tablet im selben WLAN verbinden.");
    await click(getByRole("radio", "Über VPN", choice));
    expect(address()).toBe("http://100.101.102.103:47823");
    expect(document.body.textContent).toContain("Ein Handy oder Tablet über dein privates VPN verbinden.");
    expect(document.body.textContent).toContain("Am Handy muss das VPN (zum Beispiel Tailscale) verbunden sein.");
    // The short code is the same window's.
    expect(document.body.textContent).toContain("ABCD-EFGH-JKMN-PQRS");
  });

  it("offers no choice without the VPN, and only the VPN address while only that listener runs", async () => {
    pairingHost(status(), {});
    await render(<PairDialog onClose={() => undefined} onSetUp={() => undefined} />);
    await settle();
    expect(queryByRole("radiogroup", "Adresse im QR-Code")).toBeNull();
    cleanup();
    pairingHost(status({ listening: false, address: null, reason: "publicProfile", category: "public", vpn: vpnOf({ enabled: true, listening: true, firewall: "ok", reason: null }) }),
      { url: "http://100.101.102.103:47823/#pair=TESTSECRET", vpnUrl: "http://100.101.102.103:47823/#pair=TESTSECRET" });
    await render(<PairDialog onClose={() => undefined} onSetUp={() => undefined} />);
    await settle();
    expect(calls("remote.pair.start")).toHaveLength(2);
    expect(queryByRole("radiogroup", "Adresse im QR-Code")).toBeNull();
    expect(address()).toBe("http://100.101.102.103:47823");
    expect(document.body.textContent).toContain("Ein Handy oder Tablet über dein privates VPN verbinden.");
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
