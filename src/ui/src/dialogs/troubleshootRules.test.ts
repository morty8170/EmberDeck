// The rules of "Es klappt nicht?" (troubleshootRules.ts): symptom + the diagnosis's checks + refusals + phone reports +
// the USB opening → ordered steps. Invented status (documentation addresses only, no real names).
import { describe, expect, it } from "vitest";
import type { RemoteStatus } from "../commands";
import { REMOTE_REFUSAL_CODES, type RemoteCheckCode, type RemoteCheckId, type RemoteDiagnosticsView } from "../remote/diagnostics";
import { BOOT_CODES } from "../remote/bootCodes";
import { APP_CODES, isAppCode } from "../devices/appCodes";
import { checkLabels, checksFor, pcClean, SYMPTOMS, troubleSigns, troubleshootSteps, type Symptom, type TroubleDevice, type TroubleInput, type TroubleVia } from "./troubleshootRules";

const NOW = Date.parse("2026-12-15T12:00:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

const counts = Object.fromEntries(REMOTE_REFUSAL_CODES.map((c) => [c, 0])) as RemoteDiagnosticsView["refusals"]["counts"];
function diagnostics(over: Partial<RemoteDiagnosticsView> = {}): RemoteDiagnosticsView {
  return { checks: [], running: false, lastRun: ago(0), refusals: { counts, total: 0, last: null, documentServed: { loopback: null, lan: null } }, phone: [], ...over };
}
function status(over: Partial<RemoteStatus> = {}): RemoteStatus {
  return { appAutoUpdate: true,
    usage: "devices", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private",
    isolated: false, startHidden: false, pairing: null, devices: [], interfaces: [], interfaceId: null, addressChangedAt: null,
    usb: { enabled: true, listening: true, reason: null, adb: "ok", source: "path", devices: [], reverse: true },
    diagnostics: diagnostics(), ...over,
  };
}
/** A status whose diagnosis found exactly these checks (state "fail"). */
const found = (checks: [RemoteCheckId, RemoteCheckCode, Record<string, string>?][], over: Partial<RemoteStatus> = {}) =>
  status({ ...over, diagnostics: diagnostics({ checks: checks.map(([id, code, params]) => ({ id, state: "fail" as const, code, params: params ?? null })) }) });

/** A paired Android phone with the app, away right now. */
const appOnPhone = (): RemoteStatus["devices"] => [{ id: "dev-0001", name: "Testgerät", form: "phone", tier: "view", scopes: [], haScripts: false, pcActions: false, layoutId: null, viewport: null,
  connected: false, secure: false, pairedAt: ago(100), lastSeen: ago(50), lastClient: "app 1.0.0 · WebView 124" }];
const steps = (s: RemoteStatus, symptom: Symptom, via: TroubleVia = "wlan", device?: TroubleDevice, code?: string, extra: Partial<TroubleInput> = {}) =>
  troubleshootSteps({ symptom, via, device, code, status: s, now: NOW, ...extra });
const ids = (...args: Parameters<typeof steps>) => steps(...args).map((s) => s.id);

describe("Es klappt nicht?: rules from the PC's checks", () => {
  it("network profile: public and unknown get their own step with the way to Windows; unknown is never called public", () => {
    const pub = steps(found([["network-profile", "profile-public"]]), "timeout");
    expect(pub[0]).toMatchObject({ id: "profile-public", action: "network" });
    const unknown = steps(found([["network-profile", "profile-unknown"]]), "timeout");
    expect(unknown[0]).toMatchObject({ id: "profile-unknown", action: "network" });
    expect(unknown.map((s) => s.id)).not.toContain("profile-public");
    expect(unknown[0].title).not.toContain("Öffentlich");
  });

  it("firewall: a missing rule and a declined Windows prompt both offer to allow it, the prompt not twice", () => {
    expect(steps(found([["firewall-rule", "rule-missing"]]), "timeout")[0]).toMatchObject({ id: "rule-missing", action: "firewall" });
    const declined = ids(found([["firewall-rule", "uac-declined"]], { firewall: "missing" }), "timeout");
    expect(declined[0]).toBe("uac-declined");
    expect(declined).not.toContain("rule-missing");
    expect(steps(found([["firewall-rule", "uac-declined"]]), "timeout")[0].action).toBe("firewall");
  });

  it("a taken port counts only for the way that lost it, and says what another one costs", () => {
    const at = (listener: string, over: Partial<RemoteStatus> = {}) => found([["port-free", "port-in-use", { listener }]], over);
    expect(ids(at("lan", { listening: false, reason: "portInUse" }), "timeout")).toContain("port");
    // Only the cable's listener: the Wi-Fi works, so nobody with a phone in the Wi-Fi is sent to give up the port.
    expect(ids(at("loopback"), "timeout")).not.toContain("port");
    const cable = { enabled: true, listening: false, reason: "portInUse", adb: "ok", source: "path", devices: [], reverse: false } as RemoteStatus["usb"];
    const step = steps(at("loopback", { usb: cable }), "usb-not-found", "usb", "android").find((s) => s.id === "port")!;
    expect(step.detail).toBe("Ein anderes Programm benutzt den Port, oder Windows hat ihn reserviert. Wird er frei, geht es von selbst weiter. Sonst in den Einstellungen „Freien Port nehmen“ wählen, die Firewall erneut freigeben und alle Geräte neu koppeln.");
  });

  it("a blocking Windows rule is named; another program's firewall is only 'bitte prüfen' with the port", () => {
    expect(steps(found([["firewall-blocking", "block-rule"]]), "timeout")[0]).toMatchObject({ id: "block-rule" });
    const third = steps(found([["firewall-blocking", "third-party-firewall"]]), "timeout").find((s) => s.id === "third-party-firewall")!;
    expect(third.verify).toBe(true);
    expect(third.detail).toContain("{port}");
  });

  it("adapters: a virtual adapter and an automatic choice between several networks offer to choose one", () => {
    expect(steps(found([["adapter-virtual", "adapter-virtual"]]), "timeout")[0]).toMatchObject({ id: "adapter-virtual", action: "adapter" });
    expect(steps(found([["adapter-choice", "adapter-multiple"]]), "blank")[0]).toMatchObject({ id: "adapter-multiple", action: "adapter" });
  });

  it("the server not answering at its own Wi-Fi address", () => {
    expect(steps(found([["self-reach-lan", "self-unreachable"]]), "pc-silent")[0]).toMatchObject({ id: "self-unreachable", action: "retry" });
  });

  it("nothing reached the PC over Wi-Fi: honest network checks, and the cable as a way round for Android only", () => {
    // The app is on the phone already (without it, the app itself is the way: below).
    const devices = appOnPhone();
    const android = steps(found([["phone-reached", "not-reached"]], { devices }), "timeout", "wlan", "android");
    expect(android.map((s) => s.id)).toEqual(expect.arrayContaining(["not-reached", "network-check", "switch-usb"]));
    expect(android.find((s) => s.id === "network-check")!.verify).toBe(true);
    expect(android.at(-1)!.id).toBe("switch-usb");
    expect(ids(found([["phone-reached", "no-request"]]), "timeout", "wlan", "iphone")).not.toContain("switch-usb");
    // The way leads to the USB assistant, also with the cable switched off: the help never switches it on itself, since
    // that may load Google's tools, and only the assistant's switch says so (R37).
    expect(android.at(-1)!.action).toBe("usb-show");
    const off = steps(found([["phone-reached", "not-reached"]], { devices, usb: { ...status().usb, enabled: false } }), "timeout", "wlan", "android").at(-1)!;
    expect(off).toMatchObject({ id: "switch-usb", action: "usb-show" });
    expect(off.detail).toContain("Im USB-Assistenten „USB-Verbindung erlauben“ einschalten.");
    expect(android.at(-1)!.detail).not.toContain("einschalten");
  });

  it("the PC's blockers come before the network, the network before the phone", () => {
    const order = ids(found([["phone-boot", "phone-error", { bootCode: "E-BOOT-TIMEOUT" }], ["phone-reached", "not-reached"], ["network-profile", "profile-public"]]), "blank");
    expect(order.indexOf("profile-public")).toBeLessThan(order.indexOf("not-reached"));
    expect(order.indexOf("not-reached")).toBeLessThan(order.indexOf("boot-timeout"));
  });

  it("falls back to the status's reason where no check ran", () => {
    expect(ids(status({ listening: false, reason: "publicProfile", category: "public", diagnostics: null }), "timeout")[0]).toBe("profile-public");
    expect(ids(status({ listening: false, reason: "publicProfile", category: "unknown", diagnostics: null }), "timeout")[0]).toBe("profile-unknown");
    expect(ids(status({ listening: false, reason: "noFirewallRule", firewall: "missing", diagnostics: null }), "timeout")[0]).toBe("rule-missing");
    expect(ids(status({ usage: "panel", listening: false, reason: "off" }), "pc-silent")[0]).toBe("turn-on");
  });
});

describe("Es klappt nicht?: the cable", () => {
  it("the phone asks to allow USB debugging", () => {
    expect(steps(found([["usb-device", "device-unauthorized"]]), "usb-not-found", "usb", "android")[0]).toMatchObject({ id: "usb-unauthorized" });
  });
  it("the forwarding is missing", () => {
    expect(steps(found([["usb-reverse", "reverse-missing"]]), "timeout", "usb", "android")[0]).toMatchObject({ id: "usb-reverse", action: "retry" });
  });
  it("a forwarding on every address of the phone is said, never hidden (H-I1)", () => {
    const list = steps(found([["usb-reverse", "reverse-wide"]]), "pc-silent", "usb", "android");
    expect(list[0]).toMatchObject({ id: "usb-reverse-wide", title: "USB-Weiterleitung auch im WLAN des Handys erreichbar" });
    expect(list[0].detail).toContain("WLAN des Handys");
    expect(list[0].action).toBeUndefined();
    // Only for the cable: the Wi-Fi help does not show it.
    expect(ids(found([["usb-reverse", "reverse-wide"]]), "pc-silent", "wlan", "android")).not.toContain("usb-reverse-wide");
  });
  it("the cable's list shows the host's three app checks after the forwarding, Wi-Fi's none of them (lane L2, integration)", () => {
    const usb = checksFor("usb");
    expect(usb.slice(usb.indexOf("usb-reverse"), usb.indexOf("phone-reached") + 1)).toEqual(["usb-reverse", "app-installed", "app-install", "app-start", "phone-reached"]);
    expect(checksFor("wlan").filter((id) => id.startsWith("app-"))).toEqual([]);
    expect([checkLabels["app-installed"], checkLabels["app-install"], checkLabels["app-start"]]).toEqual(["EmberDeck-App auf dem Handy", "Letzte App-Installation", "Start der App"]);
  });
  it("knows the codes the app shows itself: E-APP-CABLE-PROOF and E-APP-HTTP with their steps, never E-APP-NO-PC (docs review)", () => {
    const cable = steps(status(), "app", "usb", "android", "E-APP-CABLE-PROOF");
    expect(cable.find((x) => x.id === "app-E-APP-CABLE-PROOF")).toMatchObject({ title: "Am Kabel antwortet nicht dieser PC", action: "usb-show" });
    expect(cable.find((x) => x.id === "app-E-APP-CABLE-PROOF")!.detail).toContain("Öffnen und koppeln");
    const http = steps(status(), "app", "usb", "android", "E-APP-HTTP");
    expect(http.find((x) => x.id === "app-E-APP-HTTP")).toMatchObject({ title: "EmberDeck hat die Seite abgelehnt", action: "usb-show" });
    // The app has no code for "no PC yet" (its set-up screen asks for the address).
    expect(isAppCode("E-APP-NO-PC")).toBe(false);
  });
  it("no step and no code of an Android device leads into a browser: the app over the cable is its way", () => {
    // Every symptom over every way, and every code the app knows.
    const all = [...SYMPTOMS.flatMap((symptom) => (["wlan", "usb", "vpn"] as const).flatMap((via) => steps(status(), symptom, via, "android"))),
      ...APP_CODES.flatMap((code) => steps(status(), "app", "usb", "android", code)),
      ...(["revoked", "auth", "mac"] as const).flatMap((code) => steps(status(), "code", "wlan", "android", code)),
      ...steps(status({ addressChangedAt: ago(5) }), "timeout", "wlan", "android")];
    for (const step of all) {
      expect(step.detail, step.id).not.toMatch(/im Browser verbinden|QR-Code scannen|kurzen Code koppeln/);
      expect(step.action, step.id).not.toBe("pair");
    }
    // A phone without the app yet: where to go; one with the app is not told again.
    expect(steps(status(), "timeout", "wlan", "android").find((x) => x.id === "android-app")).toMatchObject({ action: "usb-show" });
    const withApp = status({ devices: appOnPhone() });
    expect(ids(withApp, "timeout", "wlan", "android")).toEqual(["network-check", "switch-usb"]);
    // A code only a new EmberDeck or another Android helps with has no button that would not.
    for (const code of ["E-APP-MISSING", "E-APP-INSTALL-ANDROID"]) expect(steps(status(), "app", "usb", "android", code)[0].action, code).toBeUndefined();
  });
  it("no phone on the cable: cable, debugging and the driver (bitte prüfen)", () => {
    const list = steps(found([["usb-device", "no-device"]]), "usb-not-found", "usb", "android");
    expect(list.map((s) => s.id).slice(0, 2)).toEqual(["usb-no-device", "usb-driver"]);
    expect(list[1].verify).toBe(true);
  });
  it("the cable switched off: switch it on first, in the USB assistant (with its download note); an iPhone cannot use it at all", () => {
    for (const adb of ["missing", "unknown", "ok"] as const) {
      const first = steps(status({ usb: { ...status().usb, enabled: false, adb } }), "usb-not-found", "usb", "android")[0];
      expect(first, adb).toMatchObject({ id: "usb-enable", action: "usb-show" });
      expect(first.detail).toContain("Fehlt das Android-Werkzeug, lädt EmberDeck es dann von Google");
    }
    expect(ids(status(), "usb-not-found", "usb", "iphone")[0]).toBe("ios-wlan-only");
  });
  it("the USB opening's outcome: refused by the server with its code, nothing arrived, or Android did not open it", () => {
    const opened = (state: "refused" | "noResponse" | "failed", code: string | null = null) =>
      status({ usb: { ...status().usb, opened: { serial: "TEST0001", ok: state !== "failed", state, code } } });
    expect(steps(opened("refused", "fetch-site"), "refused", "usb", "android")[0]).toMatchObject({ id: "refusal-fetch-site", action: "address" });
    expect(steps(opened("noResponse"), "timeout", "usb", "android").map((s) => s.id)).toContain("usb-no-response");
    expect(steps(opened("failed"), "blank", "usb", "android").map((s) => s.id)).toContain("usb-open-failed");
  });
});

describe("Es klappt nicht?: refusals and codes", () => {
  it("fetch-site: type the address by hand (the check's parameter, the code read off the phone, or a recent refusal)", () => {
    expect(steps(found([["phone-reached", "page-refused", { refusal: "fetch-site", route: "doc", listener: "loopback" }]]), "refused", "usb", "android")[0])
      .toMatchObject({ id: "refusal-fetch-site", action: "address" });
    expect(ids(status(), "code", "wlan", "android", "fetch-site")).toContain("refusal-fetch-site");
    const last = (minutes: number, listener: "lan" | "loopback") => status({ diagnostics: diagnostics({
      refusals: { counts, total: 1, last: { code: "fetch-site", routeClass: "doc", listener, at: ago(minutes) }, documentServed: { loopback: null, lan: null } } }) });
    expect(ids(last(5, "loopback"), "refused", "usb", "android")[0]).toBe("refusal-fetch-site");
    // An old refusal, or one on the other listener, is not this problem's.
    expect(ids(last(120, "lan"), "blank", "wlan", "android")).not.toContain("refusal-fetch-site");
    expect(ids(last(5, "loopback"), "blank", "wlan", "android")).not.toContain("refusal-fetch-site");
  });
  it("host-mismatch: type the address exactly as shown", () => {
    expect(steps(found([["phone-reached", "page-refused", { refusal: "host-mismatch" }]]), "refused")[0]).toMatchObject({ id: "refusal-host", action: "address" });
  });
  it("revoked and a failed sign-in lead to pairing again", () => {
    expect(steps(status(), "code", "wlan", "iphone", "revoked")[0]).toMatchObject({ id: "refusal-revoked", action: "pair" });
    expect(steps(status(), "code", "wlan", "iphone", "auth")[0]).toMatchObject({ id: "refusal-auth", action: "pair" });
    // Android pairs through the app: the USB assistant instead of a QR code.
    for (const code of ["revoked", "auth"]) {
      const step = steps(status(), "code", "wlan", "android", code)[0];
      expect(step).toMatchObject({ id: `refusal-${code}`, action: "usb-show" });
      expect(step.detail).toContain("„Öffnen und koppeln“");
    }
  });
  it("start codes: E-BOOT-ERROR, E-BROWSER-OLD, E-INIT-TIMEOUT and the others each have their step", () => {
    expect(ids(status(), "code", "wlan", "iphone", BOOT_CODES.bootError)).toEqual(["boot-error"]);
    expect(ids(status(), "code", "wlan", "iphone", BOOT_CODES.browserOld)).toEqual(["browser-old"]);
    // What is needed, and that an iPhone or iPad without that update cannot show EmberDeck (the phone's notice says it, too).
    const old = steps(status(), "code", "wlan", "iphone", BOOT_CODES.browserOld)[0];
    expect(old.detail).toContain("iOS bzw. iPadOS 17");
    expect(old.detail).toContain("kann es EmberDeck nicht anzeigen");
    // A browser on Android that cannot show the page: the app needs none.
    expect(ids(status(), "code", "wlan", "android", BOOT_CODES.bootError)).toEqual(["boot-error", "android-app"]);
    expect(ids(status(), "code", "wlan", "android", BOOT_CODES.browserOld)).toEqual(["browser-old", "android-app"]);
    expect(ids(status(), "code", "wlan", "android", BOOT_CODES.initTimeout)).toEqual(["init-timeout"]);
    expect(ids(status(), "code", "wlan", "android", BOOT_CODES.bootTimeout)).toEqual(["boot-timeout"]);
    expect(ids(status(), "code", "wlan", "android", BOOT_CODES.loadFailed)).toEqual(["load-failed"]);
    expect(ids(status(), "code", "wlan", "android", BOOT_CODES.loadTimeout)).toEqual(["load-failed"]);
    // No code chosen yet: choose it first.
    expect(ids(status(), "code", "wlan", "android")[0]).toBe("code-unknown");
  });
  it("a phone's recent start report explains an empty screen; an old one does not", () => {
    const report = (minutes: number) => status({ diagnostics: diagnostics({ phone: [{ deviceId: "dev-0001", code: "E-INIT-TIMEOUT", stage: "init", listener: "lan", at: ago(minutes) }] }) });
    expect(ids(report(30), "blank")).toContain("init-timeout");
    expect(ids(report(3 * 24 * 60), "blank")).not.toContain("init-timeout");
  });
  it("takes the newest phone report by when it happened, not by when it arrived", () => {
    // The PC lists reports newest-arrived first; a kept failure sent after the next sign-in arrives late but is older.
    const phone = [
      { deviceId: "dev-0001", code: "E-BOOT-TIMEOUT" as const, stage: "boot" as const, listener: "lan" as const, at: ago(90) },
      { deviceId: "dev-0001", code: "E-INIT-TIMEOUT" as const, stage: "init" as const, listener: "lan" as const, at: ago(10) },
    ];
    const list = ids(status({ diagnostics: diagnostics({ phone }) }), "blank");
    expect(list).toContain("init-timeout");
    expect(list).not.toContain("boot-timeout");
  });
});

describe("Es klappt nicht?: symptoms without a finding", () => {
  it("an empty screen: the page never went out → the network; it went out → the phone's browser", () => {
    const served = (lan: string | null) => status({ diagnostics: diagnostics({ refusals: { counts, total: 0, last: null, documentServed: { loopback: null, lan } } }) });
    expect(ids(served(null), "blank")).toEqual(["not-reached", "network-check"]);
    expect(ids(served(ago(1)), "blank")).toEqual(["reload-phone", "browser-update"]);
  });
  it("pairing: start again and confirm the comparison code; iPhone and iPad through the Home Screen", () => {
    expect(ids(status(), "pairing", "wlan", "android")).toEqual(["pair-again", "pair-confirm"]);
    expect(ids(status(), "pairing", "wlan", "iphone")).toEqual(["pair-ios", "pair-again", "pair-confirm"]);
    expect(steps(status(), "pairing")[0].action).toBe("pair");
  });
  it("'Zugriff verweigert' without a known refusal: typing the address, on Android the app", () => {
    expect(ids(status(), "refused", "wlan", "iphone")).toEqual(["type-address", "safari-warns"]);
    expect(ids(status(), "refused", "usb", "android")).toEqual(["android-app"]);
    expect(ids(status(), "refused", "wlan", "android")).toEqual(["android-app"]);
  });
  it("the PC does not answer: keep it awake and check the network (both 'bitte prüfen')", () => {
    const list = steps(status(), "pc-silent", "wlan", "iphone");
    expect(list.map((s) => s.id)).toEqual(["pc-awake", "network-check"]);
    expect(list.every((s) => s.verify)).toBe(true);
  });
  it("an iPhone or iPad that never gets the page: Safari may warn about plain HTTP, others do not hear of it", () => {
    for (const symptom of ["timeout", "blank", "refused"] as const) {
      const never = status({ diagnostics: diagnostics({ refusals: { counts, total: 0, last: null, documentServed: { loopback: null, lan: null } } }) });
      expect([symptom, ids(never, symptom, "wlan", "ipad").includes("safari-warns")]).toEqual([symptom, true]);
      expect([symptom, ids(never, symptom, "wlan", "android").includes("safari-warns")]).toEqual([symptom, false]);
    }
    const there = status({ diagnostics: diagnostics({ refusals: { counts, total: 0, last: null, documentServed: { loopback: null, lan: ago(1) } } }) });
    expect(ids(there, "blank", "wlan", "iphone")).not.toContain("safari-warns");
  });
  it("every step once, every action one the dialog knows", () => {
    const all = steps(found([["phone-reached", "not-reached"], ["firewall-rule", "rule-missing"]]), "timeout", "wlan", "android");
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    for (const s of all) expect([undefined, "firewall", "network", "adapter", "usb-show", "pair", "address", "retry", "settings"]).toContain(s.action);
  });
});

describe("Es klappt nicht?: when the device centre offers it, and an honest 'nothing found'", () => {
  it("offers the help after a recent refusal or failed start while no device is connected", () => {
    const refusal = status({ diagnostics: diagnostics({ refusals: { counts, total: 1, last: { code: "fetch-site", routeClass: "doc", listener: "lan", at: ago(10) }, documentServed: { loopback: null, lan: null } } }) });
    expect(troubleSigns(refusal, NOW)).toBe(true);
    const connected = { ...refusal, devices: [{ id: "dev-0001", name: "Testgerät", form: "phone" as const, tier: "view" as const, scopes: [], haScripts: false, pcActions: false,
      layoutId: null, viewport: null, connected: true, secure: false, pairedAt: ago(100), lastSeen: ago(0) }] };
    expect(troubleSigns(connected, NOW)).toBe(false);
    expect(troubleSigns(status(), NOW)).toBe(false);
    expect(troubleSigns(status({ diagnostics: null }), NOW)).toBe(false);
  });
  it("says when the PC's checks found nothing (and not before a run)", () => {
    expect(pcClean(status({ diagnostics: diagnostics({ checks: [{ id: "network-profile", state: "ok", code: "ok", params: null }] }) }))).toBe(true);
    expect(pcClean(status())).toBe(false);
    expect(pcClean(found([["network-profile", "profile-public"]]))).toBe(false);
  });
});
