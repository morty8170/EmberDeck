// Ruling R43: every refusal on a phone or tablet names the way to the switch on the PC, worked out from the rights the
// PC said in `ready`; the switches of a device's settings have the same words. Invented device names.
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("./remoteSupport", async (original) => {
  const real = await original<typeof import("./remoteSupport")>();
  return { ...real, rightFor: vi.fn(real.rightFor) };
});
import { setLanguage, t } from "../i18n";
import type { Widget } from "../types";
import { changeText, commandWay, deviceGrants, deviceLabel, launchGranted, pcActionsGranted, refusedText, rightDetails, rightLabels, rightOrder, rightWay, wayText, widgetShown, widgetWay, type GrantWay } from "./grants";
import type { LinkState } from "./remoteLink";
import { remoteAgentApprovals, remoteDiscordControl, remotePcControl, rightFor, supportOf, type LiveKind } from "./remoteSupport";

/** Runs `body` with a table entry's commands set to `commands`, then restores them. */
function finished(entry: LiveKind | undefined, commands: string[], body: () => void) {
  const mutable = entry as { commands: readonly string[] };
  const before = mutable.commands;
  mutable.commands = commands;
  try { body(); } finally { mutable.commands = before; }
}
const kind = (k: Widget["kind"], config: Widget["config"] = {}): Widget => ({ id: `w-${k}`, kind: k, x: 0, y: 0, w: 3, h: 2, config });

const state = (rights: Partial<LinkState> = {}): LinkState => ({ role: "remote", pcControl: null, discordControl: null, agentApprovals: null, state: "open", paired: true, pairing: false, compare: null, problem: null,
  scopes: ["system", "media"], secure: false, tier: "control", name: "Testgerät", haScripts: false, pcActions: false,
  lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null, ...rights });

afterEach(() => setLanguage("de"));

