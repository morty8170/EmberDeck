// Rule: what a control shows is part of its accessible name (WCAG 2.5.3, test/labelInName.ts), in both languages, for the
// cards on the PC and on a phone or tablet; and what a flat row leaves out for the eye stays in the name. Invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { ChosenWording } from "./FitLabel";
import { setLanguage } from "./i18n";
import { defaultProfile } from "./profile";
import { normalizeSnapshot } from "./snapshotStore";
import { allByRole, cleanup, nameOf, render } from "./test/dom";
import { fakeDeck } from "./test/fakeDeck";
import { labelsMissingInName } from "./test/labelInName";
import { asRole } from "./test/roles";
import type { Snapshot, Widget, WidgetKind } from "./types";
import { WidgetContent } from "./widgets";
import { DeckTile } from "./widgets/Controls";
import { HintChip } from "./widgets/direct/OnceHint";
import { BatteriesDirect, StorageDirect } from "./widgets/ReadOnlyDirect";

const widget = (kind: WidgetKind, config: Widget["config"] = {}): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 4, h: 3, config });
const sensor = (id: string, name: string, kind: string, unit: string, value: number, group: string, extra = {}) => ({ id, name, group, kind, unit, value, ...extra });
const drive = (letter: string, label: string, free: number) => ({ letter, label, total: 1e12, free, format: "NTFS", media: "ssd", ready: true });
const batteries = {
  at: 1, unsupported: [], devices: [
    { id: "a", name: "Testmaus", type: "mouse", connection: "receiver", level: 73, charging: false, connected: false, source: "Logitech HID++" },
    { id: "b", name: "Testtastatur", type: "keyboard", connection: "bluetooth", level: null, charging: false, connected: true, source: "Bluetooth" },
    { id: "c", name: "Testheadset", type: "headset", connection: "bluetooth", level: 12, charging: false, connected: true, source: "Bluetooth" },
  ],
};
const snapshot = normalizeSnapshot({
  sensors: [
    sensor("windows/cpu/load", "CPU gesamt", "Load", "%", 42, "Windows"),
    sensor("windows/ram/load", "RAM belegt", "Load", "%", 61, "Windows"),
    sensor("windows/ram/used", "RAM belegt", "Data", "GB", 19.6, "Windows"),
    sensor("windows/ram/total", "RAM gesamt", "Data", "GB", 32, "Windows"),
    sensor("/intelcpu/0/temperature/0", "CPU Package", "Temperature", "°C", 55, "Demo 8000X", { min: 40, max: 81 }),
    sensor("/gpu-demo/0/load/0", "GPU Core", "Load", "%", 17, "Demo-GPU"),
    sensor("/gpu-demo/0/temperature/1", "GPU Hot Spot", "Temperature", "°C", 68, "Demo-GPU", { min: 30, max: 90 }),
  ],
  audio: { devices: [{ id: "out", name: "Testlautsprecher", flow: "Render", active: true, volume: 0.4, mute: false },
    { id: "mic", name: "Testmikrofon", flow: "Capture", active: true, volume: 1, mute: false }], sessions: [] },
  powerPlan: { plans: [{ id: "p1", name: "Ausbalanciert" }, { id: "p2", name: "Höchstleistung" }], active: "p1" },
  storage: { at: 1, drives: [drive("C:", "System", 9e10), drive("D:", "Daten", 5e11)] },
  batteries,
} as unknown as Partial<Snapshot>);

beforeEach(() => {
  asRole("panel");
  const profile = defaultProfile();
  profile.shortcuts = [{ id: "g", label: "Testspiel", type: "url", target: "https://example.com/play" }];
  fakeDeck.reset({ profile, snapshot });
});
afterEach(() => { cleanup(); setLanguage("de"); asRole("panel"); });

const names = (role = "button") => allByRole(role).map(nameOf);

