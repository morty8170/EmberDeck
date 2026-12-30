// The editor of an own widget as a person uses it (happy-dom, no host), on a profile that really changes: everything the old
// builder could do has its place here, nothing else in the widget changes, and nothing is lost.
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { CustomWidgetView } from "../CustomWidget";
import { isOnOffSource, sampleCustom, type Block, type CustomWidget } from "../custom";
import { useDeckActions, useProfile } from "../DeckContext";
import { setLanguage } from "../i18n";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, blur, cleanup, click, focus, getByRole, key, nameOf, queryByRole, render, settle, type } from "../test/dom";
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
function Host() {
  const { update, undo, redo } = useDeckActions(), widget = useProfile().layouts.standard[0].widgets.find((w) => w.id === "own"), [open, setOpen] = useState(true);
  return open && widget ? <WidgetEditor onClose={() => { closed(); setOpen(false); }} port={{ widget, undo, redo, slot: () => null, hiddenTitle: "Gerade ausgeblendet:",
    write: (change) => update((p) => { for (const page of p.layouts.standard) for (const w of page.widgets) if (w.id === "own") change(w.config); }),
    face: (shown) => ({ width: 800, height: 160, drawn: (root) => !!root.querySelector(".cw"), draw: () => (shown.config.custom ? <CustomWidgetView custom={shown.config.custom} /> : null) }) }} /> : null;
}
async function open(custom: CustomWidget | undefined = three(), { title = "Mein PC", before = 0 }: { title?: string; before?: number } = {}) {
  const profile = defaultProfile();
  profile.layouts.standard[0].widgets = [{ ...newWidget("custom"), id: "own", config: { custom, ...(title ? { title } : {}) } }];
  fakeDeck.reset({ profile, snapshot });
  // Steps of the layout editor, taken before this one opened.
  for (let i = 1; i <= before; i++) fakeDeck.actions.update((p) => { p.layouts.standard[0].name = `Seite ${i}`; });
  await render(<Host />);
}
const tile = (name: string) => allByRole("button").find((b) => b.dataset.tile !== undefined && (nameOf(b) === name || nameOf(b).startsWith(`${name}, `)))!, part = (name: string) => allByRole("button").find((b) => b.dataset.part && nameOf(b).startsWith(`${name}, `))!;
const press = (name: string | RegExp) => click(getByRole("button", name)), area = (name: string) => click(getByRole("radio", name));
const search = (text: string) => type(document.querySelector(".we-search input")!, text), pause = (ms = 450) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });
const field = (name: string) => document.querySelector<HTMLInputElement>(`.we-layer input[aria-label="${name}"]`)!, title = () => document.querySelector("h1")!.textContent, toasts = () => fakeDeck.actions.toast.mock.calls.map(([text]) => text);
/** The editor's own message, in the place of the sentence below the widget. */
const message = () => document.querySelector(".we-notice span")?.textContent ?? null, back = () => click(getByRole("button", "Rückgängig", document.querySelector(".we-notice")!)), foot = () => document.querySelector(".we-foot")!.textContent;
const state = () => { const at = document.querySelector<HTMLElement>(".we-status"); return !at || at.dataset.off !== undefined ? null : at.querySelector(".we-saved > span > span:not([data-off])")?.textContent ?? at.textContent; }, said = () => document.querySelector('.we-layer > [role="status"]')!.textContent;
const ctrl = (value: string, on: Element = document.querySelector(".we-layer")!) => act(async () => { on.dispatchEvent(new KeyboardEvent("keydown", { key: value, ctrlKey: true, bubbles: true, cancelable: true })); });
const more = async () => { await act(async () => { const fold = [...document.querySelectorAll<HTMLDetailsElement>(".we-fold")].at(-1); if (fold) fold.open = true; }); };

/** A window with room: the parts lie side by side, 100 px each. */
function placeOf(this: Element): DOMRect {
  const id = (this as HTMLElement).dataset?.block, all = [...document.querySelectorAll<HTMLElement>(".we-card [data-block]")];
  if (id) return new DOMRect(700 + 110 * all.indexOf(this as HTMLElement), 200, 100, 120);
  if (this.matches(".we-card")) return new DOMRect(700, 200, 800, 160);
  if (this.matches(".we-right")) return new DOMRect(660, 0, 880, 720);
  if (this.matches(".we-bin")) return new DOMRect(0, 640, 600, 80);
  return new DOMRect(0, 0, 1540, 720);
}
beforeEach(() => {
  closed.mockReset();
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(placeOf);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(700);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); document.documentElement.removeAttribute("data-ring"); });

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
    // Said where the sentence stands anyway, so the shelf stays where it is; ready-made ones replace everything and always fit.
    expect(foot()).toBe("Mehr als 12 Teile passen nicht. Entferne erst eins.");
    expect(document.querySelector(".we-list")!.textContent).not.toContain("Mehr als 12");
    await click(tile("Ping"));
    expect(blocks()).toHaveLength(12);
    expect(message()).toBe("Mehr als 12 Teile passen nicht. Entferne erst eins.");
    await area("Vorlagen");
    await pause(0);
    expect(document.querySelector(".we-list")!.textContent).not.toContain("Mehr als 12");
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
    expect(message()).toBe("„Ping“ entfernt.");
    await back();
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
    await pause();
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

