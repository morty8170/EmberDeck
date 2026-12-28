// The setup's step "Was darf das Gerät?" (happy-dom, no host): the rights a newly paired device gets, as one simple choice
// ("Alles erlauben", "Nur ansehen", "Selbst wählen": devices/RightsPart.tsx). Prefilled from the PC's device defaults
// ("remote.defaults"; on a new installation these are the installer's choice), saved with "Weiter" (only when something
// changed), every switch and data area under "Selbst wählen", a PC that cannot be read, and the step's place in the phone
// and tablet way. The host's answers are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeviceDefaults, RemoteStatus } from "../commands";
import type { Monitor, Profile, SetupStep } from "../types";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../remote/remoteApi", () => ({ onRemoteStatus: () => () => undefined }));
vi.mock("../preview/PreviewFrame", () => ({ PreviewFrame: () => <div className="preview-stub" /> }));

import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, focus, getByRole, key, queryByRole, render, settle } from "../test/dom";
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
  tier: "control", scopes: [...defaultAreas], haScripts: true, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, files: false, ...over,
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
const question = "Was darf ein neues Gerät?";
const answer = (name: RegExp) => getByRole("radio", name, getByRole("radiogroup", question));
/** The answer that is chosen, by its name. */
const chosen = () => getByRole("radiogroup", question).querySelector('[role="radio"][aria-checked="true"] strong')?.textContent;
const wifi = "Im WLAN ist die Verbindung unverschlüsselt. Nur im eigenen Heimnetz einschalten.";
const text = () => document.body.textContent ?? "";

beforeEach(() => { defaults = stored(); });
afterEach(() => { cleanup(); });

