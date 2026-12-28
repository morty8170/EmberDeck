// The editor of an own widget as a person uses it (happy-dom, no host), on a profile that really changes: everything the old
// builder could do has its place here, nothing else in the widget changes, and nothing is lost.
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { CustomWidgetView } from "../CustomWidget";
import { sampleCustom, type Block, type CustomWidget } from "../custom";
import { useDeckActions, useProfile } from "../DeckContext";
import { setLanguage } from "../i18n";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, click, getByRole, key, nameOf, queryByRole, render, settle, type } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Snapshot } from "../types";
import { WidgetEditor } from "./WidgetEditor";

const sensor = (id: string, name: string, unit: string, value: number, kind = "Load") => ({ id, name, group: "Demo", kind, unit, value });
const snapshot = { ...emptySnapshot, haStatus: "Verbunden", haControls: [{ id: "light.demo", domain: "light", state: "on", name: "Lampe" }], discord: { ready: true },
  sensors: [sensor("windows/cpu/load", "CPU Total", "%", 23), sensor("windows/ram/load", "RAM", "%", 47), sensor("/lpc/demo/fan/0", "Fan #1", "RPM", 1170, "Fan")] } as unknown as Snapshot;
const cpu: Block = { id: "cpu", type: "ring", label: "Prozessor", source: { kind: "sensor", id: "windows/cpu/load" }, unit: "%", min: 0, max: 100, rules: [{ op: ">", value: "90", color: "#ff9b8f" }] };
const ping: Block = { id: "ping", type: "value", label: "Ping", source: { kind: "network", field: "ping" }, unit: "ms" };
const mute: Block = { id: "mute", type: "button", label: "Mikro stumm", sign: "micOff", action: { kind: "deck", action: "micMute" } };
const three = (): CustomWidget => ({ layout: "row", blocks: structuredClone([cpu, ping, mute]) });

const closed = vi.fn();
const own = () => fakeDeck.profile.layouts.standard[0].widgets.find((w) => w.id === "own")!, blocks = () => own().config.custom!.blocks, block = (id: string) => blocks().find((b) => b.id === id)!;
const ids = () => blocks().map((b) => b.id), labels = () => blocks().map((b) => b.label);
function Host({ at }: { at?: "templates" }) {
  const { update, undo, redo } = useDeckActions(), widget = useProfile().layouts.standard[0].widgets.find((w) => w.id === "own"), [open, setOpen] = useState(true);
  return open && widget ? <WidgetEditor at={at} onClose={() => { closed(); setOpen(false); }} port={{ widget, undo, redo, slot: () => null, hiddenTitle: "Gerade ausgeblendet:",
    write: (change) => update((p) => { for (const page of p.layouts.standard) for (const w of page.widgets) if (w.id === "own") change(w.config); }),
    face: (shown) => ({ width: 800, height: 160, draw: () => (shown.config.custom ? <CustomWidgetView custom={shown.config.custom} /> : null) }) }} /> : null;
}
async function open(custom: CustomWidget | undefined = three(), { title = "Mein PC", at, before = 0 }: { title?: string; at?: "templates"; before?: number } = {}) {
  const profile = defaultProfile();
  profile.layouts.standard[0].widgets = [{ ...newWidget("custom"), id: "own", config: { custom, ...(title ? { title } : {}) } }];
  fakeDeck.reset({ profile, snapshot });
  // Steps of the layout editor, taken before this one opened.
  for (let i = 1; i <= before; i++) fakeDeck.actions.update((p) => { p.layouts.standard[0].name = `Seite ${i}`; });
  await render(<Host at={at} />);
}
const tile = (name: string) => allByRole("button").find((b) => b.dataset.tile !== undefined && nameOf(b).startsWith(`${name}, `))!, part = (name: string) => allByRole("button").find((b) => b.dataset.part && nameOf(b).startsWith(`${name}, `))!;
const press = (name: string | RegExp) => click(getByRole("button", name)), area = (name: string) => click(getByRole("radio", name));
const search = (text: string) => type(document.querySelector(".we-search input")!, text), pause = (ms = 450) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });
const field = (name: string) => document.querySelector<HTMLInputElement>(`.we-layer input[aria-label="${name}"]`)!, title = () => document.querySelector("h1")!.textContent, toasts = () => fakeDeck.actions.toast.mock.calls.map(([text]) => text);
const more = async () => { await act(async () => { const fold = [...document.querySelectorAll<HTMLDetailsElement>(".we-fold")].at(-1); if (fold) fold.open = true; }); };