describe("an empty widget", () => {
  // `open` takes no custom as "the usual three".
  const bare = async () => { await open(three(), { title: "" }); cleanup(); fakeDeck.actions.update((p) => { p.layouts.standard[0].widgets[0]!.config = {}; }); await render(<Host />); };
  it("begins with what it can show, not with the ready-made ones, and says in three small pictures how it goes", async () => {
    await bare();
    expect(getByRole("radio", "PC").getAttribute("aria-checked")).toBe("true");
    expect([...document.querySelectorAll(".we-empty > :is(p, strong)")].map((one) => one.textContent)).toEqual(["Tippe unten an, was du sehen willst.", "Was willst du sehen?"]);
    expect([...document.querySelectorAll(".we-empty li")].map((li) => li.textContent)).toEqual(["Unten antippen", "Es steht hier", "Antippen ändert es"]);
    await click(tile("Prozessor"));
    expect([labels(), document.querySelector(".we-empty")]).toEqual([["Prozessor"], null]);
    // Taken back it is empty again, and the shelf fills it anew.
    await press("Rückgängig");
    expect([own().config, document.querySelectorAll(".we-empty li").length]).toEqual([{}, 3]);
    await press("Wiederholen");
    expect(labels()).toEqual(["Prozessor"]);
  });
  it("has the ready-made ones as an offer: two taps and it is one of them", async () => {
    await bare();
    expect(foot()).toBe("Keine Idee?Fertige ansehen");
    await press("Fertige ansehen");
    expect(getByRole("radio", "Vorlagen").getAttribute("aria-checked")).toBe("true");
    await click(getByRole("button", "Vorlage „Internet“"));
    expect([labels(), own().config.title]).toEqual([["Download", "Upload", "Ping"], "Internet"]);
  });
  const escape = () => act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
  it("is empty again when what was added is removed, however the editor closes, and without a message", async () => {
    for (const close of [() => press("Fertig"), escape]) {
      await bare();
      await click(tile("Prozessor"));
      await key(part("Prozessor"), "Delete");
      // Saved like every other step, not only once the editor closes.
      expect([own().config, state()]).toEqual([{}, "Gespeichert"]);
      expect(document.querySelectorAll(".we-empty li")).toHaveLength(3);
      await close();
      await pause(400);
      expect([closed.mock.calls.length, own().config, toasts()]).toEqual([1, {}, []]);
      cleanup();
      closed.mockReset();
    }
  });
  it("gets the removed part back with „Rückgängig“, loses it with „Wiederholen“, and takes a new one", async () => {
    await bare();
    await click(tile("Prozessor"));
    await key(part("Prozessor"), "Delete");
    await back();
    expect([labels(), !!part("Prozessor")]).toEqual([["Prozessor"], true]);
    await press("Wiederholen");
    expect([own().config, !!part("Prozessor")]).toEqual([{}, false]);
    await click(tile("Grafik") ?? tile("Arbeitsspeicher"));
    expect(blocks()).toHaveLength(1);
    await press("Fertig");
    await pause(400);
    expect(blocks()).toHaveLength(1);
  });
  it("is empty when the first part is taken back and the editor closes", async () => {
    await bare();
    await click(tile("Prozessor"));
    await press("Rückgängig");
    await escape();
    await pause(400);
    expect([closed.mock.calls.length, own().config, toasts()]).toEqual([1, {}, []]);
  });
  it("starts anew with nothing, too, and the way back leads to what was there", async () => {
    await bare();
    await click(tile("Prozessor"));
    await area("Vorlagen");
    await press("Leer anfangen");
    expect(own().config).toEqual({});
    await back();
    expect(labels()).toEqual(["Prozessor"]);
  });
  it("keeps the arrangement chosen for it while it is empty", async () => {
    await bare();
    await click(tile("Prozessor"));
    await press("Ganzes Widget einstellen");
    await click(getByRole("radio", "Untereinander"));
    await press("Zurück zur Auswahl");
    await key(part("Prozessor"), "Delete");
    await click(tile("Prozessor"));
    expect(own().config.custom!.layout).toBe("column");
  });
  it("stays as it is when nothing is chosen, without a word", async () => {
    await bare();
    await press("Fertig");
    await pause(400);
    expect([closed.mock.calls.length, own().config, toasts()]).toEqual([1, {}, []]);
  });
});

