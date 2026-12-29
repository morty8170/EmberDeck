// The editor of a shortcuts card as a person uses it (happy-dom, no host), on a profile that really changes: everything the old
// editor could do has its place here, nothing else in the profile changes, and nothing is lost. Invented programs and devices.
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
/** The host's event "step": how far a shortcut is. */
const heard = vi.hoisted(() => new Set<(data: unknown) => void>());
vi.mock("../bridge", async (original) => {
  const real = await original<typeof import("../bridge")>();
  return { ...real, subscribe: (event: string, handler: (data: never) => void) => { if (event !== "step") return real.subscribe(event as never, handler as never); heard.add(handler as never); return () => { heard.delete(handler as never); }; } };
});

import { useDeckActions, useProfile } from "../DeckContext";
import { setLanguage } from "../i18n";
import { withShortcutsCard } from "../layoutTarget";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, blur, cleanup, click, focus, getByRole, key, nameOf, queryByRole, render, settle, type } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Shortcut, Snapshot, WidgetConfig } from "../types";
import { ShortcutsWidget } from "../widgets/Shortcuts";
import { ShortcutEditor } from "./ShortcutEditor";
import { forgetPictures } from "./shortcuts/ProgramPicture";

const png = "data:image/png;base64,AA==", other = "data:image/png;base64,AAAA";
const programs = [{ id: "p1", name: "Browser", type: "app", target: "C:\\Apps\\browser.exe", process: "browser", open: true }, { id: "p2", name: "Editor", type: "app", target: "C:\\Apps\\editor.exe", process: "editor", open: false }];
const snapshot = { ...emptySnapshot, monitors: [{ id: "s1", deviceName: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 1920, height: 1080 }], discord: { ready: true } } as unknown as Snapshot;
const web = (id: string, label: string, over: Partial<Shortcut> = {}): Shortcut => ({ id, label, type: "url", target: `https://example.com/${id}`, ...over });
const three = () => [web("a", "Wetter"), web("b", "Karte"), web("c", "Notizen")];

const closed = vi.fn();
const own = () => fakeDeck.profile.layouts.standard[0]!.widgets.find((w) => w.id === "own")!, list = () => fakeDeck.profile.shortcuts, one = (id: string) => list().find((s) => s.id === id)!, last = () => list().at(-1)!;
function Host() {
  const { update, undo, redo } = useDeckActions(), widget = useProfile().layouts.standard[0]!.widgets.find((w) => w.id === "own"), [open, setOpen] = useState(true);
  return open && widget ? <ShortcutEditor onClose={() => { closed(); setOpen(false); }} port={{ widget, undo, redo, slot: () => null, hiddenTitle: "Hinter „Alle“:",
    write: (change) => update((p) => { p.layouts.standard = withShortcutsCard("own", change)(p.layouts.standard, p); }),
    face: (shown) => ({ width: 800, height: 160, drawn: (root) => !!root.querySelector(".shortcut-grid"), draw: () => <ShortcutsWidget expanded config={shown.config} /> }) }} /> : null;
}
const answers: Record<string, unknown> = {};
async function open(shortcuts: Shortcut[] = three(), config: WidgetConfig = {}, others: WidgetConfig[] = [], front: string | null = null) {
  const profile = defaultProfile();
  profile.shortcuts = shortcuts;
  profile.layouts.standard = [{ id: "p", name: "Start", widgets: [{ ...newWidget("shortcuts"), id: "own", config }] }, ...others.map((more, i) => ({ id: `p${i}`, name: "Mehr", widgets: [{ ...newWidget("shortcuts"), id: `other${i}`, config: more }] }))];
  fakeDeck.reset({ profile, snapshot: front ? { ...snapshot, activity: { foreground: "", idleSeconds: 0, processes: [], front } } as Snapshot : snapshot });
  Object.assign(answers, { "programs.list": { programs }, "games.library": [{ id: "steam:1", title: "Skyline Drift", source: "steam" }], "programs.icon": png });
  fakeDeck.actions.run.mockImplementation(async (method, args) => { const answer = answers[method]; return typeof answer === "function" ? (answer as (args: unknown) => unknown)(args) : answer; });
  await render(<Host />);
  await settle();
}
const tile = (name: string) => allByRole("button").find((b) => b.dataset.tile !== undefined && (nameOf(b) === name || nameOf(b).startsWith(`${name}, `)))!, part = (name: string) => allByRole("button").find((b) => b.dataset.part && nameOf(b).startsWith(`${name}, `))!;
const press = (name: string | RegExp) => click(getByRole("button", name)), area = (name: string) => click(getByRole("radio", name)), search = (text: string) => type(document.querySelector(".we-search input")!, text);
const pause = (ms = 450) => act(async () => { await new Promise((done) => setTimeout(done, ms)); }), take = async (name: string) => { await click(tile(name)); await settle(); };
const labels = () => { const shown = own().config.shortcutIds; return (shown ?? list().map(({ id }) => id)).map((id) => one(id)?.label); }, runs = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const message = () => document.querySelector(".we-notice span")?.textContent ?? null, more = async () => { await act(async () => { document.querySelector<HTMLDetailsElement>(".we-fold")!.open = true; }); };
const field = (name: string) => [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(".we-layer input, .we-layer textarea")].find((f) => f.getAttribute("aria-label") === name || f.closest("label, .we-field")?.textContent?.startsWith(name))!;
/** Types into a field and leaves it, as a person does. */
const write = async (name: string, text: string) => { const at = field(name); await focus(at); await type(at, text); await blur(at); };
const cards = () => [...document.querySelectorAll<HTMLElement>(".we-chain > li")], stepNames = () => cards().map((li) => li.querySelector("strong")!.textContent), down = (init: KeyboardEventInit) => act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })); }), up = (init: KeyboardEventInit) => act(async () => { window.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, cancelable: true, ...init })); });

/** A window with room: the buttons lie side by side, 100 px each. */
function placeOf(this: Element): DOMRect {
  if (this.matches(".we-card .shortcut-button")) return new DOMRect(700 + 110 * [...document.querySelectorAll(".we-card .shortcut-button")].indexOf(this), 200, 100, 120);
  if (this.matches(".we-card")) return new DOMRect(700, 200, 800, 160);
  if (this.matches(".we-right")) return new DOMRect(660, 0, 880, 720);
  if (this.matches(".we-bin")) return new DOMRect(0, 640, 600, 80);
  return new DOMRect(0, 0, 1540, 720);
}
beforeEach(() => {
  closed.mockReset();
  forgetPictures();
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(placeOf);
  for (const key of Object.keys(answers)) delete answers[key];
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(700);
});
afterEach(() => { cleanup(); heard.clear(); vi.restoreAllMocks(); setLanguage("de"); document.documentElement.removeAttribute("data-ring"); });