/** A window with room: the parts lie side by side, 100 px each. */
function placeOf(this: Element): DOMRect {
  const id = (this as HTMLElement).dataset?.block, all = [...document.querySelectorAll<HTMLElement>(".we-card [data-block]")];
  if (id) return new DOMRect(700 + 110 * all.indexOf(this as HTMLElement), 200, 100, 120);
  if (this.matches(".we-card")) return new DOMRect(700, 200, 800, 160);
  return new DOMRect(0, 0, 1540, 720);
}
beforeEach(() => {
  closed.mockReset();
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(placeOf);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(700);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); });

it("goes on when something else in the profile changes quietly, and its steps stay", async () => {
  await open();
  await area("Internet");
  await click(tile("Download"));
  await act(async () => { fakeDeck.actions.update((p) => { p.settings.gap = 14; }, { history: false }); });
  expect(title()).toBe("Eigenes Widget");
  await click(tile("Upload"));
  await press("Rückgängig");
  await press("Rückgängig");
  expect(labels()).toEqual(["Prozessor", "Ping", "Mikro stumm"]);
  expect(fakeDeck.profile.settings.gap).toBe(14);
});

describe("adding", () => {
  it("takes one tap: the part is in the widget and saved, and the shelf stays as it was", async () => {
    await open();
    expect(title()).toBe("Eigenes Widget");
    await area("Internet");
    await click(tile("Download"));
    expect(blocks().at(-1)).toMatchObject({ type: "graph", label: "Download", source: { kind: "network", field: "down" }, unit: "Mbit/s" });
    expect(getByRole("radio", "Internet").getAttribute("aria-checked")).toBe("true");
    await click(tile("Upload"));
    expect(labels()).toEqual(["Prozessor", "Ping", "Mikro stumm", "Download", "Upload"]);
  });
  it("shows on every tile what the value is now", async () => {
    await open();
    await area("PC");
    expect(nameOf(tile("Prozessor"))).toMatch(/^Prozessor, 23\s%, hinzufügen$/);
  });
  it("finds things by everyday words over all areas; Enter takes the first", async () => {
    await open();
    await search("lüfter");
    await key(document.querySelector(".we-search input")!, "Enter");
    await settle();
    expect(blocks().at(-1)).toMatchObject({ label: "Fan #1", source: { kind: "sensor", id: "/lpc/demo/fan/0" }, unit: "RPM" });
    await search("xyzzyq");
    expect(document.querySelector(".we-none")!.textContent).toContain("Nichts gefunden");
    await press("Webseite öffnen");
    expect(document.querySelector(".we-form")).not.toBeNull();
  });
  it("ends at twelve parts, and says so before and after the tap", async () => {
    await open({ layout: "grid", columns: 4, blocks: Array.from({ length: 12 }, (_, i) => ({ ...ping, id: `p${i}` })) });
    await area("Internet");
    expect(tile("Ping").getAttribute("aria-disabled")).toBe("true");
    expect(document.querySelector(".we-list")!.textContent).toContain("Mehr als 12 Teile passen nicht.");
    await click(tile("Ping"));
    expect(blocks()).toHaveLength(12);
    expect(toasts().at(-1)).toBe("Mehr als 12 Teile passen nicht. Entferne erst eins.");
  });
  it("asks for a web address in plain words and takes one without https", async () => {
    await open();
    await area("Knöpfe");
    await click(tile("Webseite öffnen"));
    await type(document.querySelector(".we-form input")!, "kein ort");
    await act(async () => { document.querySelector("form")!.requestSubmit(); });
    expect(getByRole("alert").textContent).toContain("keine Webadresse");
    await type(document.querySelector(".we-form input")!, "www.example.com/start");
    await act(async () => { document.querySelector("form")!.requestSubmit(); });
    await settle();
    expect(blocks().at(-1)).toMatchObject({ type: "button", label: "Example", sign: "globe", action: { kind: "url", url: "https://www.example.com/start" } });
  });
  it("adds a picture only once one was chosen", async () => {
    await open();
    await area("Knöpfe");
    await click(tile("Bild"));
    expect(blocks()).toHaveLength(3);
    fakeDeck.actions.run.mockResolvedValueOnce("data:image/png;base64,AAAA");
    await click(tile("Bild"));
    expect(blocks().at(-1)).toMatchObject({ type: "image", image: "data:image/png;base64,AAAA" });
  });
});