describe("ready-made widgets", () => {
  it("fill a widget nobody changed yet at once and name it", async () => {
    await open(sampleCustom(), { title: "" });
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
    // The one above the widget; a picture of a ready-made one has a button of that name, too.
    await click(getByRole("button", "Zurück", document.querySelector(".we-trial")!));
    expect(part("Upload")).toBeFalsy();
    await click(getByRole("button", "Vorlage „Internet“"));
    await press("Übernehmen");
    expect(labels()).toEqual(["Download", "Upload", "Ping"]);
    expect(own().config.title).toBe("Kiste");
    await back();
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
  let read = 0;
  const load = async (data: unknown) => { fakeDeck.actions.run.mockImplementation(async (method) => (method === "json.import" ? { file: ++read, data: structuredClone(data) } : undefined)); await area("Vorlagen"); await press("Aus Datei laden"); };
  it("show what they read and do before anything is loaded; what they switch asks from then on", async () => {
    await open();
    await load(file);
    const page = () => document.body.textContent!;
    expect(page()).toContain("Widget „Wohnzimmer“ importieren?");
    for (const text of ["Home Assistant: light.living_room", "Home Assistant schalten: light.living_room (fragt beim ersten Mal)", "PC-Aktion: Herunterfahren (fragt beim ersten Mal)", "Shortcut fehlt auf diesem PC, der Knopf tut nichts."]) expect(page()).toContain(text);
    expect(ids()).toEqual(["cpu", "ping", "mute"]);
    // A double tap cannot load it: the button arms after a moment.
    await press("Laden");
    expect(ids()).toEqual(["cpu", "ping", "mute"]);
    await pause(950);
    await press("Laden");
    expect(labels()).toEqual(["Licht", "Aus"]);
    expect(blocks()[0].action).toEqual({ kind: "ha", entity: "light.living_room", confirm: true, imported: true });
  });
  it("say nothing about asking where nothing asks: what does no harm, and what the person has already", async () => {
    await open({ layout: "row", blocks: [cpu, { id: "own", type: "button", label: "Tisch", action: { kind: "ha", entity: "light.desk" } }] });
    await load({ name: "Demo", custom: { layout: "row", blocks: [{ id: "a", type: "button", label: "Leiser", action: { kind: "deck", action: "mediaNext" } }, { id: "b", type: "button", label: "Licht", action: { kind: "ha", entity: "light.desk" } }, { id: "c", type: "button", label: "Reden", action: { kind: "deck", action: "discordDeafen" } }] } });
    const lines = [...document.querySelectorAll(".import-preview ul:last-of-type li")].map((li) => [li.querySelector("strong")!.textContent, !!li.querySelector("small")]);
    expect(lines).toEqual([["Knopf „Leiser“ · tippen", false], ["Knopf „Licht“ · tippen", false], ["Knopf „Reden“ · tippen", true]]);
    await pause(950);
    await press("Laden");
    expect(blocks().map((b) => b.action?.imported)).toEqual([true, undefined, true]);
  });
  /** How often the editor was done with a file, always the one read last here. */
  const done = () => { const { calls } = fakeDeck.actions.fileDone.mock; for (const args of calls) expect(args).toEqual([read]); return calls.length; };
  it("are done when nothing of them was taken over: cancelled, refused, or the editor went meanwhile", async () => {
    await open();
    await load(file);
    expect(done()).toBe(0);
    await press("Abbrechen");
    expect(done()).toBe(1);
    fakeDeck.actions.fileDone.mockClear();
    await load({ name: "", custom: {} });
    expect(done()).toBe(1);
    fakeDeck.actions.fileDone.mockClear();
    await load(file);
    cleanup();
    expect(done()).toBe(1);
  });
  it("and when the profile does not take the widget, or once it holds it, not before", async () => {
    await open();
    await load(file);
    await pause(950);
    fakeDeck.actions.update.mockImplementationOnce(() => undefined);
    await press("Laden");
    expect([ids(), done()]).toEqual([["cpu", "ping", "mute"], 1]);
    fakeDeck.actions.fileDone.mockClear();
    await load(file);
    await pause(950);
    expect(done()).toBe(0);
    await press("Laden");
    expect([labels(), done()]).toEqual([["Licht", "Aus"], 1]);
    expect(fakeDeck.actions.fileDone.mock.invocationCallOrder[0]).toBeGreaterThan(fakeDeck.actions.update.mock.invocationCallOrder.at(-1)!);
    cleanup();
    expect(done()).toBe(1);
  });
  it("with something dangerous are refused with the reason", async () => {
    await open();
    await load({ name: "Bank", custom: { layout: "row", blocks: [{ id: "x", type: "button", label: "Konto", action: { kind: "url", url: "https://bank.example.com@example.org/login" } }] } });
    expect(message()).toBe("Eine Webadresse der Vorlage enthält einen Namen oder ein Passwort vor dem Host. Sie wird nicht geladen.");
    expect(document.body.textContent).not.toContain("importieren?");
  });
  it("hold web addresses without query, fragment and sign-in data, and it says so before and after", async () => {
    await open({ layout: "row", blocks: [{ id: "b1", type: "button", label: "Status", action: { kind: "url", url: "https://user:pw@example.com/status?token=abc#top" } }] });
    await press("Ganzes Widget einstellen");
    expect(document.querySelector(".we-body")!.textContent).toContain("In der Datei werden Webadressen gekürzt (betrifft 1)");
    fakeDeck.actions.run.mockResolvedValue(true);
    await press("Als Datei sichern");
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("json.export", { kind: "widget", name: "Mein PC", data: { name: "Mein PC", custom: { layout: "row", blocks: [{ id: "b1", type: "button", label: "Status", action: { kind: "url", url: "https://example.com/status" } }] } } });
    expect(message()).toContain("Webadressen gekürzt: 1");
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
  it("with content before is never saved empty: until something is in it, the one before stays", async () => {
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
    expect([ids(), state()]).toEqual([["ping"], null]);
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
    "with the whole widget open": () => press("Ganzes Widget einstellen"),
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

/* ---------- what the review of the first version found ---------- */
const keyboard = () => { document.documentElement.setAttribute("data-ring", ""); }, focused = () => document.activeElement as HTMLElement | null;
const spot = (type: string, x: number, y: number, on: EventTarget = window) => act(async () => { on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, pointerType: "mouse", clientX: x, clientY: y })); });
/** With the mouse from one thing to a place in the window. */
async function drag(from: Element, x: number, y: number) {
  await spot("pointerdown", 100, 300, from);
  await spot("pointermove", 120, 300);
  await spot("pointermove", x, y);
  await pause(120);
  const held = { foot: foot(), guest: !!document.querySelector("[data-guest]"), bin: !!document.querySelector(".we-bin") };
  await spot("pointerup", x, y);
  await pause(60);
  return held;
}
const hidden: Block = { ...ping, id: "away", label: "Leise", source: { kind: "sensor", id: "windows/cpu/load" }, rules: [{ op: "<", value: "99", hide: true }] };

describe("dragging inside the editor", () => {
  const four = (): CustomWidget => ({ layout: "row", blocks: structuredClone([cpu, hidden, ping, mute]) }), hits = () => document.querySelector(".we-hits")!;
  it("from the shelf puts it where the place opened, counted with the parts that do not show now", async () => {
    await open(four());
    await area("Internet");
    const held = await drag(tile("Upload"), 815, 250);
    expect(held).toMatchObject({ foot: "Loslassen legt es hier ab.", guest: true, bin: false });
    expect(labels()).toEqual(["Prozessor", "Leise", "Upload", "Ping", "Mikro stumm"]);
  });
  it("sorts a part", async () => {
    await open(four());
    await spot("pointerdown", 750, 250, hits());
    await spot("pointermove", 760, 250);
    await spot("pointermove", 1010, 250);
    await pause(120);
    await spot("pointerup", 1010, 250);
    await pause(60);
    expect(ids()).toEqual(["away", "ping", "mute", "cpu"]);
  });
  it("onto the bin removes a part; anywhere else beside the widget changes nothing", async () => {
    await open(four());
    const carry = async (x: number, y: number) => { await spot("pointerdown", 750, 250, hits()); await spot("pointermove", 760, 250); await spot("pointermove", x, y); await pause(120); await spot("pointerup", x, y); await pause(60); };
    await carry(300, 300);
    expect(ids()).toEqual(["cpu", "away", "ping", "mute"]);
    await carry(300, 660);
    expect(ids()).toEqual(["away", "ping", "mute"]);
    expect(message()).toBe("„Prozessor“ entfernt.");
  });
  it("keeps a finger from scrolling the list only while something is in the hand", async () => {
    await open();
    await area("Internet");
    const scrolls = async () => { const event = new Event("touchmove", { bubbles: true, cancelable: true }); await act(async () => { tile("Upload").dispatchEvent(event); }); return !event.defaultPrevented; };
    expect(await scrolls()).toBe(true);
    await spot("pointerdown", 100, 300, tile("Upload"));
    await spot("pointermove", 120, 300);
    expect(await scrolls()).toBe(false);
    await spot("pointerup", 120, 300);
    await pause(60);
    expect(await scrolls()).toBe(true);
  });
});

describe("what a part can do", () => {
  it.each(["Zahl", "Ring", "Balken", "Verlauf"])("a tap and a long press chosen here work on the card, as %s", async (look) => {
    await open({ layout: "row", blocks: structuredClone([cpu, ping]) });
    await click(part("Prozessor"));
    if (look !== "Ring") await click(getByRole("radio", look));
    await more();
    await click(getByRole("button", /^Etwas anderes tun/));
    await click(tile("Nächste Ansicht"));
    expect(block("cpu").action).toEqual({ kind: "deck", action: "nextView" });
    const custom = own().config.custom!;
    cleanup();
    fakeDeck.actions.run.mockClear();
    await render(<CustomWidgetView custom={custom} />);
    await click(getByRole("button", /^Prozessor/));
    expect(fakeDeck.actions.run.mock.calls.map(([method, step]) => [method, (step as { type: string; target: string }).type, (step as { target: string }).target])).toEqual([["shortcut.run", "view", "next"]]);
  });
  const every = (at = 0) => allByRole("switch").filter((s) => s.getAttribute("aria-label") === "Jedes Mal fragen")[at] as HTMLInputElement | undefined, line = (at = 0) => every(at)!.closest("label")!.querySelector("small")!.textContent;
  it("starts at once, and asks every time only where the person wants that, for a tap and for a long press", async () => {
    await open({ layout: "row", blocks: [{ id: "off", type: "button", label: "Aus", action: { kind: "power", action: "shutdown" }, longAction: { kind: "power", action: "restart" } }, ping] });
    await click(part("Aus"));
    await more();
    expect([every(0)!.checked, line(0), every(1)!.checked, line(1)]).toEqual([false, "Startet sofort.", false, "Startet sofort."]);
    await click(every(0)!);
    expect(block("off").action).toEqual({ kind: "power", action: "shutdown", confirm: true });
    expect(block("off").longAction).toEqual({ kind: "power", action: "restart" });
    expect(line(0)).toBe("Zeigt vor jedem Start, was gleich passiert.");
    await click(every(1)!);
    await click(every(0)!);
    expect([block("off").action, block("off").longAction]).toEqual([{ kind: "power", action: "shutdown" }, { kind: "power", action: "restart", confirm: true }]);
  });
  it("says calmly that it came from a file, and the switch changes nothing about that", async () => {
    await open({ layout: "row", blocks: [{ id: "lamp", type: "button", label: "Lampe", action: { kind: "ha", entity: "light.desk", confirm: true, imported: true } }, { id: "next", type: "button", label: "Weiter", action: { kind: "deck", action: "mediaNext", confirm: true, imported: true } }] });
    await click(part("Lampe"));
    await more();
    expect([every()!.checked, line()]).toEqual([false, "Aus einer Datei: fragt nur beim ersten Start."]);
    await click(every()!);
    expect(block("lamp").action).toEqual({ kind: "ha", entity: "light.desk", confirm: true, imported: "always" });
    await click(every()!);
    expect(block("lamp").action).toEqual({ kind: "ha", entity: "light.desk", confirm: true, imported: true });
    await press("Zurück zur Auswahl");
    await click(part("Weiter"));
    await more();
    expect(line()).toBe("Startet sofort.");
  });
  it("keeps the switch when it does something else from now on; where it came from goes with the old action", async () => {
    await open({ layout: "row", blocks: [{ id: "off", type: "button", label: "Aus", action: { kind: "power", action: "restart", confirm: true } }, { id: "lamp", type: "button", label: "Lampe", action: { kind: "ha", entity: "light.desk", confirm: true, imported: true } }] });
    for (const name of ["Aus", "Lampe"]) {
      await click(part(name));
      await click(getByRole("button", /^Etwas anderes tun/));
      await click(tile("Sperren"));
      await press("Zurück zur Auswahl");
    }
    expect(blocks().map((b) => b.action)).toEqual([{ kind: "power", action: "lock", confirm: true }, { kind: "power", action: "lock" }]);
  });
  it("offers no switch where there is nothing to ask about: no action, and a shortcut has its own", async () => {
    await open({ layout: "row", blocks: [cpu, { id: "s", type: "button", label: "Chat", action: { kind: "shortcut", id: "gone" } }] });
    await click(part("Prozessor"));
    await more();
    expect(every()).toBeUndefined();
    await press("Zurück zur Auswahl");
    await click(part("Chat"));
    await more();
    expect(every()).toBeUndefined();
  });
  it("its warning can be set while there is no value, and stays the usual switch", async () => {
    await open({ layout: "row", blocks: [{ id: "fps", type: "value", label: "FPS", source: { kind: "game", field: "fps" }, rules: [{ op: ">", value: "90", color: "#ff9b8f" }] }, ping] });
    await click(part("FPS"));
    expect(getByRole("switch", "Rot, wenn es zu viel wird")).toBeTruthy();
    expect(document.querySelector(".we-body")!.textContent).not.toContain("Eigene Regeln");
  });
  it("shows no curve that nobody measured", async () => {
    await open();
    await click(part("Prozessor"));
    expect(document.querySelector(".we-mini-graph")!.querySelector(".net-graph")).toBeNull();
  });
  it("goes to the left and right where the parts stand beside each other", async () => {
    await open();
    await click(part("Ping"));
    expect(getByRole("button", "Weiter nach vorn").querySelector(".lucide-arrow-left")).not.toBeNull();
    expect(getByRole("button", "Weiter nach hinten").querySelector(".lucide-arrow-right")).not.toBeNull();
  });
  it("on the shelf for another value the tiles add nothing, and say so", async () => {
    await open();
    await click(part("Prozessor"));
    await more();
    await click(getByRole("button", /^Anderer Wert: Prozessor/));
    const names = allByRole("button").filter((b) => b.dataset.tile).map(nameOf);
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => name.includes("hinzufügen"))).toEqual([]);
    expect(document.querySelector(".we-tile-plus")).toBeNull();
  });
});

describe("on, off and who speaks", () => {
  it("stand in words on every tile and on the card, never as 1 or 0", async () => {
    await open();
    for (const name of ["Musik", "Zeit"]) {
      await area(name);
      for (const b of allByRole("button").filter((b) => /^(audio:micMuted|media:playing|state:dnd|discord:(muted|speaking))$/.test(b.dataset.tile ?? ""))) expect(b.querySelector("small")!.textContent, nameOf(b)).not.toMatch(/^\d/);
    }
    await area("Zeit");
    await click(tile("Nicht stören"));
    expect([labels(), toasts(), message(), said()]).toEqual([["Prozessor", "Ping", "Mikro stumm", "Nicht stören"], [], null, "„Nicht stören“ hinzugefügt, Platz 4 von 4"]);
    const added = blocks().at(-1)!;
    expect([isOnOffSource(added.source), added.word]).toEqual([true, true]);
    expect(document.querySelector(`.we-card [data-block="${added.id}"] .cw-number`)!.textContent).toBe("Aus");
    await click(part("Nicht stören"));
    expect(allByRole("radio").map(nameOf)).not.toContain("Ring");
  });
  it("made before, keep their number until the person wants the word", async () => {
    const old: Block = { id: "dnd", type: "value", label: "Ruhe", source: { kind: "deck", field: "dnd" } };
    await open({ layout: "row", blocks: [old, ping] });
    expect(document.querySelector('.we-card [data-block="dnd"] .cw-number')!.textContent).toBe("0");
    await click(part("Ruhe"));
    await click(getByRole("switch", "In Worten"));
    expect(block("dnd")).toEqual({ ...old, word: true });
  });
});

describe("a wrong entry", () => {
  const url: Block = { id: "url", type: "button", label: "Seite", action: { kind: "url", url: "https://example.com" } };
  it("in the address of a button is said at the field, and the old one comes back", async () => {
    await open({ layout: "row", blocks: [url, ping] });
    await click(part("Seite"));
    await focus(field("Adresse"));
    await type(field("Adresse"), "kein ort");
    await pause();
    expect(field("Adresse").getAttribute("aria-invalid")).toBe("true");
    expect(getByRole("alert").textContent).toContain("keine Webadresse");
    await blur(field("Adresse"));
    expect(field("Adresse").value).toBe("https://example.com");
    expect(field("Adresse").getAttribute("aria-invalid")).toBeNull();
    expect(document.querySelector(".we-field [role=status]")!.textContent).toBe("Nicht übernommen. Es gilt weiter: https://example.com");
    expect(block("url")).toEqual(url);
    await type(field("Adresse"), "example.org/a");
    await pause();
    expect(block("url").action).toEqual({ kind: "url", url: "https://example.org/a" });
  });
  it("as the end of a ring too", async () => {
    await open();
    await click(part("Prozessor"));
    await more();
    await type(field("Voll bei"), "viel");
    await pause();
    expect(getByRole("alert").textContent).toBe("Das ist keine Zahl.");
    expect(block("cpu").max).toBe(100);
  });
});

describe("a message", () => {
  it("is the only one, and goes with the next change, so its way back is never a dead one", async () => {
    await open();
    await key(part("Ping"), "Delete");
    expect(message()).toBe("„Ping“ entfernt.");
    await area("Internet");
    await click(tile("Upload"));
    expect(message()).toBeNull();
    await key(part("Mikro stumm"), "Delete");
    await key(part("Upload"), "Delete");
    expect(document.querySelectorAll(".we-notice")).toHaveLength(1);
    expect(message()).toBe("„Upload“ entfernt.");
    expect(toasts()).toEqual([]);
  });
  it("leaves a name alone that was typed after the change", async () => {
    await open();
    await key(part("Ping"), "Delete");
    await focus(field("Name des Widgets"));
    await type(field("Name des Widgets"), "Neuer Name");
    await press("Fertig");
    expect(own().config.title).toBe("Neuer Name");
    expect(toasts()).toEqual([]);
  });
  it("goes along when the editor closes, and leads back from there; only the last one", async () => {
    await open();
    await key(part("Mikro stumm"), "Delete");
    await key(part("Ping"), "Delete");
    await press("Fertig");
    expect(toasts()).toEqual(["„Ping“ entfernt."]);
    const [, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    fakeDeck.actions.update((p) => { p.layouts.standard[0].widgets[0].config.title = "Neu"; });
    await act(async () => { action!.run(); });
    await pause(20);
    expect([ids(), own().config.title]).toEqual([["cpu", "ping"], "Neu"]);
    // Tapped again after something else came in between: it says so instead of doing nothing.
    fakeDeck.actions.update((p) => { p.layouts.standard[0].widgets[0].config.custom!.blocks[0].label = "Herz"; });
    await act(async () => { action!.run(); });
    await pause(20);
    expect([ids(), toasts().at(-1)]).toEqual([["cpu", "ping"], "Das Widget wurde seitdem schon wieder geändert."]);
  });
  it("about the only part leads back too", async () => {
    await open({ layout: "row", blocks: [ping] });
    await key(part("Ping"), "Delete");
    await back();
    expect(part("Ping")).toBeTruthy();
  });
});

describe("what the head says", () => {
  it("is nothing before a change, then whether it is saved", async () => {
    await open();
    expect(state()).toBeNull();
    await area("Internet");
    await click(tile("Upload"));
    expect(state()).toBe("Gespeichert");
    await act(async () => { fakeDeck.setSaving("Nicht gespeichert"); });
    expect(state()).toBe("Nicht gespeichert");
  });
  it("is nothing while the widget is empty, because that is never saved", async () => {
    await open({ layout: "row", blocks: [ping] });
    await click(part("Ping"));
    await press("Teil kopieren");
    expect(state()).toBe("Gespeichert");
    for (let i = 0; i < 2; i++) await key(document.querySelector("[data-part]")!, "Delete");
    expect(part("Ping")).toBeFalsy();
    expect(state()).toBeNull();
  });
  it("and what is announced wait until the profile took the change", async () => {
    await open();
    await area("Internet");
    fakeDeck.actions.update.mockImplementationOnce(() => { fakeDeck.actions.toast("Das Profil wäre größer als 2 MB"); });
    await click(tile("Upload"));
    expect([blocks().length, state(), said()]).toEqual([3, null, ""]);
    await click(tile("Upload"));
    expect([blocks().length, state()]).toEqual([4, "Gespeichert"]);
    expect(said()).toBe("„Upload“ hinzugefügt, Platz 4 von 4");
  });
});

describe("a ready-made widget that only shows itself", () => {
  const show = async () => { await open(three(), { title: "Kiste" }); await area("Vorlagen"); await click(getByRole("button", "Vorlage „Internet“")); };
  it("is taken with „Fertig“, with a way back in the message", async () => {
    await show();
    await press("Fertig");
    expect([closed.mock.calls.length, labels(), toasts()]).toEqual([1, ["Download", "Upload", "Ping"], ["Vorlage „Internet“ übernommen"]]);
    await act(async () => { fakeDeck.actions.toast.mock.calls.at(-1)![1]!.run(); });
    expect(ids()).toEqual(["cpu", "ping", "mute"]);
  });
  it("is taken by whoever goes on with it: what is seen counts", async () => {
    await show();
    await area("Zeit");
    await click(tile("Uhrzeit"));
    expect(labels()).toEqual(["Download", "Upload", "Ping", "Uhrzeit"]);
    await press("Rückgängig");
    expect(labels()).toEqual(["Download", "Upload", "Ping"]);
    await press("Rückgängig");
    expect(ids()).toEqual(["cpu", "ping", "mute"]);
  });
  it("is taken once by something dropped on it: two steps, not three", async () => {
    await show();
    const steps = fakeDeck.history.past.length;
    await area("Zeit");
    await drag(tile("Uhrzeit"), 715, 250);
    expect(labels()).toEqual(["Uhrzeit", "Download", "Upload", "Ping"]);
    expect(fakeDeck.history.past.length).toBe(steps + 2);
  });
  it("opens the part that is tapped", async () => {
    await show();
    await click(part("Upload"));
    expect(field("Name des Teils").value).toBe("Upload");
    expect(labels()).toEqual(["Download", "Upload", "Ping"]);
  });
  it("is left with Escape and with „Zurück“", async () => {
    await show();
    await key(document.querySelector(".we-layer")!, "Escape");
    expect(part("Ping")).toBeTruthy();
    expect(part("Upload")).toBeFalsy();
    await press("Fertig");
    expect(ids()).toEqual(["cpu", "ping", "mute"]);
  });
});

describe("with the keyboard", () => {
  it("the focus goes to where it goes on", async () => {
    await open();
    keyboard();
    await area("Vorlagen");
    await press("Leer anfangen");
    await pause(20);
    expect(focused()?.dataset.tile).toBeTruthy();
    await area("Vorlagen");
    await click(getByRole("button", "Vorlage „Internet“"));
    await pause(20);
    expect(focused()?.dataset.part).toBe(blocks()[0].id);
    await click(part("Upload"));
    await more();
    await click(getByRole("button", /^Anderer Wert: Upload/));
    await click(tile("Ping"));
    await pause(20);
    expect(nameOf(focused()!)).toBe("Anderer Wert: Ping");
    expect(focused()!.closest("details")!.open).toBe(true);
    await focus(field("Name des Teils"));
    await key(field("Name des Teils"), "Enter");
    expect(focused()).toBe(field("Name des Teils"));
  });
  it("Ctrl+Z counts for the widget in a search that has nothing to take back, not in one that is being typed", async () => {
    await open({ layout: "row", blocks: [ping] });
    keyboard();
    const search_ = () => document.querySelector<HTMLInputElement>(".we-search input")!;
    await key(part("Ping"), "Delete");
    await pause(20);
    expect(focused()).toBe(search_());
    await ctrl("z", search_());
    expect(part("Ping")).toBeTruthy();
    await search("upload");
    await ctrl("z", search_());
    expect(blocks()).toHaveLength(1);
    await key(search_(), "Enter");
    await settle();
    expect(blocks()).toHaveLength(2);
    await ctrl("z", search_());
    expect(blocks()).toHaveLength(1);
  });
  it("Ctrl+Z right after opening takes back nothing from before", async () => {
    await open(three(), { before: 2 });
    await ctrl("z");
    expect(fakeDeck.profile.layouts.standard[0].name).toBe("Seite 2");
  });
  it("Escape in a name takes back what was typed and stays there; the next one goes a step back", async () => {
    await open();
    const name = () => field("Name des Widgets");
    await focus(name());
    await type(name(), "Falsch");
    await pause();
    expect(own().config.title).toBe("Falsch");
    await key(name(), "Escape");
    expect([name().value, own().config.title, closed.mock.calls.length]).toEqual(["Mein PC", "Mein PC", 0]);
    await key(name(), "Escape");
    expect(closed).toHaveBeenCalledTimes(1);
  });
});

it("an empty widget keeps the arrangement chosen for it", async () => {
  await open();
  await area("Vorlagen");
  await press("Leer anfangen");
  await press("Ganzes Widget einstellen");
  await click(getByRole("radio", "Raster"));
  expect(getByRole("radio", "Raster").getAttribute("aria-checked")).toBe("true");
  await press("Zurück zur Auswahl");
  await area("Internet");
  await click(tile("Upload"));
  expect(own().config.custom).toMatchObject({ layout: "grid", columns: 2, blocks: [{ label: "Upload" }] });
});
it("the same widget is kept as a template once", async () => {
  await open();
  await press("Ganzes Widget einstellen");
  await press("Als Vorlage merken");
  await press("Als Vorlage merken");
  expect(fakeDeck.profile.settings.widgetTemplates).toHaveLength(1);
  expect(message()).toBe("Das ist schon deine Vorlage „Mein PC“.");
});
it("a search without a hit has no heading for what it found", async () => {
  await open();
  await search("xyzzyq");
  expect([...document.querySelectorAll(".we-list h3")].map((h) => h.textContent)).toEqual([]);
});
it("parts that rules hide all at once can be opened", async () => {
  await open({ layout: "row", blocks: [hidden] });
  expect(document.querySelector(".we-hidden")!.textContent).toBe("Gerade ausgeblendet:Leise");
  await click(part("Leise"));
  expect(field("Name des Teils").value).toBe("Leise");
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

/* ---------- what the second review found ---------- */
const colour = async (label: string, ...values: string[]) => { for (const value of values) await type(document.querySelector(`input[type="color"][aria-label="${label}"]`)!, value); };
const many = (n: number) => Array.from({ length: n }, (_, i) => `#11${(16 + i).toString(16)}33`);
const headUndo = () => getByRole("button", "Rückgängig", document.querySelector(".we-head")!) as HTMLButtonElement;

describe("a colour chosen in the picker", () => {
  it("is one step however far the pointer goes, and everything before it can still be taken back", async () => {
    await open();
    await area("Internet");
    await click(tile("Upload"));
    await click(part("Prozessor"));
    await more();
    const steps = fakeDeck.history.past.length;
    await colour("Eigene Farbe", ...many(40));
    // It shows at once; the profile hears of it after a pause.
    expect(document.querySelector<HTMLInputElement>('input[aria-label="Eigene Farbe"]')!.value).toBe("#113733");
    expect(fakeDeck.history.past.length).toBe(steps);
    await pause();
    expect([block("cpu").color, fakeDeck.history.past.length]).toEqual(["#113733", steps + 1]);
    while (!headUndo().disabled) await click(headUndo());
    expect([block("cpu"), labels()]).toEqual([cpu, ["Prozessor", "Ping", "Mikro stumm"]]);
  });
  it("taken back before its pause is over does not come again", async () => {
    await open();
    await click(part("Prozessor"));
    await more();
    await colour("Eigene Farbe", "#114433");
    await ctrl("z");
    await pause();
    expect(block("cpu")).toEqual(cpu);
  });
  it("of a rule too, and it is not lost when the editor closes right after", async () => {
    const rules = [{ op: "<" as const, value: "5", color: "#445566" }];
    await open({ layout: "row", blocks: [{ ...cpu, rules }, ping] });
    await click(part("Prozessor"));
    const steps = fakeDeck.history.past.length;
    await colour("Farbe", ...many(10));
    await press("Fertig");
    expect([block("cpu").rules, fakeDeck.history.past.length]).toEqual([[{ ...rules[0], color: "#111933" }], steps + 1]);
  });
});

describe("a number typed slowly", () => {
  const slow = async (name: string, ...texts: string[]) => { await focus(field(name)); for (const text of texts) { await type(field(name), text); await pause(); } };
  it("keeps its comma while it is typed, and shows with the comma of the language", async () => {
    await open();
    await click(part("Prozessor"));
    await more();
    await slow("Voll bei", "2", "2,");
    expect(field("Voll bei").value).toBe("2,");
    await slow("Voll bei", "2,5");
    expect(block("cpu").max).toBe(2.5);
    await blur(field("Voll bei"));
    expect(field("Voll bei").value).toBe("2,5");
    cleanup();
    setLanguage("en");
    await open({ layout: "row", blocks: [{ ...cpu, max: 50.5 }, ping] });
    await click(part("Prozessor"));
    await more();
    expect(field("Full at").value).toBe("50.5");
  });
  it("so does a unit with a space in it", async () => {
    await open();
    await click(part("Ping"));
    await more();
    const unit = () => [...document.querySelectorAll(".we-field")].find((f) => f.textContent!.startsWith("Einheit"))!.querySelector("input")!;
    await focus(unit());
    await type(unit(), "pro ");
    await pause();
    expect(unit().value).toBe("pro ");
    await type(unit(), "pro s");
    await pause();
    expect(block("ping").unit).toBe("pro s");
  });
});

describe("a place on the widget", () => {
  const show = async () => { await open(three(), { title: "Kiste" }); await area("Vorlagen"); await click(getByRole("button", "Vorlage „Internet“")); };
  it("counts among the parts that show, also while a ready-made one is only tried", async () => {
    await show();
    await area("Zeit");
    await drag(tile("Uhrzeit"), 1015, 250);
    expect(labels()).toEqual(["Download", "Upload", "Ping", "Uhrzeit"]);
    cleanup();
    await show();
    await area("Zeit");
    await drag(tile("Uhrzeit"), 815, 250);
    expect(labels()).toEqual(["Download", "Uhrzeit", "Upload", "Ping"]);
  });
  it("is kept while the web address for it is typed", async () => {
    await open();
    await area("Knöpfe");
    await drag(tile("Webseite öffnen"), 705, 250);
    await type(document.querySelector(".we-form input")!, "example.com");
    await act(async () => { document.querySelector("form")!.requestSubmit(); });
    await settle();
    expect(labels()).toEqual(["Example", "Prozessor", "Ping", "Mikro stumm"]);
  });
});

describe("a switch", () => {
  const lamp: Block = { id: "lamp", type: "toggle", label: "Lampe", source: { kind: "ha", entity: "light.demo" }, action: { kind: "ha", entity: "light.demo" } };
  it("can run anything and goes on showing its own state", async () => {
    await open({ layout: "row", blocks: [lamp, ping] });
    await click(part("Lampe"));
    await click(getByRole("button", /^Etwas anderes tun/));
    await click(tile("Nächste Ansicht"));
    expect(block("lamp")).toEqual({ ...lamp, action: { kind: "deck", action: "nextView" } });
  });
  it("becomes a button and back only where that is chosen", async () => {
    await open({ layout: "row", blocks: [lamp, mute] });
    await click(part("Lampe"));
    await more();
    await click(getByRole("radio", "Knopf"));
    expect(block("lamp")).toEqual({ id: "lamp", type: "button", label: "Lampe", sign: "light", action: lamp.action });
    await click(getByRole("radio", "Schalter"));
    expect(block("lamp")).toEqual(lamp);
    await press("Zurück zur Auswahl");
    await click(part("Mikro stumm"));
    await more();
    await click(getByRole("radio", "Schalter"));
    expect(block("mute")).toEqual({ id: "mute", type: "toggle", label: "Mikro stumm", source: { kind: "audio", field: "micMuted" }, action: mute.action });
  });
  it("says its state in the opened part with the word of its tile, never 0 or 1", async () => {
    const quiet: Block = { id: "dnd", type: "toggle", label: "Nicht stören", source: { kind: "deck", field: "dnd" }, action: { kind: "deck", action: "dnd" } };
    await open({ layout: "row", blocks: [quiet, { id: "mic", type: "value", label: "Mikro", source: { kind: "audio", field: "micMuted" } }] });
    await click(part("Nicht stören"));
    await more();
    expect(getByRole("button", /^Anderer Wert: Nicht stören/).querySelector("small")!.textContent).toBe("Aus");
  });
});

describe("a state on a button or inside a text", () => {
  const quiet = { kind: "deck", field: "dnd" } as const, card = (id: string) => document.querySelector(`.we-card [data-block="${id}"]`)!.textContent;
  const choose = async () => { await area("Zeit"); await click(tile("Nicht stören")); };
  it("is a word on the card as well, never 0 or 1", async () => {
    await open({ layout: "row", blocks: [mute, { id: "text", type: "text", text: "Ruhe {wert}" }] });
    await click(part("Mikro stumm"));
    await more();
    await click(getByRole("button", /^Anderer Wert: Nichts/));
    await choose();
    expect([block("mute"), card("mute")]).toEqual([{ ...mute, source: quiet, word: true }, "Mikro stummAus"]);
    await press("Zurück zur Auswahl");
    await click(part("Ruhe"));
    await press("Wert einsetzen");
    await choose();
    expect([block("text"), card("text")]).toEqual([{ id: "text", type: "text", text: "Ruhe {wert}", source: quiet, word: true }, "Ruhe Aus"]);
    // A number in its place is a number again.
    await click(getByRole("button", /^Anderer Wert: Nicht stören/));
    await click(getByRole("radio", "Internet"));
    await click(tile("Ping"));
    expect(block("text")).not.toHaveProperty("word");
  });
  it("made before, keeps its number until the person wants the word", async () => {
    await open({ layout: "row", blocks: [{ ...mute, source: quiet }, { id: "text", type: "text", text: "Ruhe {wert}", source: quiet }] });
    expect([card("mute"), card("text")]).toEqual(["Mikro stumm0", "Ruhe 0"]);
    await click(part("Mikro stumm"));
    await more();
    await click(getByRole("switch", "In Worten"));
    await press("Zurück zur Auswahl");
    await click(part("Ruhe"));
    await click(getByRole("switch", "In Worten"));
    expect([card("mute"), card("text")]).toEqual(["Mikro stummAus", "Ruhe Aus"]);
  });
});

describe("the second tap of a double tap on what opened the editor", () => {
  /** As a finger does it: `trusted`, unlike everything a page makes up itself. */
  const tap = (x: number, y: number, on: EventTarget) => act(async () => {
    for (const kind of ["pointerdown", "pointerup"]) { const event = new PointerEvent(kind, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, pointerType: "touch", clientX: x, clientY: y }); Object.defineProperty(event, "isTrusted", { value: true }); on.dispatchEvent(event); }
    on.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 1 }));
  });
  // A clock of its own: on a busy PC opening the editor alone takes longer than the moment that is meant here.
  beforeEach(() => { vi.useFakeTimers({ toFake: ["performance", "setTimeout", "clearTimeout"] }); });
  afterEach(() => { vi.useRealTimers(); });
  it("adds nothing; a moment later the same place works", async () => {
    await tap(300, 200, document.body);
    await open();
    await area("Internet");
    await tap(306, 195, tile("Upload"));
    expect(ids()).toEqual(["cpu", "ping", "mute"]);
    // Elsewhere it counts at once.
    await tap(300, 420, tile("Download"));
    expect(labels().at(-1)).toBe("Download");
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    await tap(306, 195, tile("Upload"));
    expect(labels().at(-1)).toBe("Upload");
  });
});

it("no two tiles of an area look the same and do different things", async () => {
  await open();
  await area("Knöpfe");
  const names = allByRole("button").filter((b) => b.dataset.tile).map((b) => b.querySelector(".we-tile-name")!.textContent);
  expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  expect(names).toEqual(expect.arrayContaining(["Mikro stumm", "Nicht stören"]));
  // A button that does something else stays a button.
  await click(part("Mikro stumm"));
  await click(getByRole("button", /^Etwas anderes tun/));
  await click(tile("Nicht stören"));
  expect(block("mute")).toEqual({ id: "mute", type: "button", label: "Nicht stören", sign: "bellOff", action: { kind: "deck", action: "dnd" } });
});

describe("a widget that is replaced", () => {
  const show = async () => { await open(three(), { title: "Kiste" }); await area("Vorlagen"); await click(getByRole("button", "Vorlage „Internet“")); };
  const mine = ["cpu", "ping", "mute"];
  it("says so when a tile takes over the ready-made one, and one tap leads all the way back", async () => {
    await show();
    // It is true before the tap as well.
    expect(foot()).toBe("Es gilt, sobald du weitermachst. „Zurück“ lässt alles, wie es war.");
    await area("Zeit");
    await click(tile("Uhrzeit"));
    expect(message()).toBe("Vorlage „Internet“ übernommen, „Uhrzeit“ hinzugefügt.");
    await back();
    expect([ids(), own().config.title]).toEqual([mine, "Kiste"]);
  });
  it("says so when a part of the ready-made one is dragged, moved or removed", async () => {
    await show();
    await spot("pointerdown", 750, 250, document.querySelector(".we-hits")!);
    await spot("pointermove", 760, 250);
    await spot("pointermove", 1010, 250);
    await pause(120);
    await spot("pointerup", 1010, 250);
    await pause(60);
    expect([labels(), message()]).toEqual([["Upload", "Ping", "Download"], "Vorlage „Internet“ übernommen"]);
    await back();
    expect(ids()).toEqual(mine);
    cleanup();
    await show();
    await key(part("Upload"), "Delete");
    expect([labels(), message()]).toEqual([["Download", "Ping"], "Vorlage „Internet“ übernommen, „Upload“ entfernt."]);
    await back();
    expect(ids()).toEqual(mine);
  });
  it("still leads back after „Fertig“, whatever was tapped since", async () => {
    await show();
    await area("Zeit");
    await click(tile("Uhrzeit"));
    await click(tile("Datum"));
    expect(message()).toBeNull();
    await press("Fertig");
    expect(toasts()).toEqual(["Vorlage „Internet“ übernommen"]);
    await act(async () => { fakeDeck.actions.toast.mock.calls.at(-1)![1]!.run(); });
    expect([ids(), own().config.title]).toEqual([mine, "Kiste"]);
  });
  it("after „Leer anfangen“ as well, in the editor and after it", async () => {
    await open();
    await area("Vorlagen");
    await press("Leer anfangen");
    await area("Zeit");
    await click(tile("Uhrzeit"));
    expect(message()).toBe("Neu angefangen, „Uhrzeit“ hinzugefügt.");
    await click(tile("Datum"));
    await press("Fertig");
    expect(toasts()).toEqual(["Neu angefangen"]);
    await act(async () => { fakeDeck.actions.toast.mock.calls.at(-1)![1]!.run(); });
    expect(ids()).toEqual(mine);
  });
  it("says nothing once it was taken back", async () => {
    await show();
    await press("Übernehmen");
    await click(headUndo());
    await press("Fertig");
    expect([ids(), toasts()]).toEqual([mine, []]);
  });
  it("nor when the person goes on with the own one after that", async () => {
    await show();
    await area("Zeit");
    await click(tile("Uhrzeit"));
    await back();
    await click(tile("Datum"));
    expect(message()).toBeNull();
    await press("Fertig");
    expect([labels(), toasts()]).toEqual([["Prozessor", "Ping", "Mikro stumm", "Datum"], []]);
    cleanup();
    await open();
    await area("Vorlagen");
    await press("Leer anfangen");
    await click(headUndo());
    await area("Zeit");
    await click(tile("Datum"));
    expect(message()).toBeNull();
    await press("Fertig");
    expect([labels(), toasts()]).toEqual([["Prozessor", "Ping", "Mikro stumm", "Datum"], []]);
  });
  it("says so again when the step came back", async () => {
    await show();
    await press("Übernehmen");
    await click(headUndo());
    await press("Wiederholen");
    await press("Fertig");
    expect([labels(), toasts()]).toEqual([["Download", "Upload", "Ping"], ["Vorlage „Internet“ übernommen"]]);
    await act(async () => { fakeDeck.actions.toast.mock.calls.at(-1)![1]!.run(); });
    expect([ids(), own().config.title]).toEqual([mine, "Kiste"]);
  });
  it("goes along with „Fertig“ before a part that was removed last: it is the larger loss", async () => {
    await show();
    await press("Übernehmen");
    await key(part("Upload"), "Delete");
    expect(message()).toBe("„Upload“ entfernt.");
    await press("Fertig");
    expect(toasts()).toEqual(["Vorlage „Internet“ übernommen"]);
    await act(async () => { fakeDeck.actions.toast.mock.calls.at(-1)![1]!.run(); });
    expect(ids()).toEqual(mine);
  });
  it("and what was built since is not lost by a tap on that „Rückgängig“ either", async () => {
    await show();
    await area("Zeit");
    await click(tile("Uhrzeit"));
    await press("Fertig");
    const tap = async () => { await act(async () => { fakeDeck.actions.toast.mock.calls.at(-1)![1]!.run(); }); await pause(20); }, built = ["Download", "Upload", "Ping", "Uhrzeit"];
    await tap();
    expect([ids(), toasts().at(-1), fakeDeck.actions.toast.mock.calls.at(-1)![1]!.label]).toEqual([mine, "Rückgängig gemacht", "Wiederholen"]);
    await tap();
    expect(labels()).toEqual(built);
  });
});

it("a part a rule hides opens on a card with equal places too, with the sizes it would have", async () => {
  await open({ layout: "grid", columns: 2, blocks: [cpu, hidden, ping, mute, { ...ping, id: "p2", label: "Zwei" }] });
  await click(part("Leise"));
  expect(field("Name des Teils").value).toBe("Leise");
  expect(document.querySelector(".we-body")!.textContent).not.toContain("Alle Teile sind gleich groß");
  expect(allByRole("radio").map(nameOf)).toEqual(expect.arrayContaining(["Mittel", "Groß"]));
});

describe("a look without room on this card", () => {
  it("is said below the looks, and only then", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return this.classList.contains("cw") ? 150 : 800; });
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) { return this.classList.contains("cw") ? 44 : 700; });
    await open({ layout: "row", blocks: [cpu, { ...ping, label: "Reaktionszeit" }] });
    await click(part("Prozessor"));
    await pause(20);
    const body = () => document.querySelector(".we-body")!.textContent;
    expect(document.querySelector('.we-card [data-block="cpu"] .cw-dial')).toBeNull();
    expect(body()).toContain("Für „Ring“ ist auf dieser Karte kein Platz. Auf einer größeren erscheint er.");
    await click(getByRole("radio", "Zahl"));
    await pause(20);
    expect(body()).not.toContain("kein Platz. Auf");
  });
  it("is not said where the ring stands on the card", async () => {
    await open();
    await click(part("Prozessor"));
    await pause(20);
    expect(document.querySelector('.we-card [data-block="cpu"] .cw-dial')).not.toBeNull();
    expect(document.querySelector(".we-body")!.textContent).not.toContain("kein Platz. Auf");
  });
});

