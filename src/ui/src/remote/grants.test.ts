// Ruling R43: every refusal on a phone or tablet names the way to the switch on the PC, worked out from the rights the
// PC said in `ready`; the device centre's labels are the same words. Invented device names.
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { commandWay, deviceLabel, launchGranted, pcActionsGranted, refusedText, wayText, type GrantWay } from "./grants";
import type { LinkState } from "./remoteLink";

const state = (rights: Partial<LinkState> = {}): LinkState => ({ role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null,
  scopes: ["system", "media"], secure: false, tier: "control", name: "Testgerät", haScripts: false, pcActions: false,
  lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null, ...rights });

afterEach(() => setLanguage("de"));

describe("the way to a refused command", () => {
  it("names the right or the data area the command needs", () => {
    const way = (method: string, rights: Partial<LinkState> = {}): GrantWay => commandWay(method, state(rights));
    expect(way("power.action")).toEqual({ section: "rights", items: ["PC-Aktionen"] });
    expect(way("power.action", { tier: "view" })).toEqual({ section: "rights", items: ["Bedienen", "PC-Aktionen"] });
    expect(way("shortcut.start")).toEqual({ section: "rights", items: ["Programme starten"] });
    expect(way("games.launch", { tier: "view" })).toEqual({ section: "rights", items: ["Programme starten"] });
    expect(way("media.control", { tier: "view" })).toEqual({ section: "rights", items: ["Bedienen"] });
    expect(way("media.control", { scopes: ["system"] })).toEqual({ section: "scopes", items: ["Medien"] });
    expect(way("ha.toggle", { scopes: ["system"] })).toEqual({ section: "scopes", items: ["Smart Home"] });
    expect(way("ha.toggle", { scopes: ["homeAssistant"] })).toEqual({ section: "rights", items: ["Home-Assistant-Skripte"] });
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