describe("an empty card", () => {
  const steps = () => [...document.querySelectorAll(".we-empty li")].map((li) => li.textContent);
  it("shows in three small pictures how it is filled; the first tap makes a button and they are gone", async () => {
    await open(three(), { shortcutIds: [] });
    expect([...document.querySelectorAll(".we-empty > :is(p, strong)")].map((one) => one.textContent)).toEqual(["Tippe unten an, was der erste Knopf tun soll.", "Was soll dein erster Knopf tun?"]);
    expect(steps()).toEqual(["Unten antippen", "Der Knopf ist da", "Antippen ändert ihn"]);
    await take("Browser");
    expect([labels(), document.querySelector(".we-empty")]).toEqual([["Browser"], null]);
    // Taken back it is empty again and says so again.
    await press("Rückgängig");
    expect([own().config.shortcutIds, steps().length]).toEqual([[], 3]);
  });
  it("is empty again when what was added is removed or taken back, however the editor closes, and without a message", async () => {
    const escape = () => act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    for (const close of [() => press("Fertig"), escape]) for (const away of [() => key(part("Browser"), "Delete"), () => press("Rückgängig")]) {
      await open(three(), { shortcutIds: [] });
      await take("Browser");
      await away();
      expect([own().config, list().map(({ id }) => id), steps().length]).toEqual([{ shortcutIds: [] }, ["a", "b", "c"], 3]);
      await close();
      await pause(400);
      expect([closed.mock.calls.length, own().config, fakeDeck.actions.toast.mock.calls]).toEqual([1, { shortcutIds: [] }, []]);
      cleanup();
      closed.mockReset();
    }
  });
  it("with buttons before says what was removed last, with the way back", async () => {
    await open([web("a", "Wetter")], { shortcutIds: ["a"] });
    await key(part("Wetter"), "Delete");
    await press("Fertig");
    await pause(400);
    expect([own().config.shortcutIds, fakeDeck.actions.toast.mock.calls.map(([text]) => text)]).toEqual([[], ["„Wetter“ entfernt."]]);
  });
  it("offers the buttons of the other cards, which are not put in by themselves", async () => {
    await open(three(), { shortcutIds: [] }, [{}]);
    expect(document.querySelector(".we-foot")!.textContent).toBe("Du hast schon Knöpfe.Ansehen");
    await area("Tasten");
    await press("Ansehen");
    expect(getByRole("radio", "Apps").getAttribute("aria-checked")).toBe("true");
    // They stand first now, and stay there while more are taken.
    expect(document.querySelector(".we-board h3")!.textContent).toBe("Von deinen anderen Karten");
    await take("Karte");
    expect(labels()).toEqual(["Karte"]);
    expect(document.querySelector(".we-board h3")!.textContent).toBe("Von deinen anderen Karten");
  });
  it("offers nothing where there is nothing", async () => {
    await open([], { shortcutIds: [] });
    expect(queryByRole("button", "Ansehen")).toBeNull();
  });
});