describe("a part", () => {
  it("opens with a tap; its look, size and warning count at once, and nothing else changes", async () => {
    await open({ layout: "row", blocks: structuredClone([cpu, ping]) });
    await click(part("Prozessor"));
    expect(field("Name des Teils").value).toBe("Prozessor");
    await click(getByRole("radio", "Balken"));
    expect(block("cpu")).toEqual({ ...cpu, type: "bar" });
    await click(getByRole("radio", "Groß"));
    expect(block("cpu")).toEqual({ ...cpu, type: "bar", size: "l" });
    await press("Rot über verringern");
    expect(block("cpu").rules).toEqual([{ op: ">", value: "85", color: "#ff9b8f" }]);
    await click(getByRole("switch", "Rot, wenn es zu viel wird"));
    expect(block("cpu")).not.toHaveProperty("rules");
    expect(block("ping")).toEqual(ping);
  });
  it("gets its name as one step, not one per letter", async () => {
    await open();
    await click(part("Prozessor"));
    const steps = fakeDeck.history.past.length;
    for (const text of ["H", "He", "Herz"]) await type(field("Name des Teils"), text);
    expect(block("cpu").label).toBe("Prozessor");
    await pause();
    expect(block("cpu").label).toBe("Herz");
    expect(fakeDeck.history.past.length).toBe(steps + 1);
  });
  it("moves with buttons and keys, is copied and goes, with a way back", async () => {
    await open();
    await click(part("Prozessor"));
    await press("Weiter nach hinten");
    expect(ids()).toEqual(["ping", "cpu", "mute"]);
    await press("Teil kopieren");
    expect(labels()).toEqual(["Ping", "Prozessor", "Prozessor", "Mikro stumm"]);
    await press("Teil löschen");
    expect(labels()).toEqual(["Ping", "Prozessor", "Mikro stumm"]);
    await act(async () => { part("Ping").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true, cancelable: true })); });
    expect(labels()).toEqual(["Prozessor", "Ping", "Mikro stumm"]);
    await key(part("Ping"), "Delete");
    expect(labels()).toEqual(["Prozessor", "Mikro stumm"]);
    const [text, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    expect(text).toBe("„Ping“ entfernt.");
    await act(async () => { action!.run(); });
    expect(labels()).toEqual(["Prozessor", "Ping", "Mikro stumm"]);
  });
  it("reads another value: unit and warning come along, name and look stay as the person set them", async () => {
    await open({ layout: "row", blocks: [{ ...cpu, label: "Herz" }, ping] });
    await click(part("Herz"));
    await more();
    await click(getByRole("button", /^Anderer Wert: Prozessor/));
    expect(document.querySelector(".we-instead h2")!.textContent).toBe("Anderer Wert für „Herz“");
    expect(allByRole("radio").map(nameOf)).not.toContain("Vorlagen");
    await area("Internet");
    await click(tile("Ping"));
    expect(block("cpu")).toEqual({ id: "cpu", type: "ring", label: "Herz", source: { kind: "network", field: "ping" }, unit: "ms", min: 0, max: 100, rules: [{ op: ">", value: "80", color: "#ff9b8f" }] });
    expect(field("Name des Teils").value).toBe("Herz");
  });
  it("has unit, decimals, range, colour and a long press below „Mehr“", async () => {
    await open();
    await click(part("Prozessor"));
    await more();
    const typed = async (label: string, text: string) => { const input = [...document.querySelectorAll(".we-field")].find((f) => f.textContent!.startsWith(label))!.querySelector("input")!; await type(input, text); await act(async () => { input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); }); await pause(); };
    await typed("Einheit", "Pkt");
    await typed("Voll bei", "50,5");
    await press("Nachkommastellen erhöhen");
    await type(document.querySelector('input[aria-label="Eigene Farbe"]')!, "#112233");
    expect(block("cpu")).toMatchObject({ unit: "Pkt", max: 50.5, decimals: 1, color: "#112233" });
    await press("Akzent");
    expect(block("cpu")).not.toHaveProperty("color");
    await click(getByRole("button", /^Beim langen Drücken/));
    await click(tile("Sperren"));
    expect(block("cpu").longAction).toEqual({ kind: "power", action: "lock" });
  });
  it("shows rules of the person's own shape as they are, and changes only the one touched", async () => {
    const rules = [{ op: ">" as const, value: "80", color: "#112233" }, { op: "<" as const, value: "5", hide: true }];
    await open({ layout: "row", blocks: [{ ...cpu, rules }, ping] });
    await click(part("Prozessor"));
    expect(queryByRole("switch", "Rot, wenn es zu viel wird")).toBeNull();
    expect(document.querySelector(".we-fold summary")!.textContent).toBe("Eigene Regeln (2)");
    await act(async () => { const op = document.querySelectorAll<HTMLSelectElement>('select[aria-label="Vergleich"]')[1]; op.value = "="; op.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(block("cpu").rules).toEqual([rules[0], { op: "=", value: "5", hide: true }]);
    await click(allByRole("button").filter((b) => nameOf(b) === "Regel entfernen")[1]);
    expect(block("cpu").rules).toEqual([rules[0]]);
  });
  it("of a later version can be moved and deleted, and nothing in it changes", async () => {
    const later = { id: "x", type: "hologram", glow: 3 } as unknown as Block;
    await open({ layout: "row", blocks: [later, ping] });
    await click(part("Braucht ein neueres EmberDeck."));
    expect(document.querySelector(".we-name")!.closest(".we-detail")).toBeNull();
    await press("Weiter nach hinten");
    expect(blocks()).toEqual([ping, later]);
  });
});

