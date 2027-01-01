// Component tests (happy-dom, no host) of a device's settings: five groups that say what they are set to, one open at a
// time; what each of them writes (the layout into the profile, the device's own values with remote.device.set) and how it
// is undone; the words while the PC shows no dashboard of its own; and the steps and lines of their surfaces in every
// theme. The host is the fake deck's `run`; devices, layouts and pages are invented.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../../../commands";

vi.mock("../../../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../../../test/fakeDeck")).fakeDeckHooks }));

import { contrastRatio, parseHex } from "../../../color";
import { setLanguage } from "../../../i18n";
import { defaultProfile, newWidget } from "../../../profile";
import { allByRole, blur, cleanup, click, focus, getByRole, nameOf, queryByRole, render, settle, type } from "../../../test/dom";
import { fakeDeck } from "../../../test/fakeDeck";
import { labelsMissingInName } from "../../../test/labelInName";
import { looks, mix, share } from "../../../test/surfaces";
import type { DeviceLayout, Page, Profile, Widget } from "../../../types";
import { useDeviceEdit } from "../../deviceLayoutEdit";
import { DeviceSettings, type SettingsGroup, type SettingsStage } from "./DeviceSettings";

const scopes: RemoteDeviceInfo["scopes"] = ["system", "media", "weather", "games", "homeAssistant", "agents", "calendar", "notes", "photos", "notifications", "discordVoice", "friends", "windows"];
const everything = { tier: "launch", scopes, haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true } as const;
const phone = (over: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id: "dev-phone-0001", name: "Handy", form: "phone", ...everything, layoutId: null, viewport: { w: 393, h: 852, dpr: 3 },
  connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z", ...over,
});
const tablet = (over: Partial<RemoteDeviceInfo> = {}) => phone({ id: "dev-tablet-0001", name: "Küchentablet", form: "tablet", viewport: { w: 820, h: 1180, dpr: 2 }, ...over });
const second = (over: Partial<RemoteDeviceInfo> = {}) => phone({ id: "dev-phone-0002", name: "Flur", ...over });
const statusOf = (devices: RemoteDeviceInfo[], over: Partial<RemoteStatus> = {}): RemoteStatus => ({ appAutoUpdate: true,
  usage: "both", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: false, startHidden: false, pairing: null, devices, interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: true, listening: true, reason: null, adb: "ok", source: "path", devices: [], reverse: true }, ...over,
});
const widget = (id: string, kind: Widget["kind"], x: number, y: number, w = 6, h = 3): Widget => ({ ...newWidget(kind, x, y), id, w, h });
const pagesOf = (id: string): Page[] => [{ id: `${id}-1`, name: "Eigene", widgets: [widget(`${id}-clock`, "clock", 0, 0), widget(`${id}-media`, "media", 0, 3, 12, 3)] }];
const auto = (over: Partial<DeviceLayout> = {}): DeviceLayout => ({ id: "dl-phone", name: "Handy", form: "phone", mode: "auto", hidden: [], ...over });
const own = (over: Partial<DeviceLayout> = {}): DeviceLayout => ({ id: "dl-own", name: "Handy", form: "phone", mode: "custom", hidden: [], pages: pagesOf(over.id ?? "own"), seenPanelWidgets: ["w-clock", "w-weather"], ...over });
function profileWith(layouts: DeviceLayout[] = []): Profile {
  const profile = defaultProfile();
  profile.layouts.standard = [{ id: "page-start", name: "Start", widgets: [widget("w-clock", "clock", 0, 0), widget("w-weather", "weather", 6, 0)] }];
  profile.deviceLayouts = layouts;
  return profile;
}

let status: RemoteStatus;
let saved: unknown[] = [];
const layouts = () => fakeDeck.profile.deviceLayouts ?? [];
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const sets = () => calls("remote.device.set");
const toasts = () => fakeDeck.actions.toast.mock.calls;
const lastToast = () => toasts()[toasts().length - 1];
const undoLast = async () => { lastToast()[1]!.run(); await settle(); };

function Harness({ id, open, stage }: { id: string; open: SettingsGroup | null; stage?: SettingsStage }) {
  const [now, setNow] = useState(status);
  const [group, setGroup] = useState(open);
  const device = now.devices.find((d) => d.id === id);
  const take = (next: RemoteStatus | undefined) => { if (next) setNow(next); };
  const edit = useDeviceEdit(device ?? null, now.devices, take);
  return device ? <DeviceSettings key={device.id} device={device} status={now} take={take} edit={edit} stage={stage} group={group} onGroup={setGroup} /> : <p>entfernt</p>;
}
async function show(devices: RemoteDeviceInfo[], { layouts: given = [], open = null, over = {}, stage }: { layouts?: DeviceLayout[]; open?: SettingsGroup | null; over?: Partial<RemoteStatus>; stage?: SettingsStage } = {}) {
  fakeDeck.reset({ profile: profileWith(given) });
  status = statusOf(devices, over);
  saved = [];
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    const a = (args ?? {}) as Record<string, unknown>;
    if (method === "remote.device.set") { status = { ...status, devices: status.devices.map((d) => (d.id === a.id ? { ...d, ...a } as RemoteDeviceInfo : d)) }; return status; }
    if (method === "remote.device.remove") { status = { ...status, devices: status.devices.filter((d) => d.id !== a.id) }; return status; }
    if (method === "remote.device.identify") return true;
    if (method === "profiles.create") { saved.push(structuredClone(a)); return { active: "main", items: [] }; }
    return undefined;
  });
  return render(<Harness id={devices[0].id} open={open} stage={stage} />);
}
const groupNames = ["Aussehen", "Standby", "Rechte", "Layout", "Gerät"];
/** The heading of a group, by its title (its name also says what the group is set to). */
const head = (name: string) => {
  const found = allByRole("button").find((button) => button.closest("h3") && button.querySelector("strong")?.textContent === name);
  if (!found) throw new Error(`No group ${name}`);
  return found;
};
const valueOf = (name: string) => nameOf(head(name)).slice(name.length + 1);
const checked = (group: string) => allByRole("radio", getByRole("radiogroup", group)).filter((r) => r.getAttribute("aria-checked") === "true").map((r) => r.querySelector("strong")?.textContent ?? nameOf(r));
const pick = (group: string, option: string | RegExp) => click(getByRole("radio", option, getByRole("radiogroup", group)));
const isOn = (name: string) => (getByRole("switch", name) as HTMLInputElement).checked;

