// Ruling R43: every refusal on a phone or tablet names the way to the switch on the PC, worked out from the rights the
// PC said in `ready`; the device centre's labels are the same words. Invented device names.
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("./remoteSupport", async (original) => {
  const real = await original<typeof import("./remoteSupport")>();
  return { ...real, rightFor: vi.fn(real.rightFor) };
});
import { setLanguage } from "../i18n";
import type { Widget } from "../types";
import { commandWay, deviceGrants, deviceLabel, launchGranted, pcActionsGranted, refusedText, rightLabels, rightOrder, rightWay, wayText, widgetShown, widgetWay, type GrantWay } from "./grants";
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
    expect(way("power.action")).toEqual({ section: "rights", items: ["PC-Aktionen"] });
    expect(way("power.action", { tier: "view" })).toEqual({ section: "rights", items: ["Bedienen", "PC-Aktionen"] });
    expect(way("shortcut.start")).toEqual({ section: "rights", items: ["Programme und Shortcuts starten"] });
    expect(way("games.launch", { tier: "view" })).toEqual({ section: "rights", items: ["Programme und Shortcuts starten"] });
    expect(way("media.control", { tier: "view" })).toEqual({ section: "rights", items: ["Bedienen"] });
    expect(way("media.control", { scopes: ["system"] })).toEqual({ section: "scopes", items: ["Medien"] });
    expect(way("ha.toggle", { scopes: ["system"] })).toEqual({ section: "scopes", items: ["Smart Home"] });
    expect(way("ha.toggle", { scopes: ["homeAssistant"] })).toEqual({ section: "rights", items: ["Home-Assistant-Skripte und Szenen"] });
    expect(way("ha.toggle", { scopes: ["homeAssistant"], tier: "view" })).toEqual({ section: "rights", items: ["Bedienen"] });
    // With every right and area given, the host refused for another reason (not on this dashboard): both sections.
    expect(way("ha.toggle", { scopes: ["homeAssistant"], haScripts: true })).toEqual({ section: "both", items: [] });
  });

  it("says it in one sentence, with the device's name, in both languages", () => {
    const pcActions: GrantWay = { section: "rights", items: ["PC-Aktionen"] };
    expect(refusedText(state(), pcActions)).toBe("Für dieses Gerät nicht freigegeben – am PC unter Geräte & Layouts → „Testgerät“ → Rechte → PC-Aktionen freigeben.");
    expect(wayText(state({ name: null }), { section: "scopes", items: ["Discord-Sprachkanal"] }))
      .toBe("Am PC unter Geräte & Layouts → dieses Gerät → Datenbereiche → Discord-Sprachkanal freigeben.");
    expect(wayText(null, { section: "both", items: [] })).toBe("Am PC unter Geräte & Layouts → dieses Gerät → Rechte bzw. Datenbereiche freigeben.");
    // The device named in any sentence (other texts on the phone page use it with useDeviceName).
    expect(deviceLabel("Testgerät")).toBe("„Testgerät“");
    expect(deviceLabel(null)).toBe("dieses Gerät");
    setLanguage("en");
    expect(deviceLabel("Testgerät")).toBe("“Testgerät”");
    expect(deviceLabel(undefined)).toBe("this device");
    expect(refusedText(state(), pcActions)).toBe("Not shared with this device – enable it on the PC under Devices & layouts → “Testgerät” → Rights → PC actions.");
    expect(wayText(state(), { section: "scopes", items: ["Discord-Sprachkanal"] }))
      .toBe("Enable it on the PC under Devices & layouts → “Testgerät” → Data areas → Discord voice channel.");
  });

  it("wayTextNamesNewSwitch: a refused widget or right names the switch of the device centre (rights model)", () => {
    // The switches in the order of the rights model, with the same words as the pairing dialog and the installer.
    expect(rightOrder.map((right) => rightLabels[right])).toEqual(["Bedienen", "Home-Assistant-Skripte und Szenen", "Programme und Shortcuts starten",
      "PC-Aktionen", "PC-Steuerung", "Discord bedienen", "KI-Freigaben"]);
    // Each new right of its own, with "Bedienen" in front while the device only views.
    expect(wayText(state({ tier: "view" }), rightWay(state({ tier: "view" }), "pcControl")))
      .toBe("Am PC unter Geräte & Layouts → „Testgerät“ → Rechte → Bedienen, PC-Steuerung freigeben.");
    expect(rightWay(state(), "discordControl")).toEqual({ section: "rights", items: ["Discord bedienen"] });
    expect(rightWay(state(), "agentApprovals")).toEqual({ section: "rights", items: ["KI-Freigaben"] });
    expect(rightWay(state({ tier: "view" }), "launch")).toEqual({ section: "rights", items: ["Programme und Shortcuts starten"] });
    // A widget that a new right makes live (lanes L8a–c) shows the way to that switch.
    const timer: Widget = { id: "w-timer", kind: "timer", x: 0, y: 0, w: 3, h: 2, config: {} };
    vi.mocked(rightFor).mockReturnValueOnce("pcControl");
    expect(widgetWay(timer, state())).toEqual({ section: "rights", items: ["PC-Steuerung"] });
    setLanguage("en");
    expect(wayText(state(), rightWay(state(), "agentApprovals"))).toBe("Enable it on the PC under Devices & layouts → “Testgerät” → Rights → AI approvals.");
    expect(wayText(state(), rightWay(state(), "launch"))).toBe("Enable it on the PC under Devices & layouts → “Testgerät” → Rights → Start programs and shortcuts.");
  });

  it("names both switches when a widget lacks its data area and its right (review M-5)", () => {
    const windows = kind("windows");
    const lacks = state({ tier: "control", scopes: ["system"], pcControl: false });
    const way = widgetWay(windows, lacks);
    expect(way).toEqual({ section: "scopes", items: ["Fenster"], then: { section: "rights", items: ["PC-Steuerung"] } });
    expect(wayText(lacks, way)).toBe("Am PC unter Geräte & Layouts → „Testgerät“ → Datenbereiche → Fenster und Rechte → PC-Steuerung freigeben.");
    // "Nur ansehen": the right step names "Bedienen" as well.
    expect(widgetWay(windows, state({ tier: "view", scopes: ["system"] })).then).toEqual({ section: "rights", items: ["Bedienen", "PC-Steuerung"] });
    // Only one of them missing: only that one.
    expect(widgetWay(windows, state({ scopes: ["system"], pcControl: true }))).toEqual({ section: "scopes", items: ["Fenster"] });
    expect(widgetWay(windows, state({ scopes: ["windows"], pcControl: false }))).toEqual({ section: "rights", items: ["PC-Steuerung"] });
    setLanguage("en");
    expect(wayText(lacks, way)).toBe("Enable it on the PC under Devices & layouts → “Testgerät” → Data areas → Windows and Rights → PC controls.");
  });

  it("shows a widget of “PC-Steuerung” live with the right, and the way to it without (lanes L8a, R15)", () => {
    finished(remotePcControl.timer, ["timer.start"], () => {
      const timer = kind("timer");
      expect(widgetShown(timer, state({ tier: "control", pcControl: true }))).toEqual({ kind: "live" });
      expect(widgetShown(timer, state({ tier: "control", pcControl: false }))).toEqual({ kind: "not-shared", way: { section: "rights", items: ["PC-Steuerung"] } });
      // "Nur ansehen" never uses a right it kept: the way names "Bedienen" as well.
      expect(widgetShown(timer, state({ tier: "view", pcControl: true }))).toEqual({ kind: "not-shared", way: { section: "rights", items: ["Bedienen", "PC-Steuerung"] } });
      expect(commandWay("timer.start", state({ pcControl: false }))).toEqual({ section: "rights", items: ["PC-Steuerung"] });
      expect(commandWay("timer.start", state({ pcControl: true }))).not.toEqual({ section: "rights", items: ["PC-Steuerung"] });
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
        expect(commandWay(`${right}.test`, lacks)).toEqual({ section: "rights", items: [label] });
        expect(commandWay(`${right}.test`, state({ tier: "view", scopes: [scope], [right]: true }))).toEqual({ section: "rights", items: ["Bedienen", label] });
      });
    }
  });

  it("counts every right of the device only from “Bedienen” on, and a calm widget says why", () => {
    const all = state({ tier: "launch", pcActions: true, pcControl: true, discordControl: true, agentApprovals: true });
    expect(deviceGrants(all)).toEqual({ launch: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true });
    expect(deviceGrants(state({ tier: "view", pcControl: true, agentApprovals: true }))).toEqual({ launch: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false });
    expect(deviceGrants(null)).toEqual({ launch: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false });
    // A part that stays on the PC says so briefly (no long list of reasons any more).
    const unknown = { id: "w-x", kind: "nonsense", x: 0, y: 0, w: 1, h: 1, config: {} } as unknown as Widget;
    expect(widgetShown(unknown, all)).toEqual({ kind: "pc-only", reason: "Dieser Teil bleibt am PC." });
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