describe.each(["de", "en"] as const)("what a control shows is part of its name (%s)", (language) => {
  beforeEach(() => setLanguage(language));

  const cards: [WidgetKind, Widget["config"]?][] = [["sensors"], ["shortcuts"], ["volume"], ["micmute"], ["dnd"], ["powerplan"], ["power"], ["batteries"], ["storage"],
    ["controls", { controlTiles: ["volume", "mic", "dnd", "powerplan", "oled", "brightness", "lock", "restart", "shutdown"] }]];
  it.each(cards)("%s on the PC and on a device", async (kind, config) => {
    for (const role of ["panel", "remote"] as const) {
      asRole(role);
      await render(<WidgetContent widget={widget(kind, config)} />);
      expect([role, labelsMissingInName()]).toEqual([role, []]);
      cleanup();
    }
  });

  it("drives and batteries as cells, with their states", async () => {
    asRole("remote");
    await render(<><StorageDirect drives={snapshot.storage!.drives} warn={90} details={["type"]} />
      <BatteriesDirect devices={snapshot.batteries!.devices} warn={20} state={snapshot.batteries!} /></>);
    expect(document.querySelectorAll(".level-cells button").length).toBe(5);
    expect(labelsMissingInName()).toEqual([]);
  });

  it("a one-time hint: its short words and the whole sentence", async () => {
    await render(<HintChip short="Kurz gesagt" text="Der ganze Satz dazu." onDismiss={() => undefined} />);
    expect(labelsMissingInName()).toEqual([]);
    expect(names()).toEqual(["Kurz gesagt. Der ganze Satz dazu."]);
  });
});

describe("the check itself", () => {
  it("finds a control whose name lacks what it shows, and ignores text for screen readers", async () => {
    await render(<><button aria-label="Mikro stumm">Mikrofon</button><button aria-label="3 weitere anzeigen">+3</button>
      <button aria-label="Öffnen"><span className="sr-only">Nur vorgelesen</span></button><button>Ohne eigenen Namen</button></>);
    expect(labelsMissingInName()).toEqual(["Mikro stumm: mikrofon"]);
  });
});

describe("a tile that shows a shorter wording", () => {
  // The space decides which wording shows (FitLabel measures it); here every wording is too wide, so the last one shows.
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ measureText: () => ({ width: 100 }) } as never);
  });
  afterEach(() => vi.restoreAllMocks());

  it("puts it in front of the full name when that does not contain it", async () => {
    const Icon = () => <svg />;
    await render(<><DeckTile icon={Icon} title="Neu starten" short={["Neustart"]} state="PC neu starten" onClick={() => undefined} />
      <DeckTile icon={Icon} title="Mikrofon" short={["Mikro"]} state="Offen" onClick={() => undefined} />
      <DeckTile icon={Icon} title="Lautstärke" short={["Audio"]} state="40 %" label="Lautstärke 40 %, Mixer öffnen" onClick={() => undefined} /></>);
    expect([...document.querySelectorAll(".deck-tile strong")].map((el) => el.textContent)).toEqual(["Neustart", "Mikro", "Audio"]);
    expect(names()).toEqual(["Neustart, Neu starten, PC neu starten", "Mikrofon, Offen", "Audio, Lautstärke 40 %, Mixer öffnen"]);
  });

  it("shows the one its card chose, and measures for itself where that is none of its own", async () => {
    const Icon = () => <svg />, tile = <DeckTile icon={Icon} title="Energiesparen" short={["Ruhe", "Zzz"]} state="PC schlafen legen" onClick={() => undefined} />;
    await render(["Energiesparen", "Ruhe", "Anderes"].map((wording) => <ChosenWording.Provider key={wording} value={wording}>{tile}</ChosenWording.Provider>));
    expect([...document.querySelectorAll(".deck-tile strong")].map((el) => el.textContent)).toEqual(["Energiesparen", "Ruhe", "Zzz"]);
    expect(names()).toEqual(["Energiesparen, PC schlafen legen", "Ruhe, Energiesparen, PC schlafen legen", "Zzz, Energiesparen, PC schlafen legen"]);
  });
});

describe("values a flat row leaves out for the eye", () => {
  it("stay in the row's name: temperature, its range and the memory", async () => {
    await render(<WidgetContent widget={widget("sensors", { showRange: true })} />);
    expect(names()).toEqual([
      "Details zu CPU, Demo 8000X: 55 °C, Tiefstwert 40 °C, Höchstwert 81 °C",
      "Details zu GPU, Demo-GPU: 68 °C · Hotspot, Tiefstwert 30 °C, Höchstwert 90 °C",
      "Details zu RAM, 32 GB: 19,6 / 32 GB",
    ]);
  });
});
