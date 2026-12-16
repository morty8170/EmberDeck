// The setup's step "Was darf das Gerät?" (happy-dom, no host): the rights a newly paired device gets. Prefilled from the PC's
// device defaults ("remote.defaults"; on a new installation these are the installer's choice), saved with "Weiter" (only
// when something changed), the rights that need "Bedienen" locked without it, the all-areas switch, a PC that cannot be
// read, and the step's place in the phone and tablet way. The host's answers are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeviceDefaults, RemoteStatus } from "../commands";
import type { Monitor, Profile, SetupStep } from "../types";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../remote/remoteApi", () => ({ onRemoteStatus: () => () => undefined }));
vi.mock("../preview/PreviewFrame", () => ({ PreviewFrame: () => <div className="preview-stub" /> }));

import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, render, settle } from "../test/dom";
import { Setup } from "./Setup";
import { firstRunProfile, stepsFor } from "./state";

const primary = { id: "D1", deviceName: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 2560, height: 1440, scale: 1 } as Monitor;
const status = (): RemoteStatus => ({ appAutoUpdate: true,
  usage: "devices", enabled: true, listening: true, address: "192.0.2.5", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: true, startHidden: true, pairing: null, devices: [], interfaces: [{ id: "eth0", name: "Ethernet", address: "192.0.2.5" }],
  interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false },
});
const allAreas = ["system", "media", "weather", "games", "homeAssistant", "agents", "calendar", "notes", "photos", "notifications", "discordVoice", "friends", "windows"] as const;
const defaultAreas = ["system", "media", "weather", "games", "homeAssistant", "agents"] as const;
const stored = (over: Partial<DeviceDefaults> = {}): DeviceDefaults => ({
  tier: "control", scopes: [...defaultAreas], haScripts: true, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, ...over,
});

let defaults: DeviceDefaults | Error;
function setDeck(onboarding: Partial<NonNullable<Profile["settings"]["onboarding"]>> = {}) {
  const profile = firstRunProfile("de", {});
  profile.settings.onboarding = { step: "rights" as SetupStep, path: "quick", usage: "devices", remoteDevice: "android", ...onboarding };
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, monitors: [primary] } });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    if (method === "remote.defaults") {
      if (defaults instanceof Error) return undefined;
      const set = (args as { set?: DeviceDefaults } | undefined)?.set;
      if (set) { defaults = set; return set; }
      return defaults;
    }
    if (method === "remote.status") return status();
    return undefined;
  });
}
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args as { set?: DeviceDefaults });
const saves = () => calls("remote.defaults").filter((args) => args?.set);
const onboarding = () => fakeDeck.profile.settings.onboarding;
const setup = () => <Setup onFinish={() => undefined} onCancelRerun={() => undefined} />;
const next = () => document.querySelector<HTMLButtonElement>(".setup-next")!;
const toggle = (name: string | RegExp) => getByRole("switch", name) as HTMLInputElement;
const text = () => document.body.textContent ?? "";

beforeEach(() => { defaults = stored(); });
afterEach(() => { cleanup(); });

