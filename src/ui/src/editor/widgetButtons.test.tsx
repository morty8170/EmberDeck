// A button of an own widget can do everything a shortcut can (happy-dom, no host), on a profile that really changes: what it does lies
// in a shortcut of its own that nobody else changes, comes back with the button and goes with it. Invented programs.
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { CustomWidgetView } from "../CustomWidget";
import type { Block, CustomWidget } from "../custom";
import { useDeckActions, useProfile } from "../DeckContext";
import { setLanguage } from "../i18n";
import { withShortcutsCard } from "../layoutTarget";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, blur, cleanup, click, focus, getByRole, key, nameOf, queryByRole, render, settle, type } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Shortcut, Snapshot } from "../types";
import type { Kept } from "./ownSteps";
import { forgetPictures } from "./shortcuts/ProgramPicture";
import { WidgetEditor } from "./WidgetEditor";

const png = "data:image/png;base64,AA==", noSteps: Kept = { past: [], future: [] } as unknown as Kept;
const programs = [{ id: "p1", name: "Browser", type: "app", target: "C:\\Apps\\browser.exe", process: "browser", open: true }, { id: "p2", name: "Editor", type: "app", target: "C:\\Apps\\editor.exe", process: "editor", open: false }];
const snapshot = { ...emptySnapshot, haStatus: "Verbunden", haControls: [{ id: "light.demo", domain: "light", state: "on", name: "Lampe" }], monitors: [{ id: "s1", deviceName: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 1920, height: 1080 }] } as unknown as Snapshot;
const mute: Block = { id: "mute", type: "button", label: "Mikro stumm", sign: "micOff", action: { kind: "deck", action: "micMute" } };
const time: Block = { id: "time", type: "value", label: "Uhrzeit", source: { kind: "time", field: "time" } };
const loud = (over: Partial<Shortcut> = {}): Shortcut => ({ id: "loud", label: "Lautstärke", type: "volume", target: "output", value: 30, own: true, sign: "volume", ...over });
const loudBlock: Block = { id: "vol", type: "button", label: "Lautstärke", sign: "volume", action: { kind: "shortcut", id: "loud" } };

const own = () => fakeDeck.profile.layouts.standard[0]!.widgets.find((w) => w.id === "own")!, blocks = () => own().config.custom!.blocks, block = (id: string) => blocks().find((b) => b.id === id)!, last = () => blocks().at(-1)!;
const list = () => fakeDeck.profile.shortcuts, entryOf = (b: Block, does: "action" | "longAction" = "action") => { const action = b[does]; return action?.kind === "shortcut" ? list().find(({ id }) => id === action.id) : undefined; };
let follows = false, sample = false;
function Host() {
  const { update, undo, redo } = useDeckActions(), widget = useProfile().layouts.standard[0]!.widgets.find((w) => w.id === "own"), [open, setOpen] = useState(true);
  return open && widget ? <WidgetEditor onClose={() => setOpen(false)} port={{ widget, undo, redo, follows, ...(sample ? { steps: noSteps } : {}), slot: () => null, hiddenTitle: "Gerade ausgeblendet:",
    write: (change) => update((p) => { p.layouts.standard = withShortcutsCard("own", ({ config, profile }) => change(config, profile))(p.layouts.standard, p); }),
    face: (shown) => ({ width: 800, height: 160, drawn: (root) => !!root.querySelector(".cw"), draw: () => (shown.config.custom ? <CustomWidgetView custom={shown.config.custom} /> : null) }) }} /> : null;
}
const answers: Record<string, unknown> = {};
async function open(parts: Block[] = [time, mute], shortcuts: Shortcut[] = [], more: CustomWidget[] = []) {
  const profile = defaultProfile(), card = (id: string, custom: CustomWidget) => ({ ...newWidget("custom"), id, config: { custom, title: "Mein PC" } });
  profile.shortcuts = shortcuts;
  profile.layouts.standard = [{ id: "p", name: "Start", widgets: [card("own", { layout: "row", blocks: structuredClone(parts) })] }, ...more.map((custom, i) => ({ id: `p${i}`, name: "Mehr", widgets: [card(`other${i}`, custom)] }))];
  fakeDeck.reset({ profile, snapshot });
  Object.assign(answers, { "programs.list": { programs }, "games.library": [], "programs.icon": png });
  fakeDeck.actions.run.mockImplementation(async (method, args) => { const answer = answers[method]; return typeof answer === "function" ? (answer as (args: unknown) => unknown)(args) : answer; });
  await render(<Host />);
  await settle();
}
const tile = (name: string) => allByRole("button").find((b) => b.dataset.tile !== undefined && (nameOf(b) === name || nameOf(b).startsWith(`${name}, `)))!, part = (name: string) => allByRole("button").find((b) => b.dataset.part && nameOf(b).startsWith(`${name}, `))!;
const press = (name: string | RegExp) => click(getByRole("button", name)), area = async (name: string) => { await click(getByRole("radio", name)); await settle(); }, take = async (name: string) => { await click(tile(name)); await settle(); };
const search = async (text: string) => { await type(document.querySelector(".we-search input")!, text); await settle(); }, runs = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const more = () => act(async () => { [...document.querySelectorAll<HTMLDetailsElement>(".we-fold")].at(-1)!.open = true; }), shown = () => document.querySelector(".we-detail")!.textContent!, stepNames = () => [...document.querySelectorAll(".we-chain > li strong")].map((one) => one.textContent);

