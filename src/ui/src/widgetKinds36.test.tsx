// The three widget kinds of 0.36 as a whole: their names, sizes and places in every table, the simple cards of the panel, the
// calm tile on a phone or tablet, and what a profile keeps of them. Invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, render } from "./test/dom";
import { notOnPhoneParts } from "./bundleBudget";
import { smallestSize, sizePresets } from "./devices/layout/sizes";
import { findItems, kindBoards } from "./devices/studio/shelfItems";
import { drawsSketch } from "./dialogs/CatalogSketch";
import { categoryOf, filterEntries, libraryEntries } from "./dialogs/libraryCatalog";
import { fineUnit } from "./gridUnit";
import { setLanguage } from "./i18n";
import { defaultProfile, loadRepairedProfile, minSize, newWidget, validateProfile, widgetCatalog } from "./profile";
import { shareableProfile } from "./profileShare";
import { remoteKinds, rightFor, supportOf } from "./remote/remoteSupport";
import { normalizeSnapshot, setContractWarning } from "./snapshotStore";
import type { Profile, Snapshot, Widget, WidgetKind } from "./types";
import { WidgetContent } from "./widgets";

const kinds = ["hdr", "capture", "phone"] as const satisfies readonly WidgetKind[];
const file = <T,>(value: T) => JSON.parse(JSON.stringify(value)) as T;

beforeEach(() => { fakeDeck.reset(); setLanguage("de"); });
afterEach(() => { cleanup(); setLanguage("de"); });

describe("HDR, capture and the phone's card in the tables", () => {
  it("have their names and sentences in both languages", () => {
    const says = () => kinds.map((kind) => [widgetCatalog[kind].name, widgetCatalog[kind].description]);
    expect(says()).toEqual([["HDR", "HDR deiner Bildschirme an- und ausschalten."], ["Aufnahme", "Screenshots und die letzten Sekunden als Clip speichern."], ["Vom Handy", "Mitteilungen und Fotos von deinem Handy."]]);
    setLanguage("en");
    expect(says()).toEqual([["HDR", "Switch HDR of your screens on and off."], ["Capture", "Save screenshots and the last seconds as a clip."], ["From your phone", "Notifications and photos from your phone."]]);
  });

  it("have their sizes on the panel, on phones and on tablets", () => {
    const sizes = (kind: WidgetKind) => { const { minW, minH, w, h } = widgetCatalog[kind]; return [minW, minH, w, h]; };
    expect(kinds.map(sizes)).toEqual([[2, 2, 4, 2], [2, 2, 4, 3], [2, 2, 5, 2]]);
    // HDR and capture have a form three fine rows high, the phone's card needs its four.
    expect(kinds.map((kind) => minSize(kind, fineUnit))).toEqual([{ w: 4, h: 3 }, { w: 4, h: 3 }, { w: 4, h: 4 }]);
    for (const kind of kinds) for (const form of ["phone", "tablet"] as const) expect(smallestSize(kind, form)).toEqual({ w: 2, h: 2 });
    const larger = (kind: WidgetKind) => sizePresets(kind, "phone").slice(1).map(({ portrait: p, landscape: l }) => [p.w, p.h, l.w, l.h]);
    expect(larger("hdr")).toEqual([[6, 2, 6, 2], [6, 3, 6, 3]]);
    expect(larger("capture")).toEqual([[6, 3, 6, 3], [6, 4, 6, 4]]);
  });

  it("stand where people look for them in the library and are found by the words they use", () => {
    expect(kinds.map((kind) => categoryOf[kind])).toEqual(["controls", "media", "info"]);
    const library = (query: string) => filterEntries(libraryEntries(), query, "all").map((e) => e.kind);
    const shelf = (query: string) => findItems(Object.values(kindBoards()).flat(), query).map(({ kind }) => kind);
    for (const language of ["de", "en"] as const) {
      setLanguage(language);
      for (const [query, kind] of [["hdr", "hdr"], ["Bildschirmfoto", "capture"], ["Screenshot", "capture"], ["replay", "capture"], ["Aufnahme", "capture"], ["capture", "capture"], ["iPhone", "phone"], ["Android", "phone"], ["Handy", "phone"]] as const) {
        expect(library(query), `library, ${language}: ${query}`).toContain(kind);
        // The shelf of a phone or tablet offers no card that stays on the PC for good.
        if (kind === "phone") expect(shelf(query), `shelf, ${language}: ${query}`).not.toContain(kind);
        else expect(shelf(query), `shelf, ${language}: ${query}`).toContain(kind);
      }
    }
  });

  it("are drawn in the library's list, so it asks nobody for them", () => {
    const snapshot = normalizeSnapshot({});
    for (const kind of kinds) expect(drawsSketch(kind, snapshot), kind).toBe(true);
  });
});