describe("Was darf das Gerät?", () => {
  it("rightsStepPrefilledFromDefaults: shows the PC's defaults, in the order of the rights model", async () => {
    defaults = stored({ tier: "launch", scopes: [...allAreas], pcControl: true, discordControl: true });
    setDeck();
    await render(setup());
    expect(getByRole("heading", "Was darf das Gerät?")).toBe(document.activeElement);
    expect(calls("remote.defaults")[0]).toEqual({});
    const rows = [...document.querySelectorAll<HTMLInputElement>('.rights-step input[role="switch"]')];
    expect(rows.map((r) => r.getAttribute("aria-label"))).toEqual(["Bedienen", "Home-Assistant-Skripte und Szenen", "Programme und Shortcuts starten",
      "PC-Aktionen", "PC-Steuerung", "Discord bedienen", "KI-Freigaben", "Alle Datenbereiche"]);
    expect(rows.map((r) => r.checked)).toEqual([true, true, true, false, true, true, false, true]);
    expect(rows.every((r) => !r.disabled)).toBe(true);
    // Review RC M-2: the step sets the defaults for new devices, so it names where those are changed later – not the
    // rights of one paired device.
    expect(text()).toContain("Du kannst das später ändern (Einstellungen → Handy & Tablet → „Standardrechte für neue Geräte“). Schon gekoppelte Geräte behalten ihre Rechte.");
    expect(text()).not.toContain("Geräte & Layouts");
    // Review RB M4: the pairing dialog's Wi-Fi sentence, since everything may be preselected here.
    expect(text()).toContain("Im WLAN unverschlüsselt – nur im eigenen Heimnetz. Am sichersten per USB-Kabel mit der EmberDeck-App.");
  });

  it("rightsStepSavesDefaults: 'Weiter' saves what was changed and goes on to the connection", async () => {
    setDeck();
    await render(setup());
    expect(toggle("Programme und Shortcuts starten").checked).toBe(false);
    await click(toggle("Programme und Shortcuts starten"));
    await click(toggle("PC-Steuerung"));
    await click(toggle("KI-Freigaben"));
    await click(toggle("Alle Datenbereiche"));
    // Nothing is sent before "Weiter".
    expect(saves()).toEqual([]);
    await click(next());
    expect(saves()).toEqual([{ set: { tier: "launch", scopes: [...allAreas], haScripts: true, pcActions: false, pcControl: true, discordControl: false, agentApprovals: true } }]);
    expect(onboarding()?.step).toBe("connect");
  });

  it("sends nothing when nothing changed", async () => {
    setDeck({ remoteDevice: "iphone" });
    await render(setup());
    await click(next());
    expect(saves()).toEqual([]);
    expect(onboarding()?.step).toBe("network");
  });

  it("without 'Bedienen' the rights that need it are off and locked; 'Alle Datenbereiche' stays a choice of its own", async () => {
    defaults = stored({ tier: "launch", scopes: [...allAreas], pcActions: true, pcControl: true, discordControl: true, agentApprovals: true });
    setDeck();
    await render(setup());
    await click(toggle("Bedienen"));
    for (const name of ["Programme und Shortcuts starten", "Home-Assistant-Skripte und Szenen", "PC-Aktionen", "PC-Steuerung", "Discord bedienen", "KI-Freigaben"]) {
      expect(toggle(name).checked).toBe(false);
      expect(toggle(name).disabled).toBe(true);
    }
    expect(toggle("Alle Datenbereiche").disabled).toBe(false);
    expect(toggle("Alle Datenbereiche").checked).toBe(true);
    await click(next());
    expect(saves()).toEqual([{ set: { tier: "view", scopes: [...allAreas], haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false } }]);
  });

  it("switching 'Alle Datenbereiche' off goes back to the usual areas, 'Programme und Shortcuts starten' off to 'Bedienen'", async () => {
    defaults = stored({ tier: "launch", scopes: [...allAreas] });
    setDeck();
    await render(setup());
    await click(toggle("Alle Datenbereiche"));
    await click(toggle("Programme und Shortcuts starten"));
    await click(next());
    expect(saves().map((s) => [s.set!.tier, s.set!.scopes])).toEqual([["control", [...defaultAreas]]]);
  });

  it("'Alle Datenbereiche' on and off again brings back exactly the areas the PC had, also those it added", async () => {
    // Review RC M-2: the PC's defaults hold an area beyond the usual ones (Kalender); switching all areas on and off
    // again must not drop it.
    defaults = stored({ scopes: [...defaultAreas, "calendar"] });
    setDeck();
    await render(setup());
    expect(toggle("Alle Datenbereiche").checked).toBe(false);
    await click(toggle("Alle Datenbereiche"));
    expect(toggle("Alle Datenbereiche").checked).toBe(true);
    await click(toggle("Alle Datenbereiche"));
    expect(toggle("Alle Datenbereiche").checked).toBe(false);
    await click(toggle("PC-Aktionen"));
    await click(next());
    expect(saves()).toEqual([{ set: stored({ scopes: [...defaultAreas, "calendar"], pcActions: true }) }]);
  });

  it("a refused save keeps the setup on the step", async () => {
    setDeck();
    await render(setup());
    await click(toggle("PC-Aktionen"));
    fakeDeck.actions.run.mockImplementation(async () => undefined);
    await click(next());
    expect(onboarding()?.step).toBe("rights");
  });

  it("a PC that cannot be read says so and still lets the setup go on", async () => {
    defaults = new Error("offline");
    setDeck();
    await render(setup());
    await settle();
    expect(text()).toContain("Die Rechte konnten nicht gelesen werden. Das Setup geht ohne Änderung weiter; später stellst du sie unter Einstellungen → Handy & Tablet → „Standardrechte für neue Geräte“ ein.");
    expect([...document.querySelectorAll<HTMLInputElement>('.rights-step input[role="switch"]')].every((r) => r.disabled)).toBe(true);
    await click(next());
    expect(saves()).toEqual([]);
    expect(onboarding()?.step).toBe("connect");
  });

  it("sits right after the kind of device on every phone and tablet way, and nowhere else", () => {
    for (const usage of ["devices", "both"] as const) {
      for (const path of ["quick", "custom", "remote"] as const) {
        const steps = stepsFor(path, 1, usage, { remoteDevice: "android" });
        expect(steps[steps.indexOf("device") + 1]).toBe("rights");
      }
      const wlan = stepsFor("custom", 1, usage, { remoteDevice: "iphone" });
      expect(wlan.slice(wlan.indexOf("device"), wlan.indexOf("device") + 3)).toEqual(["device", "rights", "network"]);
    }
    expect(stepsFor("custom", 2, "panel")).not.toContain("rights");
  });
});