describe("buttons and switches", () => {
  it("do something else with name and symbol, unless those are the person's own", async () => {
    await open();
    await click(part("Mikro stumm"));
    await click(getByRole("button", /^Etwas anderes tun: Mikro stumm/));
    expect(allByRole("radio").filter((r) => r.closest(".we-areas"))).toHaveLength(0);
    await click(tile("Bildschirme aus"));
    expect(block("mute")).toEqual({ id: "mute", type: "button", label: "Bildschirme aus", sign: "monitorOff", action: { kind: "power", action: "displayoff" } });
    await press("Symbol ändern");
    await click(getByRole("radio", "Stern"));
    expect(block("mute").sign).toBe("star");
  });
  it("switch a lamp once Home Assistant is connected, and show whether it is on", async () => {
    await open();
    await area("Knöpfe");
    await click(tile("Lampe"));
    expect(blocks().at(-1)).toMatchObject({ type: "toggle", source: { kind: "ha", entity: "light.demo" }, action: { kind: "ha", entity: "light.demo" } });
  });
});

describe("a sum", () => {
  it("counts with up to three values from the shelf", async () => {
    await open();
    await area("PC");
    await click(tile("Selbst ausrechnen"));
    await click(part("Rechnung"));
    await press("Noch ein Wert");
    await type(field("Rechnung"), "(a + b) / 2");
    await pause();
    await click(getByRole("button", /^Anderer Wert für b/));
    await click(tile("Fan #1"));
    expect(blocks().at(-1)!.source).toEqual({ kind: "formula", expr: "(a + b) / 2", vars: { a: { kind: "sensor", id: "windows/cpu/load" }, b: { kind: "sensor", id: "/lpc/demo/fan/0" } } });
  });
});