describe("the way to a refused command", () => {
  it("names the right or the data area the command needs", () => {
    const way = (method: string, rights: Partial<LinkState> = {}): GrantWay => commandWay(method, state(rights));
    expect(way("power.action")).toEqual(["PC-Aktionen"]);
    expect(way("power.action", { tier: "view" })).toEqual(["Bedienen", "PC-Aktionen"]);
    expect(way("shortcut.start")).toEqual(["Programme und Shortcuts starten"]);
    expect(way("games.launch", { tier: "view" })).toEqual(["Programme und Shortcuts starten"]);
    expect(way("media.control", { tier: "view" })).toEqual(["Bedienen"]);
    expect(way("media.control", { scopes: ["system"] })).toEqual(["Medien"]);
    expect(way("ha.toggle", { scopes: ["system"] })).toEqual(["Smart Home"]);
    expect(way("ha.toggle", { scopes: ["homeAssistant"] })).toEqual(["Home-Assistant-Skripte und Szenen"]);
    expect(way("ha.toggle", { scopes: ["homeAssistant"], tier: "view" })).toEqual(["Bedienen"]);
    // With every right and area given, the host refused for another reason (not on this dashboard): no switch to name.
    expect(way("ha.toggle", { scopes: ["homeAssistant"], haScripts: true })).toEqual([]);
  });

  it("says it in one sentence, with the device's name, in both languages", () => {
    const pcActions: GrantWay = ["PC-Aktionen"];
    expect(refusedText(state(), pcActions)).toBe("Für dieses Gerät nicht freigegeben – am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → PC-Aktionen freigeben.");
    expect(wayText(state({ name: null }), ["Discord-Sprachkanal"]))
      .toBe("Am PC unter Handy & Tablet → dieses Gerät → Einstellungen → Rechte → Discord-Sprachkanal freigeben.");
    expect(wayText(null, [])).toBe("Am PC unter Handy & Tablet → dieses Gerät → Einstellungen → Rechte freigeben.");
    expect(changeText(state())).toBe("Ändern lässt sich das am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte.");
    // The device named in any sentence (other texts on the phone page use it with useDeviceName).
    expect(deviceLabel("Testgerät")).toBe("„Testgerät“");
    expect(deviceLabel(null)).toBe("dieses Gerät");
    setLanguage("en");
    expect(deviceLabel("Testgerät")).toBe("“Testgerät”");
    expect(deviceLabel(undefined)).toBe("this device");
    expect(refusedText(state(), pcActions)).toBe("Not shared with this device – enable it on the PC under Phone & tablet → “Testgerät” → Settings → Rights → PC actions.");
    expect(wayText(state(), ["Discord-Sprachkanal"]))
      .toBe("Enable it on the PC under Phone & tablet → “Testgerät” → Settings → Rights → Discord voice channel.");
    expect(changeText(state())).toBe("You can change this on the PC under Phone & tablet → “Testgerät” → Settings → Rights.");
  });

  it("the way's words are those on the PC: the area, a device's settings and its group for rights and data", () => {
    // Renaming one of them in the interface must rename it here too (the same German word, the same English one).
    for (const [lang, area, settings, rights] of [["de", "Handy & Tablet", "Einstellungen", "Rechte"], ["en", "Phone & tablet", "Settings", "Rights"]] as const) {
      setLanguage(lang);
      expect([t("Handy & Tablet"), t("Einstellungen"), t("Rechte")]).toEqual([area, settings, rights]);
      for (const text of [wayText(state(), []), refusedText(state(), []), changeText(state())])
        expect(text).toContain(`${area} → ${deviceLabel("Testgerät")} → ${settings} → ${rights}`);
    }
  });

  it("wayTextNamesNewSwitch: a refused widget or right names the switch of the device's settings (rights model)", () => {
    // The switches in the order of the rights model, with the same words as the pairing dialog and the installer.
    expect(rightOrder.map((right) => rightLabels[right])).toEqual(["Bedienen", "Home-Assistant-Skripte und Szenen", "Programme und Shortcuts starten",
      "PC-Aktionen", "PC-Steuerung", "Discord bedienen", "KI-Freigaben", "Dateien an den PC senden"]);
    // "PC-Steuerung" names HDR and capture as well.
    expect(rightDetails.pcControl).toMatch(/Fensterwechsler, HDR, Aufnahme$/);
    expect(rightWay(state({ tier: "view" }), "files")).toEqual(["Bedienen", "Dateien an den PC senden"]);
    expect(rightWay(state(), "files")).toEqual(["Dateien an den PC senden"]);
    // Each new right of its own, with "Bedienen" in front while the device only views.
    expect(wayText(state({ tier: "view" }), rightWay(state({ tier: "view" }), "pcControl")))
      .toBe("Am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → Bedienen, PC-Steuerung freigeben.");
    expect(rightWay(state(), "discordControl")).toEqual(["Discord bedienen"]);
    expect(rightWay(state(), "agentApprovals")).toEqual(["KI-Freigaben"]);
    expect(rightWay(state({ tier: "view" }), "launch")).toEqual(["Programme und Shortcuts starten"]);
    // A widget that a new right makes live (lanes L8a–c) shows the way to that switch.
    const timer: Widget = { id: "w-timer", kind: "timer", x: 0, y: 0, w: 3, h: 2, config: {} };
    vi.mocked(rightFor).mockReturnValueOnce("pcControl");
    expect(widgetWay(timer, state())).toEqual(["PC-Steuerung"]);
    setLanguage("en");
    expect(wayText(state(), rightWay(state(), "agentApprovals"))).toBe("Enable it on the PC under Phone & tablet → “Testgerät” → Settings → Rights → AI approvals.");
    expect(wayText(state(), rightWay(state(), "launch"))).toBe("Enable it on the PC under Phone & tablet → “Testgerät” → Settings → Rights → Start programs and shortcuts.");
  });

  it("names both switches when a widget lacks its data area and its right (review M-5)", () => {
    const windows = kind("windows");
    const lacks = state({ tier: "control", scopes: ["system"], pcControl: false });
    const way = widgetWay(windows, lacks);
    // In the order of the settings: what the device may do, then what it may show.
    expect(way).toEqual(["PC-Steuerung", "Fenster"]);
    expect(wayText(lacks, way)).toBe("Am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → PC-Steuerung, Fenster freigeben.");
    // "Nur ansehen": the right step names "Bedienen" as well.
    expect(widgetWay(windows, state({ tier: "view", scopes: ["system"] }))).toEqual(["Bedienen", "PC-Steuerung", "Fenster"]);
    // Only one of them missing: only that one.
    expect(widgetWay(windows, state({ scopes: ["system"], pcControl: true }))).toEqual(["Fenster"]);
    expect(widgetWay(windows, state({ scopes: ["windows"], pcControl: false }))).toEqual(["PC-Steuerung"]);
    setLanguage("en");
    expect(wayText(lacks, way)).toBe("Enable it on the PC under Phone & tablet → “Testgerät” → Settings → Rights → PC controls, Windows.");
  });

  it("shows a widget of “PC-Steuerung” live with the right, and the way to it without (lanes L8a, R15)", () => {
    finished(remotePcControl.timer, ["timer.start"], () => {
      const timer = kind("timer");
      expect(widgetShown(timer, state({ tier: "control", pcControl: true }))).toEqual({ kind: "live" });
      expect(widgetShown(timer, state({ tier: "control", pcControl: false }))).toEqual({ kind: "not-shared", way: ["PC-Steuerung"] });
      // "Nur ansehen" never uses a right it kept: the way names "Bedienen" as well.
      expect(widgetShown(timer, state({ tier: "view", pcControl: true }))).toEqual({ kind: "not-shared", way: ["Bedienen", "PC-Steuerung"] });
      expect(commandWay("timer.start", state({ pcControl: false }))).toEqual(["PC-Steuerung"]);
      expect(commandWay("timer.start", state({ pcControl: true }))).not.toContain("PC-Steuerung");
    });
  });

  it("gives “Discord bedienen” and “KI-Freigaben” their buttons only with the right, and names the switch for a refused one", () => {
    for (const [right, entry, widget, scope, label] of [
      ["discordControl", remoteDiscordControl.discord, kind("discord"), "discordVoice", "Discord bedienen"],
      ["agentApprovals", remoteAgentApprovals.agents, kind("agents", { agent: "codex" }), "agents", "KI-Freigaben"],
    ] as const) {
      finished(entry, [`${right}.test`], () => {
        const holds = state({ tier: "control", scopes: [scope], [right]: true });
        const lacks = state({ tier: "control", scopes: [scope], [right]: false });
        // Live either way (status and counts read-only), with the buttons only for a device holding the right.
        expect(widgetShown(widget, holds)).toEqual({ kind: "live" });
        expect(widgetShown(widget, lacks)).toEqual({ kind: "live" });
        expect(supportOf(widget, deviceGrants(holds))).toBe(entry);
        expect(supportOf(widget, deviceGrants(lacks))).not.toBe(entry);
        expect(commandWay(`${right}.test`, lacks)).toEqual([label]);
        expect(commandWay(`${right}.test`, state({ tier: "view", scopes: [scope], [right]: true }))).toEqual(["Bedienen", label]);
      });
    }
  });

  it("counts every right of the device only from “Bedienen” on, and a calm widget says why", () => {
    const all = state({ tier: "launch", pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true });
    expect(deviceGrants(all)).toEqual({ launch: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true });
    expect(deviceGrants(state({ tier: "view", pcControl: true, agentApprovals: true, files: true }))).toEqual({ launch: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, files: false });
    expect(deviceGrants(null)).toEqual({ launch: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, files: false });
    // What stays on the PC says so briefly (no long list of reasons any more): a whole card for itself, else the part.
    const unknown = { id: "w-x", kind: "nonsense", x: 0, y: 0, w: 1, h: 1, config: {} } as unknown as Widget;
    for (const card of [unknown, kind("phone")]) expect(widgetShown(card, all)).toEqual({ kind: "pc-only", reason: "Diese Karte bleibt am PC." });
    expect(widgetShown(kind("clock"), all, "pc-only")).toEqual({ kind: "pc-only", reason: "Dieser Teil bleibt am PC." });
    setLanguage("en");
    expect(widgetShown(kind("phone"), all)).toEqual({ kind: "pc-only", reason: "This card stays on the PC." });
  });

  it("grants launching with the tier alone (R44) and PC actions only with “Bedienen”", () => {
    expect(launchGranted(state({ tier: "launch", secure: false }))).toBe(true);
    expect(launchGranted(state({ tier: "control", secure: true }))).toBe(false);
    expect(pcActionsGranted(state({ pcActions: true }))).toBe(true);
    expect(pcActionsGranted(state({ pcActions: true, tier: "launch" }))).toBe(true);
    expect(pcActionsGranted(state({ pcActions: true, tier: "view" }))).toBe(false);
    expect(pcActionsGranted(state({ pcActions: null }))).toBe(false);
    expect(pcActionsGranted(null)).toBe(false);
  });
});