describe("the simple cards on the panel", () => {
  it.each([["phone", "Wird gelesen …", "Reading …"]] as const)("%s says one calm sentence and asks the host for nothing", async (kind, german, english) => {
    for (const [language, text] of [["de", german], ["en", english]] as const) {
      setLanguage(language);
      await render(<WidgetContent widget={newWidget(kind)} />);
      expect(document.querySelector(".empty-state strong")?.textContent).toBe(text);
      expect(document.querySelector(".empty-state svg.lucide")).not.toBeNull();
      expect(document.querySelectorAll("button")).toHaveLength(0);
      cleanup();
    }
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
  });

  it("load when they are first shown, and never on a phone", () => {
    expect(notOnPhoneParts.map(({ module }) => module)).toEqual(expect.arrayContaining(["capture/CaptureCard.tsx", "phone/PhoneCard.tsx"]));
    // HDR is a card for devices too (hdr/hdrCard.test.tsx), and captures have one of their own there.
    expect(notOnPhoneParts.some(({ module }) => module.startsWith("hdr/") || module === "capture/DeviceCapture.tsx")).toBe(false);
  });
});

describe("on a phone or tablet", () => {
  it("HDR and capture need their right, and what came from a phone is the only kind that stays on the PC whatever the device may do", () => {
    const everything = { launch: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true };
    for (const kind of ["hdr", "capture"] as const) expect([supportOf(newWidget(kind), everything).support, supportOf(newWidget(kind), { ...everything, pcControl: false }).support, rightFor(newWidget(kind))], kind).toEqual(["live", "pc-only", "pcControl"]);
    const staying: WidgetKind[] = ["phone"];
    for (const kind of staying) {
      expect(supportOf(newWidget(kind), everything).support, kind).toBe("pc-only");
      expect(rightFor(newWidget(kind)), kind).toBeNull();
    }
    const others = remoteKinds().filter(([name, entry]) => entry.support === "pc-only" && !rightFor(newWidget(name as WidgetKind))).map(([name]) => name);
    expect(others.sort()).toEqual([...staying].sort());
  });
});

describe("a profile with them", () => {
  const withCards = (capture: Widget["config"] = {}): Profile => {
    const p = defaultProfile();
    p.layouts.standard[0].widgets = [{ ...newWidget("hdr", 0, 0, fineUnit), id: "h" }, { ...newWidget("capture", 8, 0, fineUnit), id: "c", config: capture }, { ...newWidget("phone", 0, 6, fineUnit), id: "p" }];
    p.layouts.standard[0].fine = true;
    return p;
  };
  const cards = (p: Profile) => p.layouts.standard[0].widgets.map(({ id, config }) => [id, config]);

  it("keeps the cards and every capture key, also one only a newer version knows, through saving, loading and sharing", () => {
    const keys = { captureKeys: ["screen:0123456789abcdef", "window:front", "clip:30"] }, p = withCards(keys);
    p.layouts.standard[0].widgets[2].config = { phoneShows: "files" };
    expect(cards(validateProfile(file(p)))).toEqual([["h", {}], ["c", keys], ["p", { phoneShows: "files" }]]);
    const { profile, repairs } = loadRepairedProfile(file(p));
    expect(repairs).toEqual([]);
    expect(cards(profile)).toEqual(cards(p));
    // A chosen screen means something on this PC only: in a shared profile it is the main one, once.
    const shared = { captureKeys: ["screen:0123456789abcdef", "window:front", "screen:main", "screen:fedcba9876543210", "clip:30"] };
    expect(cards(shareableProfile(withCards(shared)))).toEqual([["h", {}], ["c", { captureKeys: ["screen:main", "window:front", "clip:30"] }], ["p", {}]]);
    expect(() => validateProfile(file(shareableProfile(withCards(shared))))).not.toThrow();
  });

  it("refuses broken capture keys, and keys on any other card", () => {
    for (const captureKeys of [[], ["area", "area"], "area", ["x".repeat(41)]] as never[]) expect(() => validateProfile(file(withCards({ captureKeys }))), JSON.stringify(captureKeys)).toThrow();
    const p = withCards();
    p.layouts.standard[0].widgets[0].config = { captureKeys: ["area"] };
    expect(() => validateProfile(file(p))).toThrow();
  });
});

describe("the state of the three", () => {
  it("is checked like every other: a wrong type is left out instead of reaching the card", () => {
    const warned: string[] = [];
    setContractWarning((key) => warned.push(key));
    const wrong = normalizeSnapshot({ hdr: {}, capture: [], phone: "x", files: [] } as unknown as Partial<Snapshot>);
    expect([wrong.hdr, wrong.capture, wrong.phone, wrong.files]).toEqual([undefined, undefined, undefined, undefined]);
    expect(warned).toEqual(["hdr", "capture", "phone", "files"]);
    const phone = { way: "ready" as const, locked: false, count: 0, items: [] };
    const hdr = [{ id: "demo-1", state: "off", place: "only", number: 1 }] as const satisfies Snapshot["hdr"] & object;
    const right = normalizeSnapshot({ hdr: [...hdr], capture: {} as Snapshot["capture"], phone });
    expect([right.hdr, right.capture, right.phone]).toEqual([hdr, {}, phone]);
  });
});