describe("ready-made widgets", () => {
  it("fill a new widget at once and name it", async () => {
    await open(sampleCustom(), { title: "", at: "templates" });
    await click(getByRole("button", "Vorlage „Internet“"));
    expect(labels()).toEqual(["Download", "Upload", "Ping"]);
    expect(own().config.title).toBe("Internet");
    await click(getByRole("button", "Vorlage „Heute“"));
    expect(own().config.title).toBe("Heute");
  });
  it("only show themselves first where something was built by hand", async () => {
    await open(three(), { title: "Kiste" });
    await area("Vorlagen");
    await click(getByRole("button", "Vorlage „Internet“"));
    expect(ids()).toEqual(["cpu", "ping", "mute"]);
    expect(part("Upload")).toBeTruthy();
    await press("Zurück");
    expect(part("Upload")).toBeFalsy();
    await click(getByRole("button", "Vorlage „Internet“"));
    await press("Übernehmen");
    expect(labels()).toEqual(["Download", "Upload", "Ping"]);
    expect(own().config.title).toBe("Kiste");
    await act(async () => { fakeDeck.actions.toast.mock.calls.at(-1)![1]!.run(); });
    expect(ids()).toEqual(["cpu", "ping", "mute"]);
  });
  it("keep one of your own, forty at most, and delete it with a way back", async () => {
    await open();
    await press("Ganzes Widget einstellen");
    await press("Als Vorlage merken");
    expect(fakeDeck.profile.settings.widgetTemplates).toMatchObject([{ name: "Mein PC", custom: three() }]);
    await press("Zurück zur Auswahl");
    await area("Vorlagen");
    await press("Mehr zu „Mein PC“");
    await press("Vorlage löschen");
    expect(fakeDeck.profile.settings.widgetTemplates).toEqual([]);
    fakeDeck.actions.update((p) => { p.settings.widgetTemplates = Array.from({ length: 40 }, (_, i) => ({ id: `t${i}`, name: `V${i}`, custom: three() })); });
    await settle();
    await press("Ganzes Widget einstellen");
    expect((getByRole("button", "Als Vorlage merken") as HTMLButtonElement).disabled).toBe(true);
    expect(document.querySelector(".we-body")!.textContent).toContain("Du hast schon 40 Vorlagen");
  });
});

describe("files", () => {
  const file = { name: "Wohnzimmer", custom: { layout: "row", blocks: [{ id: "f1", type: "toggle", label: "Licht", source: { kind: "ha", entity: "light.living_room" }, action: { kind: "ha", entity: "light.living_room" } },
    { id: "f2", type: "button", label: "Aus", action: { kind: "power", action: "shutdown" }, longAction: { kind: "shortcut", id: "s-foreign" } }] } };
  const load = async (data: unknown) => { fakeDeck.actions.run.mockImplementation(async (method) => (method === "json.import" ? structuredClone(data) : undefined)); await area("Vorlagen"); await press("Aus Datei laden"); };
  it("show what they read and do before anything is loaded; what they switch asks from then on", async () => {
    await open();
    await load(file);
    const page = () => document.body.textContent!;
    expect(page()).toContain("Widget „Wohnzimmer“ importieren?");
    for (const text of ["Home Assistant: light.living_room", "Home Assistant schalten: light.living_room", "PC-Aktion: Herunterfahren", "Shortcut fehlt auf diesem PC, der Knopf tut nichts."]) expect(page()).toContain(text);
    expect(ids()).toEqual(["cpu", "ping", "mute"]);
    // A double tap cannot load it: the button arms after a moment.
    await press("Laden");
    expect(ids()).toEqual(["cpu", "ping", "mute"]);
    await pause(950);
    await press("Laden");
    expect(labels()).toEqual(["Licht", "Aus"]);
    expect(blocks()[0].action).toEqual({ kind: "ha", entity: "light.living_room", confirm: true });
  });
  it("with something dangerous are refused with the reason", async () => {
    await open();
    await load({ name: "Bank", custom: { layout: "row", blocks: [{ id: "x", type: "button", label: "Konto", action: { kind: "url", url: "https://bank.example.com@example.org/login" } }] } });
    expect(toasts().at(-1)).toBe("Eine Webadresse der Vorlage enthält einen Namen oder ein Passwort vor dem Host. Sie wird nicht geladen.");
    expect(document.body.textContent).not.toContain("importieren?");
  });
  it("hold web addresses without query, fragment and sign-in data, and it says so before and after", async () => {
    await open({ layout: "row", blocks: [{ id: "b1", type: "button", label: "Status", action: { kind: "url", url: "https://user:pw@example.com/status?token=abc#top" } }] });
    await press("Ganzes Widget einstellen");
    expect(document.querySelector(".we-body")!.textContent).toContain("In der Datei werden Webadressen gekürzt (betrifft 1)");
    fakeDeck.actions.run.mockResolvedValue(true);
    await press("Als Datei sichern");
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("json.export", { kind: "widget", name: "Mein PC", data: { name: "Mein PC", custom: { layout: "row", blocks: [{ id: "b1", type: "button", label: "Status", action: { kind: "url", url: "https://example.com/status" } }] } } });
    expect(toasts().at(-1)).toContain("Webadressen gekürzt: 1");
  });
});