describe("Was darf das Gerät?", () => {
  it("rightsStepPrefilledFromDefaults: asks one question with three answers and shows the PC's defaults as one of them", async () => {
    for (const [now, name] of [
      [stored({ tier: "launch", scopes: [...allAreas], pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true }), "Alles erlauben"],
      [stored({ tier: "view", haScripts: false }), "Nur ansehen"],
      [stored(), "Selbst wählen"],
    ] as const) {
      defaults = now;
      setDeck();
      await render(setup());
      expect(getByRole("heading", "Was darf das Gerät?")).toBe(document.activeElement);
      expect(calls("remote.defaults")[0]).toEqual({});
      const answers = [...getByRole("radiogroup", question).querySelectorAll<HTMLElement>('[role="radio"]')];
      expect(answers.map((a) => a.querySelector("strong")?.textContent)).toEqual(["Alles erlauben", "Nur ansehen", "Selbst wählen"]);
      expect(chosen()).toBe(name);
      // One Tab stop, on the answer that is chosen.
      expect(answers.filter((a) => a.tabIndex === 0).map((a) => a.querySelector("strong")?.textContent)).toEqual([name]);
      // Review RC M-2: the step sets the defaults for new devices, so it names where those are changed later – not the
      // rights of one paired device.
      expect(text()).toContain("Das gilt für jedes Gerät, das du neu koppelst.");
      expect(text()).toContain("Du kannst das später ändern (Einstellungen → Handy & Tablet → „Standardrechte für neue Geräte“). Schon gekoppelte Geräte behalten ihre Rechte.");
      expect(text()).not.toContain("Geräte & Layouts");
      cleanup();
    }
  });

  it("shows every right and every data area under 'Selbst wählen', in the order of the rights model", async () => {
    defaults = stored({ tier: "launch", scopes: [...allAreas].filter((area) => area !== "notes"), pcControl: true, discordControl: true });
    setDeck();
    await render(setup());
    const names = (group: string) => [...getByRole("group", group).querySelectorAll<HTMLInputElement>('input[role="switch"]')];
    expect(names("Das darf es tun").map((r) => r.getAttribute("aria-label"))).toEqual(["Bedienen", "Home-Assistant-Skripte und Szenen", "Programme und Shortcuts starten",
      "PC-Aktionen", "PC-Steuerung", "Discord bedienen", "KI-Freigaben", "Dateien an den PC senden"]);
    expect(names("Das darf es tun").map((r) => r.checked)).toEqual([true, true, true, false, true, true, false, false]);
    // A phone's notifications are no matter of the defaults for new devices.
    expect(text()).not.toContain("Mitteilungen dieses");
    expect(names("Datenbereiche")).toHaveLength(allAreas.length);
    expect(names("Datenbereiche").filter((r) => !r.checked)).toHaveLength(1);
    // Nothing is greyed out.
    expect([...names("Das darf es tun"), ...names("Datenbereiche")].every((r) => !r.disabled)).toBe(true);
  });

  it("says once that the Wi-Fi is unencrypted while a right acts on the PC, and not when the device only looks", async () => {
    // Review RB M4: everything may be preselected here.
    defaults = stored({ tier: "launch", scopes: [...allAreas], pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true });
    setDeck();
    await render(setup());
    expect(text().split(wifi)).toHaveLength(2);
    expect(getByRole("note", wifi)).toBeTruthy();
    await click(answer(/^Nur ansehen/));
    expect(text()).not.toContain(wifi);
  });

  it("rightsStepSavesDefaults: 'Weiter' saves what was changed and goes on to the connection", async () => {
    setDeck();
    await render(setup());
    expect(toggle("Programme und Shortcuts starten").checked).toBe(false);
    await click(toggle("Programme und Shortcuts starten"));
    await click(toggle("PC-Steuerung"));
    await click(toggle("KI-Freigaben"));
    await click(toggle("Kalender"));
    // Nothing is sent before "Weiter".
    expect(saves()).toEqual([]);
    await click(next());
    expect(saves()).toEqual([{ set: { tier: "launch", scopes: [...defaultAreas, "calendar"], haScripts: true, pcActions: false, pcControl: true, discordControl: false, agentApprovals: true, files: false } }]);
    expect(onboarding()?.step).toBe("usb");
  });

  it("'Alles erlauben' is every right and every data area, with the mouse and with the arrow keys", async () => {
    const everything = { tier: "launch", scopes: [...allAreas], haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true };
    setDeck();
    await render(setup());
    await click(answer(/^Alles erlauben/));
    expect(queryByRole("group", "Das darf es tun")).toBeNull();
    await click(next());
    expect(saves()).toEqual([{ set: everything }]);
    cleanup();

    defaults = stored({ tier: "view", haScripts: false });
    setDeck();
    await render(setup());
    await focus(answer(/^Nur ansehen/));
    await key(document.activeElement!, "ArrowUp");
    // The arrows only go to an answer here: what a device may do changes with Enter, Space or a click.
    expect(document.activeElement).toBe(answer(/^Alles erlauben/));
    expect(chosen()).toBe("Nur ansehen");
    await click(answer(/^Alles erlauben/));
    expect(chosen()).toBe("Alles erlauben");
    await click(next());
    expect(saves()).toEqual([{ set: everything }]);
  });

  it("sends nothing when nothing changed", async () => {
    setDeck({ remoteDevice: "iphone" });
    await render(setup());
    // A look at the single switches is no change either.
    await click(answer(/^Selbst wählen/));
    await click(next());
    expect(saves()).toEqual([]);
    expect(onboarding()?.step).toBe("network");
  });

  it("'Nur ansehen' takes every right that acts on the PC; what the device may show stays a choice of its own", async () => {
    defaults = stored({ tier: "launch", scopes: [...allAreas], pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true });
    setDeck();
    await render(setup());
    await click(answer(/^Nur ansehen/));
    expect(chosen()).toBe("Nur ansehen");
    expect(queryByRole("group", "Das darf es tun")).toBeNull();
    // The data areas stay one tap away and are as they were.
    const areas = [...getByRole("group", "Datenbereiche").querySelectorAll<HTMLInputElement>('input[role="switch"]')];
    expect(areas).toHaveLength(allAreas.length);
    expect(areas.every((a) => a.checked && !a.disabled)).toBe(true);
    await click(next());
    expect(saves()).toEqual([{ set: { tier: "view", scopes: [...allAreas], haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, files: false } }]);
  });

  it("switching 'Bedienen' off is 'Nur ansehen', a right of its own brings it back, 'Programme und Shortcuts starten' off goes back to 'Bedienen'", async () => {
    defaults = stored({ tier: "launch", scopes: [...allAreas] });
    setDeck();
    await render(setup());
    await click(toggle("Programme und Shortcuts starten"));
    expect(toggle("Bedienen").checked).toBe(true);
    await click(toggle("Bedienen"));
    for (const name of ["Programme und Shortcuts starten", "Home-Assistant-Skripte und Szenen", "PC-Aktionen", "PC-Steuerung", "Discord bedienen", "KI-Freigaben", "Dateien an den PC senden"]) {
      expect(toggle(name).checked, name).toBe(false);
    }
    await click(toggle("PC-Aktionen"));
    expect(toggle("Bedienen").checked).toBe(true);
    await click(next());
    expect(saves().map((save) => save.set)).toEqual([{ tier: "control", scopes: [...allAreas], haScripts: false, pcActions: true, pcControl: false, discordControl: false, agentApprovals: false, files: false }]);
  });

  it("a data area off and on again leaves exactly the areas the PC had, also those it added", async () => {
    // Review RC M-2: the PC's defaults hold an area beyond the usual ones (Kalender); trying the switches must not drop it.
    defaults = stored({ scopes: [...defaultAreas, "calendar"] });
    setDeck();
    await render(setup());
    expect(toggle("Kalender").checked).toBe(true);
    await click(toggle("Kalender"));
    expect(toggle("Kalender").checked).toBe(false);
    await click(toggle("Kalender"));
    expect(toggle("Kalender").checked).toBe(true);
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
    // Nothing to choose from: no answer and no switch that would be saved.
    expect(document.querySelectorAll('.rights-step [role="radio"], .rights-step input')).toHaveLength(0);
    await click(next());
    expect(saves()).toEqual([]);
    expect(onboarding()?.step).toBe("usb");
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