beforeEach(() => setLanguage("de"));
afterEach(() => { cleanup(); setLanguage("de"); vi.useRealTimers(); });

describe("the settings of a device", () => {
  it("has five groups that say what they are set to; one is open at a time", async () => {
    await show([phone()]);
    expect(groupNames.map((name) => head(name).getAttribute("aria-expanded"))).toEqual(Array(5).fill("false"));
    expect(groupNames.map(valueOf)).toEqual(["Wie am PC · Text normal", "Dashboard bleibt an", "Alles erlaubt", "Wie am PC", "Name, Verbindung, entfernen"]);
    await click(head("Aussehen"));
    await click(head("Standby"));
    expect(groupNames.map((name) => head(name).getAttribute("aria-expanded"))).toEqual(["false", "true", "false", "false", "false"]);
    expect(queryByRole("group", "Standby")).not.toBeNull();
    expect(queryByRole("group", "Aussehen")).toBeNull();
    await click(head("Standby"));
    expect(head("Standby").getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps the places the tours point at, whichever group is open", async () => {
    await show([phone()]);
    const there = () => ["device-settings", "device-controls", "device-standby", "device-rights", "device-layout", "device-manage"].map((name) => document.querySelectorAll(`[data-tour="${name}"]`).length);
    expect(there()).toEqual(Array(6).fill(1));
    for (const name of groupNames) { await click(head(name)); expect(there()).toEqual(Array(6).fill(1)); }
    expect(head("Aussehen").closest("section")!.dataset.tour).toBe("device-controls");
  });

  it("says how the device is connected", async () => {
    const line = async (over: Partial<RemoteDeviceInfo>, state: Partial<RemoteStatus> = {}) => {
      const shown = await show([phone(over)], { over: state });
      const text = shown.querySelector("header p")!.textContent;
      cleanup();
      return text;
    };
    expect(await line({})).toBe("Verbunden im WLAN");
    expect(await line({ lastClient: "app 1.0.0 · WebView 124" })).toBe("Verbunden im WLAN, mit der EmberDeck-App");
    expect(await line({ secure: true })).toBe("Verbunden per USB-Kabel");
    expect(await line({ connected: false })).toBe("Gerade nicht verbunden. Änderungen kommen beim nächsten Verbinden an.");
    expect(await line({}, { enabled: false })).toBe("Pausiert, solange Handy & Tablet aus ist.");
  });

  it("never speaks of the PC's pages while the PC shows none", async () => {
    await show([phone({ layoutId: "dl-own" }), second({ layoutId: "dl-second" })], { layouts: [own({ seenPanelWidgets: [] }), own({ id: "dl-second", name: "Flur" })], over: { usage: "devices" } });
    let text = document.body.textContent!;
    for (const name of groupNames) {
      await click(head(name));
      for (const more of allByRole("button").filter((b) => nameOf(b) === "Mehr anzeigen")) await click(more);
      text += document.body.textContent;
    }
    expect(text).not.toMatch(/Wie am PC|wie am PC|Seiten deines PCs|Neu vom PC|Dein PC bleibt/);
    expect(valueOf("Aussehen")).toBe("Standard · Text normal");
    await click(head("Layout"));
    expect(getByRole("radiogroup", "Welche Seiten zeigt dieses Gerät?").textContent).toContain("Standardseiten");
  });

  it("speaks English, and every control's name holds what it shows", async () => {
    setLanguage("en");
    await show([phone({ layoutId: "dl-own" }), second({ layoutId: "dl-second" })], { layouts: [own(), own({ id: "dl-second", name: "Flur" }), auto({ id: "dl-old", name: "Alt" })] });
    for (const name of ["Look", "Standby", "Rights", "Layout", "Device"]) {
      await click(head(name));
      for (const more of allByRole("button").filter((b) => nameOf(b) === "Show more")) await click(more);
      expect(document.body.textContent).not.toMatch(/[äöüß]|Gerät|Seiten /);
      expect(labelsMissingInName()).toEqual([]);
    }
  });
});

describe("Aussehen", () => {
  it("offers the strength of the glass only where the device shows Glass, and saves it for all of them", async () => {
    const offered = () => !!queryByRole("radiogroup", "Glasstärke");
    await show([phone()], { open: "look" });
    expect(offered()).toBe(false);
    cleanup();
    await show([phone({ interfaceDesign: "glass" })], { open: "look" });
    await pick("Glasstärke", "Milchig");
    expect(fakeDeck.profile.settings.glassStrength).toBe("frosted");
    expect([sets(), layouts()]).toEqual([[], []]);
  });

  it("keeps the design on the device and everything else in its layout", async () => {
    await show([phone()], { open: "look" });
    await pick("Design", "Glass");
    expect(sets()).toEqual([{ id: "dev-phone-0001", interfaceDesign: "glass" }]);
    await pick("Design", "Wie am PC");
    expect(sets()[1]).toEqual({ id: "dev-phone-0001", interfaceDesign: null });
    await click(getByRole("button", "Textgröße erhöhen"));
    await pick("Beim Drehen", "Querformat");
    expect(layouts()).toHaveLength(1);
    expect(layouts()[0]).toMatchObject({ name: "Handy", form: "phone", mode: "auto", fontScale: 1, orientation: "landscape" });
    expect(status.devices[0].layoutId).toBe(layouts()[0].id);
    expect(getByRole("group", "Textgröße").textContent).toContain("10\u202f% größer");
    expect(valueOf("Aussehen")).toBe("Wie am PC · Text 10 % größer");
  });

  it("has the rarer choices behind one button; the side shown first only while the device turns", async () => {
    await show([phone()], { open: "look" });
    expect(queryByRole("radiogroup", "Bedienung")).toBeNull();
    await click(getByRole("button", "Mehr anzeigen"));
    expect(getByRole("button", "Weniger anzeigen").getAttribute("aria-expanded")).toBe("true");
    await pick("Hier am PC zuerst zeigen", "Querformat");
    expect(sets()).toEqual([{ id: "dev-phone-0001", preferredOrientation: "landscape" }]);
    await pick("Bedienung", "Knöpfe");
    await click(getByRole("switch", "Automatische Ansichten"));
    expect(layouts()[0]).toMatchObject({ controlMode: "buttons", autoViews: false });
    expect(queryByRole("radiogroup", "Hardware in der Gaming-Ansicht")).toBeNull();
    // The island is the tablet's, a start page needs a second page.
    expect(queryByRole("radiogroup", "Audio-Insel")).toBeNull();
    expect(queryByRole("radiogroup", "Startseite")).toBeNull();
    await pick("Beim Drehen", "Hochformat");
    expect(queryByRole("radiogroup", "Hier am PC zuerst zeigen")).toBeNull();
  });

  // The rows are laid out by these numbers (deviceSettings.css): what fits in German must not be guessed for English.
  it.each([
    ["de", { rows: ["Design", "Beim Drehen"], more: "Mehr anzeigen", control: "Bedienung" }, { name: "Beim Drehen", answer: "Automatisch", controls: "Automatisch" }],
    ["en", { rows: ["Style", "Rotation"], more: "Show more", control: "Controls" }, { name: "Text size", answer: "Landscape", controls: "Automatic" }],
  ] as const)("measures the words of its rows in the font the person chose (%s)", async (language, shown, longest) => {
    const app = document.body.appendChild(Object.assign(document.createElement("div"), { className: "app" })), fonts = new Set<string>();
    app.style.fontFamily = "Demoschrift";
    // Every letter is half an em wide.
    const canvas = { font: "", measureText(text: string) { fonts.add(this.font); return { width: text.length * 7 }; } };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(canvas as unknown as CanvasRenderingContext2D);
    try {
      setLanguage(language);
      await show([phone()], { open: "look" });
      const em = (text: string) => (1.02 * text.length / 2).toFixed(2), choice = (name: string) => getByRole("radiogroup", name).closest(".field")!.parentElement!;
      // One pair of numbers for all three rows, so they stand exactly below each other.
      const first = choice(shown.rows[0]);
      expect([choice(shown.rows[1]), getByRole("group", language === "de" ? "Textgröße" : "Text size").closest(".field")!.parentElement]).toEqual([first, first]);
      expect([first.style.getPropertyValue("--row-name"), first.style.getPropertyValue("--row-answer")]).toEqual([em(longest.name), em(longest.answer)]);
      await click(getByRole("button", shown.more));
      expect(choice(shown.control).style.getPropertyValue("--row-answer")).toBe(em(longest.controls));
      expect([...fonts]).toEqual(["600 14px Demoschrift"]);
    } finally { app.remove(); vi.restoreAllMocks(); }
  });

  it("offers a tablet the audio island and pages to start with", async () => {
    const pages = [...pagesOf("t"), { id: "t-2", name: "", widgets: [] }];
    await show([tablet({ layoutId: "dl-tablet" })], { open: "look", layouts: [own({ id: "dl-tablet", form: "tablet", pages })] });
    await click(getByRole("button", "Mehr anzeigen"));
    await pick("Audio-Insel", "Aus");
    expect(getByRole("group", "Aussehen").textContent).toContain("Keine Insel: Die Karten beginnen weiter oben.");
    await pick("Startseite", "Seite 2");
    await pick("Hardware in der Gaming-Ansicht", "Zahlenwerte");
    expect(layouts()[0]).toMatchObject({ island: "off", startPage: 1, gamingHardware: "numbers" });
  });

  it("says what several devices share before it is changed, and separates this one", async () => {
    await show([phone({ layoutId: "dl-phone" }), second({ layoutId: "dl-phone" })], { open: "look", layouts: [auto({ fontScale: 1.1 })] });
    const note = getByRole("note");
    expect(note.textContent).toContain("Gilt für 2 Geräte");
    expect(note.textContent).toContain("„Flur“");
    expect(getByRole("group", "Aussehen").textContent).toContain("Gilt nur für dieses Gerät.");
    await click(getByRole("button", "Nur für dieses Gerät"));
    expect(lastToast()[0]).toBe("„Handy“ hat jetzt eine eigene Kopie. Änderungen gelten nur noch für dieses Gerät.");
    expect(layouts()).toHaveLength(2);
    expect(status.devices.map((d) => d.layoutId)).toEqual([layouts()[1].id, "dl-phone"]);
    expect(layouts()[1].fontScale).toBe(1.1);
    expect(queryByRole("note")).toBeNull();
    await undoLast();
    expect(status.devices[0].layoutId).toBe("dl-phone");
    expect(layouts().map((l) => l.id)).toEqual(["dl-phone"]);
  });

  // The note at the top says that a change reaches the other device too: for these two that is not so.
  it.each([
    ["de", "Mehr anzeigen", "Gilt nur für dieses Gerät.", ["Design", "Hier am PC zuerst zeigen"]],
    ["en", "Show more", "Applies only to this device.", ["Style", "Show first on this PC"]],
  ] as const)("says at each setting that stays this device's own while others share the rest (%s)", async (language, more, note, own) => {
    setLanguage(language);
    const alone = () => allByRole("radiogroup").filter((row) => row.closest(".device-settings-noted")?.textContent?.includes(note)).map(nameOf);
    await show([phone({ layoutId: "dl-phone" }), second({ layoutId: "dl-phone" })], { open: "look", layouts: [auto()] });
    await click(getByRole("button", more));
    expect(alone()).toEqual(own);
    cleanup();
    await show([phone({ layoutId: "dl-phone" }), second()], { open: "look", layouts: [auto()] });
    await click(getByRole("button", more));
    expect(document.body.textContent).not.toContain(note);
  });

  it("keeps a separate layout that was changed when the separation is undone", async () => {
    await show([phone({ layoutId: "dl-phone" }), second({ layoutId: "dl-phone" })], { open: "look", layouts: [auto()] });
    await click(getByRole("button", "Nur für dieses Gerät"));
    const back = lastToast()[1]!.run;
    await click(getByRole("button", "Textgröße erhöhen"));
    back(); await settle();
    expect(status.devices[0].layoutId).toBe("dl-phone");
    expect(layouts()).toHaveLength(2);
    expect(layouts()[0].fontScale).toBeUndefined();
    expect(layouts()[1].fontScale).toBe(1);
  });
});

describe("Standby", () => {
  it("asks what is shown, after how long and with which clock; the plain clock leaves no field", async () => {
    await show([phone()], { open: "standby" });
    expect(queryByRole("radiogroup", "Nach so vielen Minuten")).toBeNull();
    await pick("Wenn es gerade niemand benutzt", "Uhr");
    await pick("Nach so vielen Minuten", "1");
    expect(valueOf("Standby")).toBe("Uhr nach 1 Minute");
    await pick("Nach so vielen Minuten", "15");
    expect(valueOf("Standby")).toBe("Uhr nach 15 Minuten");
    expect(checked("Uhr des Bildschirmschoners")).toEqual(["Nur Uhrzeit"]);
    await pick("Uhr des Bildschirmschoners", "Analog");
    await click(getByRole("button", "Mehr anzeigen"));
    await click(getByRole("switch", "Datum"));
    await click(getByRole("switch", "Nacht abdunkeln"));
    expect(layouts()[0].standby).toMatchObject({ saver: "clock", saverMinutes: 15, clockDesign: "analog", infoDate: true });
    const dimmed = layouts()[0].standby!.dimNight;
    await click(getByRole("switch", "Datum"));
    await pick("Uhr des Bildschirmschoners", "Nur Uhrzeit");
    expect(layouts()[0].standby).toEqual({ saver: "clock", saverMinutes: 15, dimNight: dimmed, shift: layouts()[0].standby!.shift });
  });

  it("keeps a time set another way among the choices and says when a data area is missing", async () => {
    await show([phone({ layoutId: "dl-phone", scopes: ["system"] })], { open: "standby", layouts: [auto({ standby: { dimNight: false, saver: "clock", saverMinutes: 20, shift: true } })] });
    expect(allByRole("radio", getByRole("radiogroup", "Nach so vielen Minuten")).map(nameOf)).toEqual(["1", "5", "10", "15", "20", "30", "60"]);
    await click(getByRole("button", "Mehr anzeigen"));
    expect(getByRole("group", "Standby").textContent).toContain("Der Datenbereich „Wetter“ ist für dieses Gerät aus");
    await pick("Wenn es gerade niemand benutzt", "Schwarz");
    expect(valueOf("Standby")).toBe("Schwarz nach 20 Minuten");
    expect(queryByRole("radiogroup", "Uhr des Bildschirmschoners")).toBeNull();
  });
});

describe("Rechte", () => {
  it("asks one simple question first; the switches and data areas come with “Selbst wählen”", async () => {
    await show([phone()], { open: "rights" });
    expect(checked("Was darf dieses Gerät?")).toEqual(["Alles erlauben"]);
    expect(allByRole("switch")).toHaveLength(0);
    await pick("Was darf dieses Gerät?", /^Nur ansehen/);
    expect(sets()).toEqual([{ id: "dev-phone-0001", tier: "view", haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, files: false }]);
    expect(valueOf("Rechte")).toBe("Nur ansehen");
    // The data areas stay one tap away: also a device that only looks can be kept from showing something.
    const areas = document.querySelector("details")!;
    expect(areas.querySelector("summary")!.textContent).toBe("Zeigt alle Daten");
    await pick("Was darf dieses Gerät?", /^Selbst wählen/);
    expect(sets()).toHaveLength(1);
    expect(allByRole("switch")).toHaveLength(8 + 13);
    await click(getByRole("switch", "PC-Aktionen"));
    expect(sets()[1]).toEqual({ id: "dev-phone-0001", pcActions: true, tier: "control" });
    expect(valueOf("Rechte")).toBe("Teilweise erlaubt");
    await click(getByRole("switch", "Fotos"));
    expect(sets()[2]).toEqual({ id: "dev-phone-0001", scopes: scopes.filter((s) => s !== "photos") });
  });

  it("keeps “Selbst wählen” open while its switches reach everything", async () => {
    await show([phone({ pcActions: false })], { open: "rights" });
    expect(checked("Was darf dieses Gerät?")).toEqual(["Selbst wählen"]);
    await pick("Was darf dieses Gerät?", /^Selbst wählen/);
    await click(getByRole("switch", "PC-Aktionen"));
    expect(checked("Was darf dieses Gerät?")).toEqual(["Selbst wählen"]);
    expect(isOn("PC-Aktionen")).toBe(true);
    await pick("Was darf dieses Gerät?", /^Alles erlauben/);
    expect(sets()).toHaveLength(1);
    expect(allByRole("switch")).toHaveLength(0);
  });

  it("shows a phone's notifications only by a switch of its own, which no simple answer touches", async () => {
    const own = "Mitteilungen dieses Handys zeigen", app = { lastClient: "app 1.2.0 · WebView 140" };
    await show([phone({ ...app, phoneNotices: false })], { open: "rights" });
    // Off although the device may do everything, and "everything allowed" is still the truth without it.
    expect([valueOf("Rechte"), checked("Was darf dieses Gerät?"), isOn(own)]).toEqual(["Alles erlaubt", ["Alles erlauben"], false]);
    await click(getByRole("switch", own));
    expect(sets()).toEqual([{ id: "dev-phone-0001", phoneNotices: true }]);
    expect([valueOf("Rechte"), isOn(own)]).toEqual(["Alles erlaubt", true]);
    await click(getByRole("switch", own));
    expect(sets()[1]).toEqual({ id: "dev-phone-0001", phoneNotices: false });
    // The simple answers never name it, neither on nor off (the host switches it off with "Nur ansehen").
    await pick("Was darf dieses Gerät?", /^Nur ansehen/);
    await pick("Was darf dieses Gerät?", /^Alles erlauben/);
    expect(sets().slice(2).every((change) => !("phoneNotices" in (change as object)))).toBe(true);
    expect(sets()).toHaveLength(4);
    // It is none of the switches of "Selbst wählen", whose list every place shares.
    await pick("Was darf dieses Gerät?", /^Selbst wählen/);
    expect(allByRole("switch", getByRole("group", "Das darf es tun")).map(nameOf)).not.toContain(own);
    expect(allByRole("switch")).toHaveLength(8 + 13 + 1);
  });

  it("never gives a phone that only looks the right to control the PC along with its notifications", async () => {
    // Every other right switched on brings "Bedienen" with it. Here that would be a surprise: the switch waits and says why.
    const own = "Mitteilungen dieses Handys zeigen";
    await show([phone({ lastClient: "app 1.2.0 · WebView 140", tier: "view" })], { open: "rights" });
    const wait = getByRole("switch", own) as HTMLInputElement;
    expect([wait.disabled, wait.checked]).toEqual([true, false]);
    expect(wait.closest("label")!.textContent).toContain("Braucht das Recht „Bedienen“.");
    expect(sets()).toEqual([]);
  });

  it("offers a phone's notifications only where the EmberDeck app runs, or where the switch is on already", async () => {
    const names = async (over: Partial<RemoteDeviceInfo>, device = phone) => {
      await show([device(over)], { open: "rights" });
      const found = allByRole("switch").map(nameOf);
      cleanup();
      return found;
    };
    // An iPhone's page can never send any.
    expect(await names({ lastClient: null })).toEqual([]);
    expect(await names({ lastClient: null, phoneNotices: true })).toEqual(["Mitteilungen dieses Handys zeigen"]);
    expect(await names({ lastClient: "app 1.2.0 · WebView 140" }, tablet)).toEqual(["Mitteilungen dieses Tablets zeigen"]);
  });

  it("leads there from the note about the update that lifted every device", async () => {
    await show([phone()], { over: { grantsRaised: 1 } });
    await click(getByRole("button", "Zu den Rechten"));
    expect(head("Rechte").getAttribute("aria-expanded")).toBe("true");
    await click(getByRole("button", "Schließen"));
    expect(calls("remote.defaults")).toEqual([{ noticeSeen: true }]);
    expect(queryByRole("button", "Zu den Rechten")).toBeNull();
  });
});

describe("Layout", () => {
  const question = "Welche Seiten zeigt dieses Gerät?";

  it("makes the pages the device's own and gives them back, each with a way back", async () => {
    await show([phone()], { open: "layout" });
    expect(checked(question)).toEqual(["Wie am PC"]);
    await pick(question, /^Eigene Anordnung/);
    const [made] = layouts();
    expect(made.mode).toBe("custom");
    expect(made.pages!.map((page) => [page.follow, page.widgets.map((w) => w.kind)])).toEqual([["both", ["clock", "weather"]]]);
    expect(fakeDeck.profile.layouts.standard[0].widgets.map((w) => w.id)).toEqual(["w-clock", "w-weather"]);
    expect(lastToast()[0]).toBe("„Handy“ hat jetzt eine eigene Anordnung. Dein PC bleibt, wie er ist.");
    expect(valueOf("Layout")).toBe("Eigene Anordnung");
    await undoLast();
    expect(checked(question)).toEqual(["Wie am PC"]);
    await pick(question, /^Eigene Anordnung/);
    await pick(question, /^Wie am PC/);
    expect(saved).toHaveLength(1);
    expect(layouts()[0]).toMatchObject({ mode: "auto" });
    expect(lastToast()[0]).toMatch(/^„Handy“ zeigt wieder die Seiten vom PC\./);
    await undoLast();
    expect(layouts()[0].mode).toBe("custom");
  });

  it("hides single widgets of the PC's pages", async () => {
    await show([phone()], { open: "layout" });
    await click(getByRole("switch", "Wetter"));
    expect(layouts()[0].hidden).toEqual(["w-weather"]);
    expect(valueOf("Layout")).toBe("Wie am PC · 1 ausgeblendet");
  });

  it("adds what is new on the PC to the page shown, or to the next one with room and shows that one", async () => {
    const showPage = vi.fn();
    const full: Page = { id: "own-full", name: "Voll", widgets: [widget("own-full-w", "media", 0, 0, 12, 6)] };
    await show([phone({ layoutId: "dl-own" })], { open: "layout", layouts: [own({ seenPanelWidgets: ["w-clock"], pages: pagesOf("own") })], stage: { page: 0, side: "portrait", showPage } });
    await click(getByRole("button", "„Wetter“ hinzufügen"));
    expect(layouts()[0].pages!.flatMap((page) => page.widgets).filter((w) => w.kind === "weather")).toHaveLength(1);
    expect(layouts()[0].seenPanelWidgets).toContain("w-weather");
    expect(queryByRole("group", "Neu vom PC")).toBeNull();
    cleanup();
    const twelve = Array.from({ length: 12 }, (_, i) => ({ ...full, id: `p${i}`, widgets: Array.from({ length: 8 }, (_, j) => widget(`p${i}w${j}`, "clock", (j % 4) * 3, Math.floor(j / 4) * 3, 3, 3)) }));
    await show([phone({ layoutId: "dl-own" })], { open: "layout", layouts: [own({ seenPanelWidgets: ["w-clock"], pages: twelve })], stage: { page: 0, side: "portrait", showPage } });
    await click(getByRole("button", "„Wetter“ ignorieren"));
    expect(layouts()[0].seenPanelWidgets).toEqual(["w-clock", "w-weather"]);
    expect(layouts()[0].pages!.flatMap((page) => page.widgets).filter((w) => w.kind === "weather")).toHaveLength(0);
  });

  it("lets the side turned to less often arrange itself, and puts it back exactly", async () => {
    await show([phone({ layoutId: "dl-own" })], { open: "layout", layouts: [own()] });
    const before = structuredClone(layouts()[0].pages);
    expect(getByRole("group", "Hoch- und Querformat").textContent).toContain("Auf 1 Seite sind Hoch- und Querformat einzeln geordnet.");
    await click(getByRole("button", "Querformat von selbst ordnen"));
    expect(layouts()[0].pages!.map((page) => page.follow)).toEqual(["landscape"]);
    expect(queryByRole("group", "Hoch- und Querformat")).toBeNull();
    await undoLast();
    expect(layouts()[0].pages).toEqual(before);
    cleanup();
    // A device that never turns has only one side.
    await show([phone({ layoutId: "dl-own" })], { open: "layout", layouts: [own({ orientation: "portrait" })] });
    expect(queryByRole("group", "Hoch- und Querformat")).toBeNull();
  });

  it("takes the pages of another device over, and never drops a later change when that is undone", async () => {
    await show([phone(), tablet({ layoutId: "dl-tablet" })], { open: "layout", layouts: [own({ id: "dl-tablet", name: "Tablet", form: "tablet", pages: pagesOf("t") })] });
    await click(getByRole("button", "Küchentablet"));
    const mine = () => layouts().find((l) => l.form === "phone")!;
    expect(mine().pages!.flatMap((page) => page.widgets).map((w) => w.kind)).toEqual(["clock", "media"]);
    expect(mine().pages!.flatMap((page) => page.widgets).some((w) => w.id.startsWith("t-"))).toBe(false);
    expect(lastToast()[0]).toBe("Seiten von „Küchentablet“ übernommen.");
    fakeDeck.actions.update((p) => { p.deviceLayouts!.find((l) => l.form === "phone")!.pages![0].name = "Neu"; });
    await settle();
    await undoLast();
    expect(mine().pages![0].name).toBe("Neu");
    expect(lastToast()[0]).toBe("Seitdem wurde das Layout geändert. Damit nichts verloren geht, bleibt es so.");
  });

  it("is set up together with another device, uses an unused layout again and deletes it after asking", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    await show([phone({ layoutId: "dl-phone" }), second({ layoutId: "dl-second" })], { open: "layout",
      layouts: [auto(), auto({ id: "dl-second", name: "Flur", fontScale: 1.2 }), own({ id: "dl-old", name: "Altes Handy" })] });
    await click(getByRole("button", "Mehr anzeigen"));
    await click(getByRole("button", "Wie „Flur“"));
    expect(sets()).toEqual([{ id: "dev-phone-0001", layoutId: "dl-second" }]);
    expect(lastToast()[0]).toBe("„Handy“ und „Flur“ sind jetzt gleich eingestellt.");
    expect(getByRole("note").textContent).toContain("Gilt für 2 Geräte");
    await undoLast();
    expect(status.devices[0].layoutId).toBe("dl-phone");
    await click(getByRole("button", "„Altes Handy“ benutzen"));
    expect(status.devices[0].layoutId).toBe("dl-old");
    await undoLast();
    await click(getByRole("button", "Layout „Altes Handy“ löschen"));
    expect(getByRole("dialog", "Layout „Altes Handy“ löschen?")).toBeTruthy();
    vi.advanceTimersByTime(500); await settle();
    await click(getByRole("button", "Löschen"));
    expect(layouts().map((l) => l.id)).toEqual(["dl-phone", "dl-second"]);
    await undoLast();
    expect(layouts().map((l) => l.id)).toEqual(["dl-phone", "dl-second", "dl-old"]);
  });

  it("shows every unused layout at the limit of eight without a further tap, also those of the other form", async () => {
    const many = Array.from({ length: 7 }, (_, i) => own({ id: `dl-${i}`, name: `Alt ${i}`, form: i % 2 ? "tablet" : "phone" }));
    await show([phone({ layoutId: "dl-phone" })], { open: "layout", layouts: [auto(), ...many] });
    const part = getByRole("group", "Nicht mehr benutzt");
    expect(allByRole("button", part).filter((b) => /löschen$/.test(nameOf(b)))).toHaveLength(7);
    expect(part.textContent).toContain("Höchstens 8 Geräte-Layouts sind möglich.");
    await click(getByRole("button", "Seiten von „Alt 1“ übernehmen", part));
    expect(layouts()[0]).toMatchObject({ id: "dl-phone", mode: "custom" });
  });
});