function placeOf(this: Element): DOMRect {
  const id = (this as HTMLElement).dataset?.block, all = [...document.querySelectorAll<HTMLElement>(".we-card [data-block]")];
  if (id) return new DOMRect(700 + 110 * all.indexOf(this as HTMLElement), 200, 100, 120);
  return this.matches(".we-card") ? new DOMRect(700, 200, 800, 160) : this.matches(".we-right") ? new DOMRect(660, 0, 880, 720) : new DOMRect(0, 0, 1540, 720);
}
beforeEach(() => {
  follows = sample = false;
  forgetPictures();
  for (const name of Object.keys(answers)) delete answers[name];
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(placeOf);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(700);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); });

describe("a new button", () => {
  it("starts a program with its Windows icon, two taps from the area, and stays on that shelf", async () => {
    await open();
    await area("Knöpfe");
    expect(document.querySelector(".we-board h3")!.textContent).toBe("Apps, Tasten und mehr");
    await take("Apps");
    await take("Browser");
    expect(last()).toEqual({ id: expect.any(String), type: "button", label: "Browser", sign: "app", action: { kind: "shortcut", id: expect.any(String) } });
    expect(entryOf(last())).toEqual({ id: expect.any(String), own: true, label: "Browser", type: "app", target: "C:\\Apps\\browser.exe", sign: "app", icon: png });
    expect(document.querySelector<HTMLImageElement>(`[data-block="${last().id}"] img.cw-sign`)!.src).toBe(png);
    await take("Editor");
    expect(blocks().map(({ label }) => label)).toEqual(["Uhrzeit", "Mikro stumm", "Browser", "Editor"]);
    await press("Zurück");
    expect(tile("Tasten")).toBeTruthy();
  });
  it("is found by the search from every area, asks for what it needs, and can be several steps at once", async () => {
    await open();
    await search("eintippen");
    await take("Text eintippen");
    await type(document.querySelector("textarea")!, "Viele Grüße");
    await press("Hinzufügen");
    await settle();
    expect(entryOf(last())).toMatchObject({ type: "text", target: "Viele Grüße", own: true });
    await search("gute nacht");
    await take("Gute Nacht");
    expect(entryOf(last())!.steps!.map((step) => step.type)).toEqual(["dnd", "sleeptimer", "view"]);
  });
  it("comes in one step with its shortcut and goes with it", async () => {
    await open();
    await area("Knöpfe");
    await take("Apps");
    await take("Browser");
    await press("Rückgängig");
    expect([blocks().length, list()]).toEqual([2, []]);
    await press("Wiederholen");
    expect([blocks().length, list().length]).toEqual([3, 1]);
    await key(part("Browser"), "Delete");
    expect([blocks().length, list()]).toEqual([2, []]);
    await click(getByRole("button", "Rückgängig", document.querySelector(".we-notice")!));
    expect([entryOf(last())?.label, list().length]).toEqual(["Browser", 1]);
  });
  it("shows each thing once: what a ready-made action does is not there a second time", async () => {
    await open();
    await area("Knöpfe");
    await take("PC");
    expect(tile("HDR")).toBeTruthy();
    for (const name of ["PC sperren", "Nicht stören", "OLED-Schutz", "Lampe"]) expect(tile(name), name).toBeUndefined();
    await search("sperren");
    expect(allByRole("button").filter((b) => b.dataset.tile && /^(PC s|S)perren/.test(nameOf(b)))).toHaveLength(1);
  });
  it("is not offered beyond the ready-made ones on a phone nobody has paired: its shortcut would have no place", async () => {
    sample = true;
    await open();
    await area("Knöpfe");
    expect([tile("Apps"), !!tile("Sperren"), runs("programs.list")]).toEqual([undefined, true, []]);
    await click(part("Mikro stumm"));
    expect(queryByRole("button", "Danach noch etwas tun")).toBeNull();
  });
  it("asks the PC for its programs only once buttons are in sight", async () => {
    await open();
    expect(runs("programs.list")).toEqual([]);
    await area("Knöpfe");
    expect(runs("programs.list").length).toBeGreaterThan(0);
  });
});