describe("„Nicht gespeichert“", () => {
  it("is said once to a screen reader, and stands there in words", async () => {
    await open();
    await area("Internet");
    await click(tile("Upload"));
    const told = () => document.querySelector('.we-status [role="status"]')!.textContent;
    expect(told()).toBe("");
    await act(async () => { fakeDeck.setSaving("Nicht gespeichert"); });
    expect([state(), told()]).toEqual(["Nicht gespeichert", "Nicht gespeichert"]);
    expect(document.querySelector<HTMLElement>(".we-saved")!.title).toBe("Nicht gespeichert");
  });
});

it("a ready-made widget is one button, with nothing to press inside it", async () => {
  const errors = vi.spyOn(console, "error");
  await open();
  await area("Vorlagen");
  expect(document.querySelectorAll("button button, button [role=switch]")).toHaveLength(0);
  expect(allByRole("button").filter((b) => nameOf(b).startsWith("Vorlage „"))).not.toHaveLength(0);
  expect(errors.mock.calls.map(([text]) => String(text)).filter((text) => text.includes("descendant"))).toEqual([]);
});

it("a narrow search says „Suchen“ instead of half a question, also in the head row of a low window", async () => {
  const input = () => document.querySelector<HTMLInputElement>(".we-search input")!, says = () => [input().placeholder, input().labels![0]!.textContent];
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return this.closest(".we-search") ? 156 : 800; });
  await open();
  expect(says()).toEqual(["Suchen", "Was willst du sehen?"]);
  cleanup();
  // There it is drawn into another place than at first, and that one is what counts.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return this.closest(".we-head-search") ? 156 : 800; });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(480);
  await open();
  expect(input().closest(".we-head")).not.toBeNull();
  expect(says()).toEqual(["Suchen", "Was willst du sehen?"]);
});