describe("Gerät", () => {
  it("renames it and shows its name on its own screen", async () => {
    await show([phone()], { open: "device" });
    const field = getByRole("textbox", "Name");
    await focus(field); await type(field, "  Schreibtisch "); await blur(field);
    expect(sets()).toEqual([{ id: "dev-phone-0001", name: "Schreibtisch" }]);
    await click(getByRole("button", "Name am Gerät zeigen"));
    expect(calls("remote.device.identify")).toEqual([{ id: "dev-phone-0001" }]);
    expect(lastToast()[0]).toBe("„Schreibtisch“ zeigt jetzt 5 Sekunden lang seinen Namen.");
    expect(document.querySelector("dl")!.textContent).toContain("dev-phon");
  });

  it("a name typed but not confirmed is kept when the settings close", async () => {
    await show([phone()], { open: "device" });
    await type(getByRole("textbox", "Name"), "Schreibtisch");
    expect(sets()).toEqual([]);
    cleanup();
    expect(sets()).toEqual([{ id: "dev-phone-0001", name: "Schreibtisch" }]);
  });

  it("says why a device that is not there cannot show its name, and when it was seen", async () => {
    await show([phone({ connected: false })], { open: "device" });
    const button = getByRole("button", "Name am Gerät zeigen") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(document.getElementById(button.getAttribute("aria-describedby")!)!.textContent).toBe("Nur wenn das Gerät verbunden ist.");
    expect(document.querySelector("dl")!.textContent).toMatch(/Nicht verbunden.*Zuletzt gesehen.*2026/);
  });

  it("names the device the way the PC's log does: by the start of its id, never by the whole one", async () => {
    // RemoteTrail.Label writes "device " and the first characters of the random id: with another length here nobody finds the line.
    const trail = readFileSync(join(__dirname, "../../../../../EmberDeck/Services/Remote/RemoteTrail.cs"), "utf8");
    expect(trail).toContain('"device " + (RemoteDeviceStore.ValidId(deviceId) ? deviceId[..LabelLength] : "unknown")');
    const length = Number(/const int LabelLength = (\d+);/.exec(trail)?.[1]);
    const id = "Ab3-9_xYz01_invented_for_this_test";
    for (const [lang, label] of [["de", "Kennung im Protokoll"], ["en", "ID in the log"]] as const) {
      setLanguage(lang);
      for (const connected of [true, false]) {
        await show([phone({ id, connected })], { open: "device" });
        const facts = Object.fromEntries([...document.querySelectorAll("dt")].map((one) => [one.textContent, one.nextElementSibling?.textContent]));
        expect(facts[label]).toBe(id.slice(0, length));
        expect(document.body.innerHTML).not.toContain(id.slice(0, length + 1));
        cleanup();
      }
    }
  });

  it("names what the app needs already while the group is closed", async () => {
    await show([phone({ lastClient: "app 1.0.0 · WebView 124", appOutdated: true, connected: false })]);
    expect(valueOf("Gerät")).toBe("App-Update: Handy per USB anstecken");
    await click(head("Gerät"));
    expect(getByRole("note").textContent).toContain("USB\u2011Debugging");
  });

  it("goes back to the settings of a new device in one step; own pages stay among the unused layouts", async () => {
    await show([phone({ layoutId: "dl-own", interfaceDesign: "glass", preferredOrientation: "landscape" })], { open: "device", layouts: [own()] });
    await click(getByRole("button", "Einstellungen zurücksetzen"));
    expect(sets()).toEqual([{ id: "dev-phone-0001", layoutId: null, interfaceDesign: null, preferredOrientation: null }]);
    expect(layouts().map((l) => l.id)).toEqual(["dl-own"]);
    expect(lastToast()[0]).toBe("„Handy“ ist eingestellt wie ein neues Gerät.");
    expect((getByRole("button", "Einstellungen zurücksetzen") as HTMLButtonElement).disabled).toBe(true);
    await undoLast();
    expect(status.devices[0]).toMatchObject({ layoutId: "dl-own", interfaceDesign: "glass", preferredOrientation: "landscape" });
  });

  it("keeps a design chosen after the reset when the reset is undone", async () => {
    await show([phone({ interfaceDesign: "glass", preferredOrientation: "landscape" })], { open: "device" });
    await click(getByRole("button", "Einstellungen zurücksetzen"));
    const back = lastToast()[1]!.run;
    await click(head("Aussehen"));
    await pick("Design", "Classic");
    back(); await settle();
    expect(status.devices[0]).toMatchObject({ interfaceDesign: "classic", preferredOrientation: "landscape" });
  });

  it("removes it only after the question", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    await show([phone()], { open: "device" });
    await click(getByRole("button", "Gerät entfernen"));
    expect(calls("remote.device.remove")).toEqual([]);
    vi.advanceTimersByTime(500); await settle();
    await click(getByRole("button", "Entfernen", getByRole("dialog", "„Handy“ entfernen?")));
    expect(calls("remote.device.remove")).toEqual([{ id: "dev-phone-0001" }]);
    expect(document.body.textContent).toContain("entfernt");
  });
});