describe("what a button does", () => {
  it("a ready-made one can do more afterwards: it gets a shortcut of its own with both steps", async () => {
    await open();
    await click(part("Mikro stumm"));
    await press("Danach noch etwas tun");
    await take("PC");
    await take("HDR");
    // The shelf stays, and says what there is so far.
    expect([...document.querySelectorAll(".we-strip li")].map((li) => li.textContent)).toEqual(["1Mikro stumm", "2HDR"]);
    await press("Pause");
    await press("Weiter");
    expect(stepNames()).toEqual(["Mikro stumm", "HDR", "Pause"]);
    expect(block("mute")).toMatchObject({ label: "Mikro stumm", sign: "micOff", action: { kind: "shortcut" } });
    expect(entryOf(block("mute"))).toMatchObject({ own: true, steps: [{ type: "mic", target: "default", value: "toggle" }, { type: "hdr", target: "all", value: "toggle" }, { type: "wait", value: 2 }] });
    await press("Schritt 2: HDR, An/aus im Wechsel");
    await press("Etwas anderes tun");
    await search("editor");
    await take("Editor");
    expect(stepNames()).toEqual(["Mikro stumm", "Editor", "Pause"]);
  });
  it("two quick taps are two steps, also while the PC still draws their icons", async () => {
    await open();
    await click(part("Mikro stumm"));
    await press("Danach noch etwas tun");
    await take("Apps");
    forgetPictures();
    const waiting: (() => void)[] = [];
    answers["programs.icon"] = () => new Promise((done) => { waiting.push(() => done(png)); });
    await click(tile("Browser"));
    await click(tile("Editor"));
    expect(entryOf(block("mute"))!.steps!.map((step) => step.target)).toEqual(["default", "C:\\Apps\\browser.exe", "C:\\Apps\\editor.exe"]);
    for (const done of waiting) { await act(async () => { done(); }); await settle(); }
    // Its first step names it and gives it its picture, whatever comes after it.
    expect(entryOf(block("mute"))).toMatchObject({ sign: "micOff", steps: [{ type: "mic" }, { type: "app" }, { type: "app" }] });
    expect(entryOf(block("mute"))!.icon).toBeUndefined();
  });
  it("its value is changed in place, name and symbol that came by themselves follow what it does", async () => {
    await open([time, loudBlock], [loud()]);
    await click(part("Lautstärke"));
    await press("Wie laut erhöhen");
    expect([entryOf(block("vol"))!.value, block("vol").action]).toEqual([35, { kind: "shortcut", id: "loud" }]);
    await press(/^Etwas anderes tun/);
    await search("browser");
    await take("Browser");
    expect(block("vol")).toMatchObject({ label: "Browser", sign: "app" });
    expect(list().map(({ label }) => label)).toEqual(["Browser"]);
  });
  it("trying it out runs this shortcut", async () => {
    answers["shortcut.try"] = [{ index: 0, state: "done", error: null }];
    await open([time, loudBlock], [loud()]);
    await click(part("Lautstärke"));
    await press("Ausprobieren");
    await settle();
    expect(runs("shortcut.try")).toEqual([expect.objectContaining({ id: "loud", type: "volume", value: 30 })]);
  });
  it("a long press can do all of it as well", async () => {
    await open();
    await click(part("Uhrzeit"));
    await more();
    await press(/^Beim langen Drücken etwas anderes tun/);
    await take("Tasten");
    await take("Kopieren");
    expect([block("time").longAction?.kind, entryOf(block("time"), "longAction")]).toEqual(["shortcut", expect.objectContaining({ type: "hotkey", target: "CTRL+C", own: true })]);
  });
  it("\"Jedes Mal fragen\" stays with the button, whatever it does, and stands in sight once there are several steps", async () => {
    await open([time, { ...mute, action: { kind: "power", action: "lock", confirm: true }, label: "PC sperren", sign: "lock" }]);
    await click(part("PC sperren"));
    await press(/^Etwas anderes tun/);
    await take("Apps");
    await take("Browser");
    expect(entryOf(block("mute"))).toMatchObject({ confirm: true, type: "app" });
    await press(/^Etwas anderes tun/);
    await search("sperren");
    await take("Sperren");
    expect([block("mute").action, list()]).toEqual([{ kind: "power", action: "lock", confirm: true }, []]);
    await press("Danach noch etwas tun");
    await take("PC");
    await take("HDR");
    await press("Weiter");
    const asks = getByRole("switch", /^Jedes Mal fragen/);
    expect(asks.closest(".we-fold")).toBeNull();
    // A PC action stays the last step.
    expect(entryOf(block("mute"))).toMatchObject({ confirm: true, steps: [{ type: "hdr" }, { type: "power" }] });
    await click(asks);
    expect(JSON.stringify(entryOf(block("mute")))).not.toContain("confirm");
  });
  it("what came from a file stays foreign when it becomes a step", async () => {
    await open([time, { ...mute, label: "Seite", sign: "globe", action: { kind: "url", url: "https://example.com/", confirm: true, imported: true } }]);
    await click(part("Seite"));
    await press("Danach noch etwas tun");
    await take("PC");
    await take("HDR");
    expect(entryOf(block("mute"))!.steps).toEqual([{ type: "url", target: "https://example.com/", confirm: true, imported: true }, { type: "hdr", target: "all", value: "toggle" }]);
  });
  it("several steps of one's own: the first tap makes the button, and the shelf stays for the next", async () => {
    await open([time], []);
    await area("Knöpfe");
    await take("Mehreres");
    await take("Selbst zusammenstellen");
    expect(document.querySelector(".we-instead h2")!.textContent).toBe("Mehreres nacheinander");
    expect(blocks()).toHaveLength(1);
    await take("Browser");
    await take("Editor");
    expect(blocks()).toHaveLength(2);
    expect(entryOf(blocks()[1]!)!.steps!.map((step) => step.target)).toEqual(["C:\\Apps\\browser.exe", "C:\\Apps\\editor.exe"]);
    await press("Weiter");
    expect(document.querySelectorAll(".we-chain > li")).toHaveLength(2);
  });
  it("something else in its place is the person's own again", async () => {
    await open([time, { ...loudBlock, label: "Seite", sign: "globe" }], [loud({ label: "Seite", type: "url", target: "https://example.com/fremd", value: undefined, sign: "globe", confirm: true, imported: true })]);
    await click(part("Seite"));
    const address = document.querySelector<HTMLInputElement>('.we-body input[inputmode="url"]')!;
    await focus(address);
    await type(address, "https://example.com/mein");
    await blur(address);
    expect(entryOf(block("vol"))).toMatchObject({ target: "https://example.com/mein" });
    expect(JSON.stringify(entryOf(block("vol")))).not.toMatch(/imported|confirm/);
  });
  it("more shortcuts than a profile holds are not made, and it says why", async () => {
    const full = Array.from({ length: 250 }, (_, i): Shortcut => ({ id: `s${i}`, label: `Seite ${i}`, type: "url", target: "https://example.com/" })), text = "Mehr als 250 Knöpfe insgesamt gehen nicht. Lösche erst einen.", said = () => document.querySelector(".we-notice span")?.textContent;
    await open([time, mute], full);
    await area("Knöpfe");
    await take("Apps");
    await take("Browser");
    expect([blocks().length, list().length, said()]).toEqual([2, 250, text]);
    await click(part("Mikro stumm"));
    await press("Danach noch etwas tun");
    await take("PC");
    await take("HDR");
    expect([block("mute").action, list().length, said()]).toEqual([mute.action, 250, text]);
  });
  it("a shortcut of one of the person's cards is not changed here", async () => {
    const shared = loud({ id: "s", label: "Leise", own: undefined }), before = structuredClone(shared);
    delete (shared as Partial<Shortcut>).own;
    delete (before as Partial<Shortcut>).own;
    await open([time, { ...loudBlock, label: "Leise", action: { kind: "shortcut", id: "s" } }], [shared]);
    await click(part("Leise"));
    expect(queryByRole("button", "Danach noch etwas tun")).toBeNull();
    expect(shown()).toContain("Leise");
    await press(/^Etwas anderes tun/);
    await take("Apps");
    await take("Browser");
    expect(list()[0]).toEqual(before);
    expect(list()).toHaveLength(2);
  });
});