describe("the whole widget", () => {
  it("stands beside, below each other or in a raster with its columns", async () => {
    await open();
    await press("Ganzes Widget einstellen");
    await click(getByRole("radio", "Raster"));
    await click(getByRole("radio", "3"));
    expect(own().config.custom).toMatchObject({ layout: "grid", columns: 3 });
    await click(getByRole("radio", "Untereinander"));
    expect(own().config.custom).toEqual({ layout: "column", blocks: three().blocks });
  });
  it("gets its name above the card, and none when the field is emptied", async () => {
    await open();
    await type(field("Name des Widgets"), "Kiste");
    await pause();
    expect(own().config.title).toBe("Kiste");
    await type(field("Name des Widgets"), "  ");
    await pause();
    expect(own().config).not.toHaveProperty("title");
  });
  it("is never saved empty: until something is in it, the one before stays", async () => {
    await open();
    await area("Vorlagen");
    await press("Leer anfangen");
    expect(part("Ping")).toBeFalsy();
    expect(ids()).toEqual(["cpu", "ping", "mute"]);
    await press("Rückgängig");
    expect(part("Ping")).toBeTruthy();
    await area("Vorlagen");
    await press("Leer anfangen");
    await press("Fertig");
    expect(ids()).toEqual(["cpu", "ping", "mute"]);
    expect(toasts().at(-1)).toBe("Ohne Inhalt geht es nicht. Dein Widget ist wie vorher.");
  });
  it("without the last part is empty in the same way", async () => {
    await open({ layout: "row", blocks: [ping] });
    await key(part("Ping"), "Delete");
    expect(ids()).toEqual(["ping"]);
    await area("Internet");
    await click(tile("Upload"));
    expect(labels()).toEqual(["Upload"]);
  });
});

describe("going back", () => {
  it("never takes back what was done before the editor opened", async () => {
    await open(three(), { before: 2 });
    const undo = () => getByRole("button", "Rückgängig") as HTMLButtonElement;
    expect(undo().disabled).toBe(true);
    await area("Internet");
    await click(tile("Upload"));
    await click(undo());
    expect(ids()).toEqual(["cpu", "ping", "mute"]);
    expect(undo().disabled).toBe(true);
    expect(fakeDeck.profile.layouts.standard[0].name).toBe("Seite 2");
    await press("Wiederholen");
    expect(labels().at(-1)).toBe("Upload");
  });
  it("works with Ctrl+Z and Ctrl+Y, but not while a name is typed", async () => {
    await open();
    await area("Internet");
    await click(tile("Upload"));
    const ctrl = (value: string, on: Element = document.querySelector(".we-layer")!) => act(async () => { on.dispatchEvent(new KeyboardEvent("keydown", { key: value, ctrlKey: true, bubbles: true, cancelable: true })); });
    await ctrl("z", field("Name des Widgets"));
    expect(blocks()).toHaveLength(4);
    await ctrl("z");
    expect(blocks()).toHaveLength(3);
    await ctrl("y");
    expect(blocks()).toHaveLength(4);
  });
  it("Escape goes one step at a time and closes at the end", async () => {
    await open();
    await click(part("Prozessor"));
    await more();
    await click(getByRole("button", /^Anderer Wert: Prozessor/));
    await search("ping");
    const escape = () => key(document.querySelector(".we-layer")!, "Escape"), where = () => (document.querySelector(".we-instead") ? "instead" : document.querySelector(".we-detail") ? "part" : document.querySelector(".we-shelf") ? "shelf" : "closed");
    const seen = [where()];
    for (let i = 0; i < 4; i++) { await escape(); seen.push(where()); }
    expect(seen).toEqual(["instead", "instead", "part", "shelf", "closed"]);
    expect(closed).toHaveBeenCalledTimes(1);
  });
});