describe("surfaces of the settings", () => {
  const css = readFileSync(join(__dirname, "deviceSettings.css"), "utf8"), rights = readFileSync(join(__dirname, "../../rights.css"), "utf8"), controls = readFileSync(join(__dirname, "../../../design/controls.css"), "utf8");
  const open = share(css, /--set-open:color-mix\(in srgb,var\(--u-ink\) (\d+)%/), well = share(css, /--u-well:color-mix\(in srgb,var\(--u-ink\) (\d+)%/);
  const more = share(css, /--control-line:color-mix\(in srgb,var\(--u-ink\) calc\(var\(--line-ink,48%\) \+ (\d+)%\)/);
  const line = { dark: share(css, /var\(--line-ink,(\d+)%\)/) + more, light: share(controls, /\[data-scheme=light\] \{--line-ink:(\d+)%\}/) + more };
  // The one button for what ends or deletes something (design/dashboard.css, --stop), on its own ground.
  const shell = readFileSync(join(__dirname, "../../../design/dashboard.css"), "utf8"), red = share(shell, /--stop:color-mix\(in srgb,#ff6262 (\d+)%/), wellOf = share(shell, /--well:color-mix\(in srgb,var\(--u-ink\) (\d+)%/);
  const stop = { dark: parseHex(/--stop-ink:(#[0-9a-f]{6})/.exec(shell)![1])!, light: parseHex([...shell.matchAll(/--stop-ink:(#[0-9a-f]{6})/g)][1][1])! };
  const link = share(css, /--set-link:color-mix\(in srgb,var\(--accent\) (\d+)%,var\(--u-ink\)\)/);
  it.each(looks)("$name: the open group and its controls are visible steps, lines have 3:1, texts 4.5:1", ({ scheme, base, muted, ink, accents }) => {
    const ground = mix(ink, base, open), box = mix(ink, base, well);
    expect(contrastRatio(ground, base)).toBeGreaterThan(1.1);
    expect(contrastRatio(box, ground)).toBeGreaterThan(1.12);
    expect(contrastRatio(mix(ink, base, line[scheme]), ground)).toBeGreaterThanOrEqual(3);
    for (const under of [base, ground, box]) expect(contrastRatio(muted, under)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(stop[scheme], mix(parseHex("#ff6262")!, mix(ink, base, wellOf), red))).toBeGreaterThanOrEqual(4.5);
    // "Schließen" in a note is written in the accent's colour.
    for (const accent of accents) expect(contrastRatio(mix(accent, ink, link), box)).toBeGreaterThanOrEqual(4.5);
  });

  // German and English words differ in length: the answers of one question stay equally large, and a word is never cut
  // in two by a hyphen that is not in it.
  it("gives the answers of one question one size and hyphenates no word", () => {
    expect(css).toMatch(/\.choice-list \{display:grid;grid-auto-rows:1fr;/);
    expect(rights).toMatch(/\.rights-choice \.choice-list \{ display: grid; grid-auto-rows: 1fr; \}/);
    expect(css).not.toMatch(/hyphens:\s*auto/);
  });
});