describe("copies", () => {
  it("of a button share what it does until one of them is changed", async () => {
    await open([time, loudBlock], [loud()]);
    await click(part("Lautstärke"));
    await press("Teil kopieren");
    expect([blocks().length, list().length]).toEqual([3, 1]);
    await press("Wie laut erhöhen");
    expect(blocks().slice(1).map((b) => entryOf(b)!.value).sort()).toEqual([30, 35]);
    await press("Teil löschen");
    expect(list().map(({ id, value }) => [id, value])).toEqual([["loud", 30]]);
  });
  it("of the widget on another page keep theirs, also when this one is changed or loses its button", async () => {
    await open([time, loudBlock], [loud()], [{ layout: "row", blocks: [loudBlock] }]);
    await click(part("Lautstärke"));
    await press("Wie laut erhöhen");
    const other = fakeDeck.profile.layouts.standard[1]!.widgets[0]!.config.custom!.blocks[0]!;
    expect([entryOf(other)!.value, entryOf(block("vol"))!.value]).toEqual([30, 35]);
    await press("Teil löschen");
    expect(list().map(({ id }) => id)).toEqual(["loud"]);
  });
  it("a phone that still shows the PC's widget gets its own with the first change", async () => {
    follows = true;
    await open([time, loudBlock], [loud()]);
    await click(part("Lautstärke"));
    await press("Wie laut erhöhen");
    expect(block("vol").action).not.toEqual(loudBlock.action);
    expect(entryOf(block("vol"))!.value).toBe(35);
  });
});