describe("„Fertig“", () => {
  const states: Record<string, () => Promise<void>> = {
    "on the shelf": async () => undefined, "with a part open": () => click(part("Prozessor")), "while something else is chosen": async () => { await click(part("Mikro stumm")); await click(getByRole("button", /^Etwas anderes tun/)); },
    "with the whole widget open": () => press("Ganzes Widget einstellen"), "while a template is only shown": async () => { await area("Vorlagen"); await click(getByRole("button", "Vorlage „Internet“")); },
    "with a search": () => search("ping"), "while an address is asked for": async () => { await area("Knöpfe"); await click(tile("Webseite öffnen")); },
  };
  it.each(Object.keys(states))("needs one press %s", async (state) => {
    await open();
    await states[state]();
    await press("Fertig");
    expect(closed).toHaveBeenCalledTimes(1);
    expect(ids()).toEqual(["cpu", "ping", "mute"]);
  });
  it("writes a name that was typed a moment ago", async () => {
    await open();
    await click(part("Prozessor"));
    await type(field("Name des Teils"), "Herz");
    await press("Fertig");
    expect(block("cpu").label).toBe("Herz");
  });
});

it("opening, looking at every part and closing changes nothing", async () => {
  const every: Block[] = [{ ...cpu, size: "l", color: "#123456", decimals: 2, action: { kind: "deck", action: "nextView" }, longAction: { kind: "url", url: "https://example.com", confirm: true } }, ping, mute, { id: "text", type: "text", text: "Hallo {wert}", source: { kind: "time", field: "time" } },
    { id: "switch", type: "toggle", label: "Licht", source: { kind: "ha", entity: "light.gone" }, action: { kind: "ha", entity: "light.gone", confirm: true } }, { id: "sum", type: "bar", source: { kind: "formula", expr: "a*2", vars: { a: { kind: "audio", field: "volume" } } } },
    { id: "image", type: "image", image: "data:image/png;base64,AAAA" }];
  await open({ layout: "grid", columns: 4, blocks: every });
  const steps = fakeDeck.history.past.length;
  for (const { id } of every) { await click(document.querySelector(`[data-part="${id}"]`)!); await more(); }
  await press("Fertig");
  expect(own().config.custom).toEqual({ layout: "grid", columns: 4, blocks: every });
  expect(fakeDeck.history.past.length).toBe(steps);
});
it("a part a rule hides now stands below the card and opens like the others", async () => {
  await open({ layout: "row", blocks: [{ ...cpu, rules: [{ op: "<", value: "50", hide: true }] }, ping] });
  expect(document.querySelector(".we-hidden")!.textContent).toBe("Gerade ausgeblendet:Prozessor");
  await click(part("Prozessor"));
  expect(field("Name des Teils").value).toBe("Prozessor");
});
it("speaks English with the interface", async () => {
  setLanguage("en");
  await open();
  await area("Buttons");
  const text = document.querySelector(".we-layer")!.textContent! + [...document.querySelectorAll(".we-layer [aria-label]")].map(nameOf).join(" ");
  // What the person named stays as it is.
  expect(text.replaceAll("Mikro stumm", "").replaceAll("Prozessor", "").replaceAll("Lampe", "").replaceAll("Mein PC", "")).not.toMatch(/[äöüß]|\b(und|der|die|das|ist|nicht)\b/);
});