describe("the shelf", () => {
  it("comes back scrolled as it was left", async () => {
    await open();
    await area("PC");
    const list = () => document.querySelector<HTMLElement>(".we-list")!;
    await act(async () => { list().scrollTop = 140; list().dispatchEvent(new Event("scroll")); });
    await click(part("Prozessor"));
    await press("Zurück zur Auswahl");
    expect(list().scrollTop).toBe(140);
    await area("Zeit");
    expect(list().scrollTop).toBe(0);
  });
  it("says short that there is no value, and names its switches in the plural", async () => {
    await open();
    await area("PC");
    expect(tile("FPS").querySelector("small")!.textContent).toBe("kein Wert");
    cleanup();
    setLanguage("en");
    await open();
    await click(getByRole("radio", "Buttons"));
    expect([...document.querySelectorAll(".we-board h3")].map((h) => h.textContent)).toContain("Switches");
  });
});

describe("the keyboard's place after going back", () => {
  it("is the part at the same place, or the search when none is left", async () => {
    await open(three(), { title: "Kiste" });
    keyboard();
    await area("Vorlagen");
    await click(getByRole("button", "Vorlage „Internet“"));
    await press("Übernehmen");
    await pause(20);
    expect(focused()?.dataset.part).toBe(blocks()[0].id);
    await focus(part("Upload"));
    await ctrl("z", focused()!);
    await pause(20);
    expect(focused()?.dataset.part).toBe("ping");
    await ctrl("y", focused()!);
    await pause(20);
    expect(nameOf(focused()!)).toContain("Upload");
  });
  it("is not lost when a ready-made one is left again", async () => {
    await open(three(), { title: "Kiste" });
    keyboard();
    await area("Vorlagen");
    await click(getByRole("button", "Vorlage „Internet“"));
    await focus(part("Ping"));
    await key(focused()!, "Escape");
    await pause(20);
    expect(focused()?.dataset.part).toBe("mute");
  });
});