describe("as a file", () => {
  const app = { id: "x1", label: "Mein Werkzeug", type: "app", target: "D:\\Demo\\geheim.exe", arguments: "--konto privat", own: true, sign: "app", group: "Privat" } as Shortcut, keys: Block = { ...loudBlock, id: "two", label: "Zwei", action: { kind: "shortcut", id: "x1" }, longAction: { kind: "shortcut", id: "loud" } };
  const save = async () => { await press("Ganzes Widget einstellen"); await press("Als Datei sichern"); await settle(); await press("Ganzes Widget einstellen"); return runs("json.export").at(-1) as { data: { name: string; custom: CustomWidget; shortcuts: Shortcut[] } }; };
  it("takes along what its buttons do, and leaves behind what belongs to this PC, and says so", async () => {
    answers["json.export"] = true;
    await open([time, keys], [loud(), app, loud({ id: "other" })]);
    const { data } = await save();
    expect(data.shortcuts.map(({ id }) => id)).toEqual(["loud", "x1"]);
    expect(data.shortcuts[0]).toEqual({ id: "loud", label: "Lautstärke", type: "volume", target: "output", value: 30, sign: "volume" });
    expect(data.shortcuts[1]).toEqual({ id: "x1", label: "Mein Werkzeug", type: "app", target: "", sign: "app" });
    expect(JSON.stringify(data)).not.toMatch(/geheim|privat/i);
    expect(document.querySelector(".we-notice span")?.textContent).toBe("Gesichert. Programme, Ordner und Adressen deiner Knöpfe fehlen in der Datei: Sie gehören zu deinem PC.");
  });
  /** "Laden" counts only after a moment: a double tap is no yes. */
  const confirm = async () => { await act(async () => { await new Promise((done) => setTimeout(done, 650)); }); await press("Laden"); await settle(); };
  const loadFile = async (data: unknown) => { answers["json.import"] = { file: 3, data }; await area("Vorlagen"); await press("Aus Datei laden"); await settle(); };
  const foreign = { name: "Fremd", custom: { layout: "row", blocks: [{ id: "a", type: "button", label: "Los", sign: "app", action: { kind: "shortcut", id: "loud" } }] }, shortcuts: [{ id: "loud", label: "Los", type: "app", target: "C:\\Demo\\fremd.exe", arguments: "--alles", steps: undefined }] };
  it("of somebody else shows everything a button does, asks once before its first start, and takes no shortcut's place", async () => {
    await open([time, loudBlock], [loud()]);
    await loadFile(foreign);
    const shown = document.querySelector(".import-preview")!.textContent!;
    expect(shown).toContain("C:\\Demo\\fremd.exe --alles");
    expect(shown).toContain("fragt beim ersten Mal");
    await confirm();
    await settle();
    const [button] = blocks(), entry = entryOf(button!)!;
    expect(entry).toMatchObject({ own: true, label: "Los", type: "app", target: "C:\\Demo\\fremd.exe", confirm: true, imported: true });
    expect(entry.id).not.toBe("loud");
    expect(fakeDeck.actions.fileDone).toHaveBeenCalledWith(3);
    // The one that was here went with the widget it belonged to, and one step back brings both.
    expect(list().map(({ id }) => id)).toEqual([entry.id]);
    await press("Rückgängig");
    expect([list(), block("vol").action]).toEqual([[loud()], loudBlock.action]);
  });
  it("goes out and comes in again: the same buttons do the same", async () => {
    answers["json.export"] = true;
    await open([time, { ...keys, action: loudBlock.action, longAction: undefined }], [loud()]);
    const { data } = await save();
    await loadFile(JSON.parse(JSON.stringify(data)));
    await confirm();
    await settle();
    expect(entryOf(block(last().id))).toEqual({ ...loud(), id: expect.any(String) });
  });
  it("with shortcuts that are none, or that hide something, is refused as a whole", async () => {
    for (const shortcuts of [[{ id: "loud", label: "Los", type: "app" }], [{ id: "loud" }], "alles", [foreign.shortcuts[0], foreign.shortcuts[0]], [{ ...foreign.shortcuts[0], arguments: "a\u202eb" }], [{ id: "loud", label: "Los", type: "url", target: "https://name:wort@example.com/" }]]) {
      await open([time, loudBlock], [loud()]);
      await loadFile({ ...foreign, shortcuts });
      expect([document.querySelector(".import-preview"), !!document.querySelector(".we-notice"), list()], JSON.stringify(shortcuts)).toEqual([null, true, [loud()]]);
      cleanup();
    }
  });
});

it("a widget that was replaced comes back with what its buttons did, also once the editor is closed", async () => {
  await open([time, loudBlock, { ...mute, id: "extra", label: "Extra" }], [loud()]);
  await area("Vorlagen");
  await press("Vorlage „Internet“");
  await press("Übernehmen");
  expect(list()).toEqual([]);
  await press("Fertig");
  await settle();
  const [, back] = fakeDeck.actions.toast.mock.calls.at(-1)! as unknown as [string, { run: () => void }];
  await act(async () => { back.run(); });
  expect([block("vol").action, list()]).toEqual([{ kind: "shortcut", id: "loud" }, [loud()]]);
});