describe("a new button", () => {
  it("takes one tap: an open program with its Windows icon, and it works at once", async () => {
    await open();
    expect(document.querySelector(".we-board h3")!.textContent).toBe("Gerade offen");
    await take("Browser");
    expect(last()).toEqual({ id: expect.any(String), label: "Browser", type: "app", target: "C:\\Apps\\browser.exe", sign: "app", icon: png });
    expect(labels()).toEqual(["Wetter", "Karte", "Notizen", "Browser"]);
    // The shelf stays, so the next one is one more tap.
    await take("Editor");
    expect(labels().slice(3)).toEqual(["Browser", "Editor"]);
  });
  it("of a game gets the icon of the game", async () => {
    answers["programs.icon"] = undefined;
    await open();
    answers["programs.icon"] = (args: { id: string }) => (args.id === "game:steam:1" ? other : png);
    await take("Skyline Drift");
    expect(last()).toMatchObject({ type: "game", target: "steam:1", icon: other, label: "Skyline Drift" });
  });
  it("changes only this card: another one that shows all keeps what it had, and a group stays a group", async () => {
    await open([web("a", "Wetter", { group: "Info" }), web("b", "Karte")], { shortcutGroup: "Info" });
    await take("Browser");
    expect(own().config).toEqual({ shortcutGroup: "Info", shortcutIds: ["a", last().id] });
    expect(last().group).toBe("Info");
  });
  it("asks for an address first, takes one without https, and says why a wrong one is none", async () => {
    await open([]);
    await area("Öffnen");
    await take("Webseite öffnen");
    await type(field("Adresse"), "kein link");
    await press("Hinzufügen");
    expect(getByRole("alert").textContent).toContain("Das ist keine Webadresse.");
    await type(field("Adresse"), "www.example.org/news");
    await press("Hinzufügen");
    expect(last()).toMatchObject({ type: "url", target: "https://www.example.org/news", label: "Example", sign: "globe" });
  });
  it("for a folder, a file, a script or a program that is not listed opens the file dialog; nothing chosen, nothing added", async () => {
    await open([]);
    await area("Öffnen");
    await take("Ordner öffnen");
    expect(list()).toEqual([]);
    answers["project.pick"] = "C:\\Demo\\Fotos";
    await take("Ordner öffnen");
    expect(last()).toMatchObject({ type: "folder", target: "C:\\Demo\\Fotos", label: "Fotos" });
    answers["file.pick"] = (args: { kind: string }) => ({ file: "C:\\Demo\\Plan.pdf", script: "C:\\Demo\\los.ps1", app: "C:\\Demo\\Tool.exe" })[args.kind];
    await take("Datei öffnen");
    await take("Skript ausführen");
    answers["icon.fromFile"] = other;
    await area("Apps");
    await take("Nicht dabei? Datei wählen");
    expect(list().slice(1).map(({ type: kind, label, icon }) => [kind, label, icon])).toEqual([["file", "Plan.pdf", undefined], ["script", "los", undefined], ["app", "Tool", other]]);
  });
  it("types a text: the line signs some programs copy become ordinary new lines", async () => {
    await open([]);
    await area("Tasten");
    await take("Text eintippen");
    await type(document.querySelector("textarea")!, "Hallo\u2028Demo\u2029Ende");
    await press("Hinzufügen");
    expect(last()).toMatchObject({ type: "text", target: "Hallo\nDemo\nEnde", label: "Text eintippen" });
  });
  it("is found by everyday words, and Enter takes the first", async () => {
    await open([]);
    await search("papierkorb");
    await key(document.querySelector(".we-search input")!, "Enter");
    await settle();
    expect(last()).toMatchObject({ type: "tool", target: "recyclebin", label: "Papierkorb", sign: "trash" });
  });
  it("can be one that stands on another card already", async () => {
    await open(three(), { shortcutIds: ["a"] }, [{ shortcutIds: ["b", "c"] }]);
    await take("Karte");
    expect([own().config.shortcutIds, list().length]).toEqual([["a", "b"], 3]);
  });
  it("an icon that comes late does not take the place of what the person chose meanwhile", async () => {
    await open();
    const waiting: (() => void)[] = [];
    forgetPictures();
    answers["programs.icon"] = () => new Promise((done) => { waiting.push(() => done(png)); });
    await click(tile("Editor"));
    await click(part("Editor"));
    await press("Symbol ändern");
    await click(getByRole("radio", "Stern"));
    for (const done of waiting) await act(async () => { done(); });
    await settle();
    expect(last()).toMatchObject({ label: "Editor", sign: "star" });
    expect(last().icon).toBeUndefined();
  });
  it("on a card that showed more than a hundred: the first ones stay, and it says where the others are", async () => {
    await open(Array.from({ length: 102 }, (_, i) => web(`s${i}`, `Seite ${i}`)));
    await click(part("Seite 3"));
    await press("Knopf löschen");
    expect([own().config.shortcutIds!.length, list().length]).toEqual([100, 101]);
    expect(message()).toBe("Eine Karte zeigt höchstens 100 Knöpfe. Die übrigen stehen in den Einstellungen unter „Shortcuts“.");
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
  it("says why there is no room, and adds nothing", async () => {
    await open(Array.from({ length: 100 }, (_, i) => web(`s${i}`, `Seite ${i}`)));
    await take("Browser");
    expect([list().length, message()]).toEqual([100, "Mehr als 100 Knöpfe passen nicht auf eine Karte. Entferne erst einen."]);
  });
  it("shows what EmberDeck knows of the programs at once, and one installed since a moment later", async () => {
    await open();
    expect([runs("programs.list")[0], runs("programs.list").filter((args) => (args as { renew?: boolean }).renew)]).toEqual([{}, [{ renew: true }]]);
    cleanup();
    let fresh: (list: unknown) => void = () => undefined;
    fakeDeck.actions.run.mockImplementation(async (method, args) => (method === "programs.list" ? ((args as { renew?: boolean }).renew ? new Promise((done) => { fresh = done; }) : { programs }) : undefined));
    await render(<Host />);
    await settle();
    expect([!!tile("Browser"), tile("Neu")]).toEqual([true, undefined]);
    await act(async () => { fresh({ programs: [...programs, { id: "p9", name: "Neu", type: "app", target: "C:\\Apps\\neu.exe", process: "neu", open: false }] }); });
    await settle();
    expect([!!tile("Browser"), !!tile("Neu")]).toEqual([true, true]);
  });
  it("still works when Windows names no programs: it says so, and everything else is there", async () => {
    await open([]);
    cleanup();
    answers["programs.list"] = undefined;
    fakeDeck.reset({ profile: fakeDeck.profile, snapshot });
    fakeDeck.actions.run.mockImplementation(async () => undefined);
    await render(<Host />);
    await settle();
    expect(document.querySelector(".we-reading")!.textContent).toContain("Windows nennt deine Programme gerade nicht.");
    await area("PC");
    await take("PC sperren");
    expect(last()).toMatchObject({ type: "power", target: "lock" });
  });
});

describe("a button that is opened", () => {
  it("has its name at the top; an empty one is not taken", async () => {
    await open();
    await click(part("Wetter"));
    await write("Name des Knopfs", "Regen?");
    expect(one("a").label).toBe("Regen?");
    await write("Name des Knopfs", "   ");
    expect(one("a").label).toBe("Regen?");
  });
  it("can do something else: name and symbol go with it unless the person set them", async () => {
    await open();
    await take("Browser");
    const { id } = last();
    await click(part("Browser"));
    await press("Etwas anderes tun: Browser");
    await area("PC");
    await take("PC sperren");
    expect(one(id)).toEqual({ id, label: "PC sperren", type: "power", target: "lock", sign: "lock" });
    // Back at the button, at the same place.
    expect(field("Name des Knopfs")).toBeTruthy();
    await click(part("Wetter"));
    await press(/^Etwas anderes tun/);
    await take("PC sperren");
    expect(one("a")).toMatchObject({ label: "Wetter", type: "power" });
  });
  it("from before 0.36 keeps the symbol it shows, whatever is set about it", async () => {
    await open([{ id: "p", label: "Tool", type: "app", target: "C:\\Demo\\Tool.exe", icon: other }, web("a", "Wetter")]);
    await click(part("Tool"));
    await more();
    await write("Startargumente", "-x");
    expect(one("p")).toEqual({ id: "p", label: "Tool", type: "app", target: "C:\\Demo\\Tool.exe", arguments: "-x", icon: other });
    await press("Danach noch etwas tun");
    await take("Nicht stören");
    expect([one("p").sign, one("p").icon]).toEqual([undefined, other]);
  });
  it("has another symbol, a picture of the person's own, and its first one back", async () => {
    await open();
    await take("Browser");
    const { id } = last();
    await click(part("Browser"));
    await press("Symbol ändern");
    await area("Stern");
    expect(one(id)).toMatchObject({ sign: "star" });
    expect(one(id).icon).toBeUndefined();
    answers["icon.pick"] = other;
    await press("Symbol ändern");
    await press("Eigenes Bild");
    expect(one(id).icon).toBe(other);
    await press("Symbol ändern");
    await press("Wie am Anfang");
    await settle();
    expect(one(id)).toMatchObject({ icon: png, sign: "app" });
  });
  it("a screenshot takes the screen the person works on, or always the same one, chosen as on the capture card", async () => {
    const right = "a".repeat(16), screens = [{ monitor: "s1", place: "left", number: 1, key: null, main: true }, { monitor: "s2", place: "right", number: 2, key: right, main: false }];
    await open([{ id: "s", label: "Bild", type: "capture", target: "screenshot" }]);
    await act(async () => { fakeDeck.actions.setSnapshot({ ...snapshot, capture: { shots: "ok", clips: "ok", screens, missing: [], replay: {} } } as unknown as Snapshot); });
    await settle();
    await click(part("Bild"));
    await click(getByRole("radio", "Immer derselbe"));
    expect(one("s").value).toBe("screen:main");
    await press(/Monitor 2/);
    await settle();
    expect(one("s").value).toBe(`screen:${right}`);
    expect(document.querySelector(".we-chosen small")!.textContent).toBe("Monitor 2");
    await click(getByRole("radio", "Wo du gerade arbeitest"));
    expect(one("s")).toEqual({ id: "s", label: "Bild", type: "capture", target: "screenshot" });
  });
  it("the last seconds are everything that is kept, or a length of its own, which names the button", async () => {
    await open([{ id: "s", label: "Letzte Sekunden", type: "capture", target: "replay" }]);
    await act(async () => { fakeDeck.actions.setSnapshot({ ...snapshot, capture: { shots: "ok", clips: "ok", screens: [], missing: [], replay: { mode: "always", state: "running", holds: 60 } } } as unknown as Snapshot); });
    await settle();
    await click(part("Letzte Sekunden"));
    const group = () => getByRole("group", "Wie viel"), chosen = () => allByRole("button", group()).filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);
    expect([chosen(), document.body.textContent!.includes("Speichert, was gerade bereitliegt, höchstens 1 Min.")]).toEqual([["Alles"], true]);
    await click(getByRole("button", "15 s", group()));
    expect(one("s")).toMatchObject({ label: "Letzte 15 s", value: 15 });
    await click(getByRole("button", "Eigene …", group()));
    await settle();
    await type(getByRole("textbox", "Minuten") as HTMLInputElement, "1");
    await type(getByRole("textbox", "Sekunden") as HTMLInputElement, "30");
    await click(getByRole("button", "Übernehmen"));
    expect([one("s").value, one("s").label, chosen()]).toEqual([90, "Letzte 1:30 Min", ["1:30 Min"]]);
    expect(document.body.textContent).toContain("Speichert, was gerade bereitliegt, höchstens 1:30 Min.");
    await click(getByRole("button", "Alles", group()));
    expect(one("s")).not.toHaveProperty("value");
    expect(one("s").label).toBe("Letzte Sekunden");
  });
  it("trying out says which step it leaves out, and what was said about one button is not said about the next", async () => {
    await open([{ id: "s", label: "Feierabend", type: "app", target: "", steps: [{ type: "volume", target: "output", value: 10 }, { type: "power", target: "shutdown" }] }, web("a", "Wetter")]);
    await click(part("Feierabend"));
    expect(document.querySelector(".we-said")!.textContent).toBe("Ausprobieren lässt „Herunterfahren“ aus.");
    await click(part("Wetter"));
    expect(document.querySelector(".we-said")).toBeNull();
    await press("Knopf löschen");
    expect(message()).toContain("entfernt");
    await click(part("Feierabend"));
    expect(document.querySelector(".we-notice")).toBeNull();
  });
  it("an old page of Windows that only works alone does not offer a second step; one that has a step of its own does", async () => {
    await open([{ id: "d", label: "Discord", type: "system", target: "discord" }, { id: "t", label: "Ton", type: "system", target: "audio" }] as unknown as Shortcut[]);
    await click(part("Discord"));
    expect(queryByRole("button", "Danach noch etwas tun")).toBeNull();
    await click(part("Ton"));
    expect(queryByRole("button", "Danach noch etwas tun")).not.toBeNull();
  });
  it("„Nicht stören“ starts as „An“ in a row, and alone in turn", async () => {
    await open([]);
    await area("PC");
    await take("Nicht stören");
    expect(last()).toMatchObject({ type: "dnd", value: "toggle" });
    await area("Mehreres");
    await take("Selbst zusammenstellen");
    await area("PC");
    await take("Nicht stören");
    await take("Lautstärke");
    expect(last().steps!.map(({ value }) => value)).toEqual(["on", 30]);
  });
  it("the symbols are one stop, the arrow keys go through them, and the person's own picture stands above them", async () => {
    await open([web("a", "Wetter", { sign: "star" })]);
    await click(part("Wetter"));
    await press("Symbol ändern");
    const signs = [...document.querySelectorAll<HTMLElement>(".we-signs > button")], stops = () => signs.filter(({ tabIndex }) => tabIndex === 0).map(nameOf);
    expect(stops()).toEqual(["Stern"]);
    await focus(signs.find((one) => nameOf(one) === "Stern")!);
    await key(document.activeElement!, "ArrowRight");
    expect([stops(), document.activeElement === signs.find(({ tabIndex }) => tabIndex === 0)]).toEqual([[nameOf(signs[signs.findIndex((one) => nameOf(one) === "Stern") + 1]!)], true]);
    expect(getByRole("button", "Eigenes Bild").compareDocumentPosition(signs[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("sets how loud, on or off, and which screen", async () => {
    await open([{ id: "v", label: "Leise", type: "volume", target: "output", value: 30 }, { id: "h", label: "HDR", type: "hdr", target: "all", value: "toggle" }]);
    await click(part("Leise"));
    await press("Wie laut erhöhen");
    await press("Wie laut erhöhen");
    expect(one("v").value).toBe(40);
    await click(part("HDR"));
    await area("An");
    expect(one("h")).toMatchObject({ type: "hdr", target: "all", value: "on" });
  });
  it("has start arguments, start folder and group under „Mehr“", async () => {
    await open([{ id: "p", label: "Tool", type: "app", target: "C:\\Demo\\Tool.exe" }]);
    await click(part("Tool"));
    await more();
    await write("Startargumente", "--ruhig");
    answers["project.pick"] = "C:\\Demo";
    await press("Der Ordner des Programms");
    await write("Gruppe", "Arbeit");
    expect(one("p")).toEqual({ id: "p", label: "Tool", type: "app", target: "C:\\Demo\\Tool.exe", arguments: "--ruhig", workingDirectory: "C:\\Demo", group: "Arbeit" });
    await press("Ohne Startordner");
    expect(one("p").workingDirectory).toBeUndefined();
  });
  it("is copied beside itself, moved and deleted; one tap brings it back", async () => {
    await open();
    await click(part("Karte"));
    await press("Knopf kopieren");
    expect(labels()).toEqual(["Wetter", "Karte", "Karte", "Notizen"]);
    await more();
    await press("Weiter nach hinten");
    expect(labels()).toEqual(["Wetter", "Karte", "Notizen", "Karte"]);
    await press("Knopf löschen");
    expect([labels(), list().length, message()]).toEqual([["Wetter", "Karte", "Notizen"], 3, "„Karte“ entfernt."]);
    await click(getByRole("button", "Rückgängig", document.querySelector(".we-notice")!));
    expect([labels(), list().length]).toEqual([["Wetter", "Karte", "Notizen", "Karte"], 4]);
  });
  it("says where else it is, and stays there when it leaves this card", async () => {
    await open(three(), {}, [{ shortcutIds: ["a"] }]);
    await click(part("Wetter"));
    expect(document.querySelector(".we-body")!.textContent).toContain("Diesen Knopf gibt es noch an einer anderen Stelle.");
    await press("Knopf löschen");
    expect([labels(), !!one("a")]).toEqual([["Karte", "Notizen"], true]);
  });
  it("of a later version can be renamed, copied and deleted, and keeps what it does", async () => {
    await open([{ id: "n", label: "Neu", type: "hologram", target: "x", later: { a: 1 } } as unknown as Shortcut]);
    await click(part("Neu"));
    expect(document.querySelector(".we-body")!.textContent).toContain("Braucht ein neueres EmberDeck.");
    expect(queryByRole("button", "Ausprobieren")).toBeNull();
    await write("Name des Knopfs", "Anders");
    expect(one("n")).toEqual({ id: "n", label: "Anders", type: "hologram", target: "x", later: { a: 1 } });
  });
  it("of an old Windows page keeps it, and it can become one of several steps", async () => {
    await open([{ id: "w", label: "Ton", type: "system", target: "audio" }]);
    await click(part("Ton"));
    expect(document.querySelector(".we-chosen strong")!.textContent).toBe("Windows: Ton");
    await press("Danach noch etwas tun");
    await take("PC sperren");
    expect(one("w").steps).toEqual([{ type: "settings", target: "sound" }, { type: "power", target: "lock" }]);
  });
});

describe("of a later version", () => {
  it("a button can do something this version knows, and is an ordinary one then", async () => {
    await open([{ id: "s", label: "Neu", type: "relax", workingDirectory: "C:\\Demo" } as unknown as Shortcut]);
    await click(part("Neu"));
    await press(/^Etwas anderes tun/);
    await area("PC");
    await take("PC sperren");
    expect(one("s")).toMatchObject({ id: "s", label: "Neu", type: "power", target: "lock" });
  });
  it("a step among known ones stays as it is while the others are changed, and can be taken out", async () => {
    await open([{ id: "s", label: "Abend", type: "app", target: "", steps: [{ type: "url", target: "https://example.com/" }, { type: "dim", target: "time", value: 2 }] } as unknown as Shortcut]);
    await click(part("Abend"));
    expect(stepNames()).toEqual(["Example", "Braucht ein neueres EmberDeck."]);
    await key(getByRole("button", "Schritt 1 verschieben: Example"), "ArrowDown");
    expect(one("s").steps).toEqual([{ type: "dim", target: "time", value: 2 }, { type: "url", target: "https://example.com/" }]);
    await press("Braucht ein neueres EmberDeck. entfernen");
    expect(one("s")).toMatchObject({ type: "url", target: "https://example.com/" });
  });
});

describe("keys", () => {
  const keyed = (): Shortcut => ({ id: "k", label: "Kopieren", type: "hotkey", target: "CTRL+C" });
  it("of one's own are the first tile of their area: pressed or tapped, and the button is there", async () => {
    await open();
    await area("Tasten");
    expect([...document.querySelectorAll<HTMLElement>(".we-list [data-tile]")].slice(0, 2).map(nameOf)).toEqual(["Eigene Tasten, hinzufügen", "Text eintippen, hinzufügen"]);
    await take("Eigene Tasten");
    // It listens at once.
    await down({ key: "Control", code: "ControlLeft" });
    await down({ key: "k", code: "KeyK" });
    await up({ key: "k", code: "KeyK" });
    await settle();
    expect(last()).toMatchObject({ type: "hotkey", target: "CTRL+K", label: "Strg + K" });
    // Not now after all: nothing is added, and the shelf is back.
    await take("Eigene Tasten");
    await press("Abbrechen");
    expect([list().length, !!tile("Kopieren")]).toEqual([4, true]);
    // Without a keyboard, the keys only special programs know as well.
    await take("Eigene Tasten");
    await press("Auf dem Bildschirm tippen");
    await click(getByRole("radio", "F1 bis F24"));
    await press("F24");
    // Alone it waits: something may still belong to it.
    expect(list().length).toBe(4);
    await press("Übernehmen");
    await settle();
    expect(last()).toMatchObject({ type: "hotkey", target: "F24" });
  });
  it("are pressed once; meanwhile EmberDeck's own shortcuts are off, and back afterwards", async () => {
    await open([keyed()]);
    await act(async () => { fakeDeck.actions.update((p) => { p.settings.hotkeys = { enabled: true, bindings: { micMute: "Ctrl+Alt+M" } }; }); });
    await click(part("Kopieren"));
    await press("Tasten drücken");
    expect(runs("hotkeys.set")).toEqual([{ bindings: {} }]);
    await down({ key: "Control", code: "ControlLeft" });
    await down({ key: "Shift", code: "ShiftLeft" });
    await down({ key: "M", code: "KeyM" });
    expect(document.querySelector(".we-keys-now")!.textContent).toBe("Strg + Umschalt + M");
    expect(one("k").target).toBe("CTRL+C");
    await up({ key: "M", code: "KeyM" });
    expect(one("k")).toMatchObject({ type: "hotkey", target: "CTRL+SHIFT+M", label: "Strg + Umschalt + M" });
    expect(runs("hotkeys.set")).toEqual([{ bindings: {} }, { bindings: { micMute: "Ctrl+Alt+M" } }]);
  });
  it("Escape ends it and changes nothing; closing the editor meanwhile brings the shortcuts back as well", async () => {
    await open([keyed()]);
    await act(async () => { fakeDeck.actions.update((p) => { p.settings.hotkeys = { enabled: true, bindings: { micMute: "Ctrl+Alt+M" } }; }); });
    await click(part("Kopieren"));
    await press("Tasten drücken");
    await down({ key: "Escape", code: "Escape" });
    expect([one("k").target, !!queryByRole("button", "Tasten drücken"), closed.mock.calls.length]).toEqual(["CTRL+C", true, 0]);
    await press("Tasten drücken");
    cleanup();
    expect(runs("hotkeys.set")).toHaveLength(4);
    expect(runs("hotkeys.set").at(-1)).toEqual({ bindings: { micMute: "Ctrl+Alt+M" } });
  });
  it("Alt Gr is one key, a modifier alone waits, and a key nobody can send says so", async () => {
    await open([keyed()]);
    await click(part("Kopieren"));
    await press("Tasten drücken");
    await down({ key: "#", code: "Backslash" });
    expect(document.querySelector(".we-keys .we-hint")!.textContent).toBe("Diese Taste geht hier nicht. Nimm eine andere.");
    await down({ key: "Shift", code: "ShiftLeft" });
    await up({ key: "Shift", code: "ShiftLeft" });
    expect(document.querySelector(".we-keys .we-hint")!.textContent).toBe("Dazu gehört noch eine Taste.");
    await act(async () => { for (const init of [{ key: "Control", code: "ControlLeft" }, { key: "AltGraph", code: "AltRight" }]) window.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })); });
    await down({ key: "@", code: "KeyQ" });
    await up({ key: "@", code: "KeyQ" });
    expect(one("k").target).toBe("ALTGR+Q");
  });
  it("can be tapped on the screen in any order", async () => {
    for (const taps of [["Strg", "Umschalt", "M"], ["M", "Umschalt", "Strg", "Übernehmen"], ["K", "M", "Strg", "Umschalt", "Übernehmen"], ["Alt", "Alt", "M", "Strg", "Umschalt", "Übernehmen"]]) {
      await open([keyed()]);
      await click(part("Kopieren"));
      await press("Auf dem Bildschirm tippen");
      for (const one of taps) await press(one);
      expect(one("k").target, taps.join(" ")).toBe("CTRL+SHIFT+M");
      cleanup();
    }
  });
  it("can be tapped on the screen, and Windows' own ones are named", async () => {
    await open([keyed()]);
    await click(part("Kopieren"));
    await press("Auf dem Bildschirm tippen");
    await press("Win");
    await press("L");
    expect(one("k").target).toBe("WIN+L");
    expect(document.querySelector(".we-keys")!.textContent).toContain("Diese Tasten behält Windows für sich.");
  });
});

describe("several steps", () => {
  it("are chosen one after the other without leaving the shelf, five in five taps", async () => {
    await open([]);
    await area("Mehreres");
    await take("Selbst zusammenstellen");
    await take("Browser");
    await take("Editor");
    await area("PC");
    await take("Nicht stören");
    await press("Pause");
    await take("PC sperren");
    expect(list()).toHaveLength(1);
    expect(last().steps!.map((s) => s.type)).toEqual(["app", "app", "dnd", "wait", "power"]);
    expect(last()).toMatchObject({ label: "Browser", icon: png });
    await press("Weiter");
    expect(stepNames()).toEqual(["Browser", "Editor", "Nicht stören", "Pause", "PC sperren"]);
  });
  it("a tap counts at once, in the order of the taps; the icons come later, whichever is first, and are no step of their own", async () => {
    for (const turn of [(all: (() => void)[]) => all, (all: (() => void)[]) => [...all].reverse()]) {
      cleanup();
      await open();
      await area("Mehreres");
      await take("Selbst zusammenstellen");
      forgetPictures();
      const waiting: (() => void)[] = [];
      answers["programs.icon"] = () => new Promise((done) => { waiting.push(() => done(png)); });
      await click(tile("Browser"));
      await click(tile("Editor"));
      expect(list()).toHaveLength(4);
      expect(last().steps!.map((step) => step.target)).toEqual(["C:\\Apps\\browser.exe", "C:\\Apps\\editor.exe"]);
      expect(last().icon).toBeUndefined();
      for (const done of turn(waiting)) { await act(async () => { done(); }); await settle(); }
      expect(last()).toMatchObject({ label: "Browser", icon: png });
      await press("Rückgängig");
      expect(last()).toMatchObject({ target: "C:\\Apps\\browser.exe", icon: png });
      await press("Rückgängig");
      expect(list()).toHaveLength(3);
    }
  });
  it("a PC action stays the last one; a second one, or a thirteenth step, says why not", async () => {
    await open([{ id: "p", label: "Aus", type: "power", target: "lock" }]);
    await click(part("Aus"));
    await press("Danach noch etwas tun");
    await take("Nicht stören");
    expect(one("p").steps!.map((s) => s.type)).toEqual(["dnd", "power"]);
    await take("Energiesparen");
    expect([one("p").steps!.length, message()]).toEqual([2, "Nach „PC sperren“ kann nichts mehr kommen."]);
    for (let i = 0; i < 11; i++) await take("Nicht stören");
    expect([one("p").steps!.length, message()]).toEqual([12, "Mehr als 12 Schritte gehen nicht."]);
  });
  const chain = (): Shortcut => ({ id: "s", label: "Abend", type: "app", target: "", steps: [{ type: "dnd", target: "deck", value: "on" }, { type: "url", target: "https://example.com/" }, { type: "volume", target: "output", value: 20 }] });
  it("can be sorted by the keys, changed and removed; one left is an ordinary button again", async () => {
    await open([chain()]);
    await click(part("Abend"));
    await key(getByRole("button", "Schritt 1 verschieben: Nicht stören"), "ArrowDown");
    expect(one("s").steps!.map((s) => s.type)).toEqual(["url", "dnd", "volume"]);
    await press(/^Schritt 3: Lautstärke/);
    await press("Wie laut erhöhen");
    expect(one("s").steps![2]).toEqual({ type: "volume", target: "output", value: 25 });
    await press("Früher");
    expect(one("s").steps!.map((s) => s.type)).toEqual(["url", "volume", "dnd"]);
    await press("Example entfernen");
    await press("Nicht stören entfernen");
    expect(one("s")).toEqual({ id: "s", label: "Abend", type: "volume", target: "output", value: 25, sign: "volume" });
  });
  it("another step takes the place of one", async () => {
    await open([chain()]);
    await click(part("Abend"));
    await press("Schritt 2: Example, example.com");
    await press("Etwas anderes tun");
    await area("Apps");
    await take("Editor");
    expect([one("s").steps!.map((s) => s.type), stepNames()]).toEqual([["dnd", "app", "volume"], ["Nicht stören", "Editor", "Lautstärke"]]);
  });
  it("all pauses together stay below a minute", async () => {
    await open([{ ...chain(), steps: [{ type: "wait", target: "time", value: 30 }, { type: "wait", target: "time", value: 29 }, { type: "dnd", target: "deck", value: "on" }] }]);
    await click(part("Abend"));
    await press("Noch ein Schritt");
    await press("Pause");
    expect([one("s").steps!.length, message()]).toEqual([3, "Alle Pausen zusammen dürfen höchstens 60 Sekunden dauern."]);
  });
  it("ready-made ones are one tap", async () => {
    await open([]);
    await area("Mehreres");
    await take("Gute Nacht");
    expect(last()).toMatchObject({ label: "Gute Nacht", type: "app", target: "", sign: "moon", steps: [{ type: "dnd" }, { type: "sleeptimer" }, { type: "view", target: "standby" }] });
  });
});

describe("trying it out", () => {
  const chain = (): Shortcut => ({ id: "s", label: "Abend", type: "app", target: "", steps: [{ type: "dnd", target: "deck", value: "on" }, { type: "url", target: "https://example.com/" }, { type: "power", target: "shutdown" }] });
  const step = (index: number, state: string) => act(async () => { for (const handler of heard) handler({ id: "s", index, count: 2, state }); });
  it("runs it for real but never what ends the session, and says at each step how it went", async () => {
    await open([chain()]);
    let finish: (value: unknown) => void = () => undefined;
    answers["shortcut.try"] = () => new Promise((done) => { finish = done; });
    await click(part("Abend"));
    await press("Ausprobieren");
    expect(runs("shortcut.try")).toEqual([{ id: "s", label: "Abend", type: "app", target: "", steps: chain().steps!.slice(0, 2) }]);
    await step(0, "running");
    expect(cards()[0]!.dataset.state).toBe("running");
    await press("Stopp");
    expect(runs("shortcut.cancel")).toEqual([{ id: "s" }]);
    await act(async () => { finish([{ index: 0, state: "done" }, { index: 1, state: "failed", error: "Kein Browser da." }]); });
    await settle();
    expect(cards().map((li) => li.dataset.state)).toEqual(["done", "failed", undefined]);
    expect(getByRole("alert").textContent).toBe("Kein Browser da.");
    // From the one that failed on, not everything again.
    answers["shortcut.try"] = [{ index: 0, state: "done" }];
    await press("Ab hier noch mal");
    await settle();
    expect(runs("shortcut.try").at(-1)).toMatchObject({ id: "s", type: "url", target: "https://example.com/" });
    expect(cards().map((li) => li.dataset.state)).toEqual(["done", "done", undefined]);
  });
  it("is not offered for one that would only end the session; it says why", async () => {
    await open([{ id: "p", label: "Aus", type: "power", target: "shutdown" }]);
    await click(part("Aus"));
    expect((getByRole("button", "Ausprobieren") as HTMLButtonElement).disabled).toBe(true);
    expect(document.querySelector(".we-said")!.textContent).toBe("„Herunterfahren“ lässt sich hier nicht ausprobieren: Dein PC würde es wirklich tun.");
  });
  it("changes nothing, and what was tried is forgotten once the button does something else", async () => {
    await open([{ id: "v", label: "Leise", type: "volume", target: "output", value: 30 }]);
    answers["shortcut.try"] = [{ index: 0, state: "failed", error: "Kein Ausgabegerät gefunden." }];
    await click(part("Leise"));
    const before = fakeDeck.profile;
    await press("Ausprobieren");
    await settle();
    expect([getByRole("alert").textContent, fakeDeck.profile]).toEqual(["Kein Ausgabegerät gefunden.", before]);
    await press("Wie laut erhöhen");
    expect(queryByRole("alert")).toBeNull();
  });
});

describe("„Jedes Mal fragen“", () => {
  const row = () => getByRole("switch", "Jedes Mal fragen") as HTMLInputElement, inSight = () => !row().closest("details");
  it("is off, stands under „Mehr“, and in sight with several steps or when it ends the session", async () => {
    await open([web("a", "Wetter"), { id: "p", label: "Aus", type: "power", target: "shutdown" }, { id: "s", label: "Zwei", type: "app", target: "", steps: [{ type: "dnd", target: "deck", value: "on" }, { type: "media", target: "next" }] }]);
    for (const [name, seen] of [["Wetter", false], ["Aus", true], ["Zwei", true]] as const) { await click(part(name)); expect([name, inSight(), row().checked, row().disabled]).toEqual([name, seen, false, false]); }
    await click(row());
    expect(one("s").confirm).toBe(true);
    expect(document.querySelector(".we-switch-row small")!.textContent).toBe("Zeigt vor jedem Start, was gleich passiert.");
    await click(row());
    expect(one("s").confirm).toBeUndefined();
  });

  // reports/lane-steps.md 12.4: fails when keepForeign is not called on a save, or gets the profile from after the change.
  const foreign = (): Shortcut => ({ id: "f", label: "Aus Datei", type: "app", target: "", steps: [{ type: "url", target: "https://example.com/fremd", confirm: true, imported: true }, { type: "dnd", target: "deck", value: "on" }] });
  it("a step that came from a file keeps its mark whatever else is changed, also in a copy; one that does something else is the person's own", async () => {
    await open([foreign(), web("a", "Wetter")]);
    await click(part("Aus Datei"));
    await write("Name des Knopfs", "Abend");
    await key(getByRole("button", "Schritt 1 verschieben: Example"), "ArrowDown");
    const mark = (id: string) => one(id).steps?.find((s) => s.target.endsWith("fremd"))?.imported ?? one(id).imported;
    expect([one("f").label, one("f").steps![1]!.target, mark("f")]).toEqual(["Abend", "https://example.com/fremd", true]);
    await press("Knopf kopieren");
    expect(mark(last().id)).toBe(true);
    // Alone it is still the file's.
    await press("Nicht stören entfernen");
    expect(last()).toMatchObject({ type: "url", target: "https://example.com/fremd", confirm: true, imported: true });
    expect(document.querySelector(".we-switch-row small")!.textContent).toBe("Aus einer Datei: fragt nur beim ersten Start.");
    await write("Adresse", "example.com/eigen");
    expect(last()).toMatchObject({ target: "https://example.com/eigen" });
    expect([last().confirm, last().imported]).toEqual([undefined, undefined]);
    expect(mark("f")).toBe(true);
  });
  it("a foreign step whose mark got lost on the way is marked again with the next change of its button", async () => {
    const start = foreign();
    await open([start]);
    await click(part("Aus Datei"));
    // Steps built anew by a careless control: what they do is still the file's.
    const { doing } = await import("../actions/asking"), { changeShortcut } = await import("./shortcuts/shortcutDoc");
    await act(async () => { fakeDeck.actions.update((p) => changeShortcut(p, p, "f", (s) => ({ ...s, steps: s.steps!.map(({ type, target, value }) => ({ type, target, ...(value === undefined ? {} : { value }) })) }))); });
    expect(one("f").steps!.map((s) => [doing(s) === doing(start.steps![0]!), s.imported])).toEqual([[true, true], [false, undefined]]);
  });
});

describe("buttons for the program in front", () => {
  const gear = () => press("Ganze Karte einstellen"), row = () => getByRole("switch", "Eigene Shortcuts je Programm") as HTMLInputElement, everything = () => document.querySelector(".we-layer")!.textContent!;
  const pages = () => [...document.querySelectorAll('.we-pages [role="radio"]')].map((b) => b.textContent);
  it("are off, and nothing but the switch says that there is such a thing", async () => {
    await open();
    for (const name of ["Apps", "Öffnen", "Tasten", "PC", "Mehreres"]) { await area(name); expect(everything()).not.toMatch(/je Programm|Programm vorn/); }
    await click(part("Wetter"));
    await more();
    expect(everything()).not.toMatch(/je Programm|Programm vorn/);
    await gear();
    expect([row().checked, pages(), !!queryByRole("button", "Programm aussuchen")]).toEqual([false, [], false]);
    expect(own().config.programs).toBeUndefined();
  });
  it("opens on the page that was just showing: that of the program in front, else the usual one", async () => {
    const pages = [{ exe: "editor", name: "Editor", shortcuts: ["k"] }, { exe: "leer", name: "Leer", shortcuts: [] }], list = [web("a", "Wetter"), { ...web("k", "Nur im Editor"), own: true as const }];
    for (const [front, off, shown] of [["editor", undefined, "Nur im Editor"], ["leer", undefined, "Wetter"], ["browser", undefined, "Wetter"], ["editor", true, "Wetter"], [null, undefined, "Wetter"]] as const) {
      await open(list, { programs: pages, ...(off ? { programsOff: true } : {}) }, [], front);
      expect(allByRole("button").filter((b) => b.dataset.part).map((b) => nameOf(b).split(",")[0]), String(front)).toEqual([shown]);
      cleanup();
    }
  });
  it("a program begins with three fitting ones, has a page above the card, and keeps the usual buttons as they are", async () => {
    await open();
    await gear();
    await click(row());
    expect(own().config.programs).toEqual([]);
    await press("Programm aussuchen");
    await take("Editor");
    expect(own().config.programs).toEqual([{ exe: "editor", name: "Editor", shortcuts: [expect.any(String), expect.any(String), expect.any(String)] }]);
    const shown = () => own().config.programs![0]!.shortcuts.map((id) => one(id).label);
    expect([shown(), pages(), own().config.shortcutIds]).toEqual([["Kopieren", "Einfügen", "Rückgängig"], ["Alle anderen Programme", "Editor"], undefined]);
    // They belong to this place only: a card that shows all leaves them out.
    expect(own().config.programs![0]!.shortcuts.every((id) => one(id).own)).toBe(true);
    await area("PC");
    await take("PC sperren");
    expect([shown().at(-1), last().own]).toEqual(["PC sperren", true]);
    await click(part("Kopieren"));
    await press("Knopf löschen");
    expect([shown(), list().some(({ label }) => label === "Kopieren")]).toEqual([["Einfügen", "Rückgängig", "PC sperren"], false]);
    await area("Alle anderen Programme");
    expect(!!part("Wetter")).toBe(true);
    expect(!!part("Einfügen")).toBe(false);
  });
  it("switched off again: nothing of it is seen, but it is kept; removing a program takes its buttons along", async () => {
    await open([...three(), web("x", "Speichern", { own: true })], { programs: [{ exe: "editor", name: "Editor", shortcuts: ["x"] }] });
    expect(pages()).toEqual(["Alle anderen Programme", "Editor"]);
    await gear();
    await click(row());
    expect([own().config.programsOff, own().config.programs!.length, !!one("x"), pages()]).toEqual([true, 1, true, []]);
    expect(everything()).not.toContain("Editor");
    await click(row());
    expect([own().config.programsOff, pages()]).toEqual([undefined, ["Alle anderen Programme", "Editor"]]);
    await press("Editor entfernen");
    expect([own().config.programs, one("x")]).toEqual([[], undefined]);
    await press("Rückgängig");
    expect([own().config.programs!.length, !!one("x")]).toEqual([1, true]);
  });
});
describe("the whole card", () => {
  it("a program inside several steps keeps its start arguments and folder in reach", async () => {
    await open([{ id: "s", label: "Abend", type: "app", target: "", steps: [{ type: "dnd", target: "deck", value: "on" }, { type: "app", target: "C:\\Apps\\editor.exe" }] }]);
    await click(part("Abend"));
    await press(/^Schritt 2: Editor/);
    await act(async () => { document.querySelector<HTMLDetailsElement>(".we-step-more .we-fold")!.open = true; });
    const args = [...document.querySelectorAll<HTMLLabelElement>(".we-step-more label")].find((one) => one.textContent!.startsWith("Startargumente"))!.querySelector("input")!;
    await focus(args);
    await type(args, "--neu");
    await blur(args);
    expect(one("s").steps).toEqual([{ type: "dnd", target: "deck", value: "on" }, { type: "app", target: "C:\\Apps\\editor.exe", arguments: "--neu" }]);
  });
  it("shows its own choice, all, or a group, and the own choice is there again on the way back", async () => {
    await open([web("a", "Wetter", { group: "Info" }), web("b", "Karte")], { shortcutIds: ["b"] });
    await press("Ganze Karte einstellen");
    await area("Info");
    expect(own().config).toEqual({ shortcutIds: ["b"], shortcutGroup: "Info", shortcutShows: "group" });
    await area("Alle Shortcuts");
    expect([own().config, list().length]).toEqual([{ shortcutIds: ["b"], shortcutShows: "all" }, 2]);
    await area("Eigene Auswahl");
    expect(own().config).toEqual({ shortcutIds: ["b"] });
  });
});

describe("the way back", () => {
  it("every change is one step, and only the editor's own are taken back", async () => {
    await open();
    const before = fakeDeck.profile.shortcuts;
    await take("Browser");
    await click(part("Browser"));
    await press("Danach noch etwas tun");
    await take("Nicht stören");
    await press("Rückgängig");
    expect(last().steps).toBeUndefined();
    await press("Rückgängig");
    expect([fakeDeck.profile.shortcuts, own().config.shortcutIds]).toEqual([before, undefined]);
    expect((getByRole("button", "Rückgängig") as HTMLButtonElement).disabled).toBe(true);
    await press("Wiederholen");
    expect(last().label).toBe("Browser");
  });
  it("Escape goes back one thing at a time, then closes", async () => {
    await open();
    await click(part("Wetter"));
    await press("Danach noch etwas tun");
    await search("ton");
    const escape = () => act(async () => { document.querySelector(".we-layer")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    await escape();
    expect((document.querySelector(".we-search input") as HTMLInputElement).value).toBe("");
    await escape();
    expect(field("Name des Knopfs")).toBeTruthy();
    await escape();
    expect(document.querySelector(".we-search")).not.toBeNull();
    expect(closed).not.toHaveBeenCalled();
    await escape();
    await pause(450);
    expect(closed).toHaveBeenCalledOnce();
  });
  it("a button that was removed last can come back after „Fertig“, unless something changed since", async () => {
    await open();
    await click(part("Karte"));
    await press("Knopf löschen");
    await press("Fertig");
    const [text, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    expect([text, action!.label, labels()]).toEqual(["„Karte“ entfernt.", "Rückgängig", ["Wetter", "Notizen"]]);
    await act(async () => { action!.run(); });
    expect(labels()).toEqual(["Wetter", "Karte", "Notizen"]);
    await pause(20);
    expect(fakeDeck.actions.toast.mock.calls.at(-1)![0]).toBe("Rückgängig gemacht");
    await act(async () => { action!.run(); });
    await pause(20);
    expect(fakeDeck.actions.toast.mock.calls.at(-1)![0]).toBe("Die Karte wurde seitdem schon wieder geändert.");
  });
});
it("speaks English as well, with nothing left in German", async () => {
  setLanguage("en");
  await open();
  await click(part("Wetter"));
  const text = document.querySelector(".we-left")!.textContent!;
  for (const word of ["What a tap does", "Try it out", "More settings", "Do something else after it"]) expect(text).toContain(word);
  expect(text).not.toMatch(/[äöüß]|Knopf|Schritt/);
});
