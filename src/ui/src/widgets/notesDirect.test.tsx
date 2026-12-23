// Notes and checklists with the direct controls on a phone or tablet (lane L9t): a note on the card is one button – a
// tap opens a sheet with the whole note; a checklist shows the entries that fit whole, the rest behind "+N" in a sheet.
// With the right „Bedienen“ a plus adds tasks and notes and a tap ticks a task: the PC writes them (it is simulated here),
// until then the device shows them already. Without it a tap says where on the PC the right is. Everything else stays on
// the PC. The device gate's read-only box lets the direct controls through; phones and tablets show them at every size,
// the normal look only with „Knöpfe wie am PC“; and the PC's panel is unchanged. Invented data.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import type { RemoteTierName } from "../commands";
import { newDeviceLayout } from "../deviceLayouts";
import type { Checklist, Note } from "../featureConfig";
import { setLanguage } from "../i18n";
import { defaultProfile } from "../profile";
import { commandWay, refusedText } from "../remote/grants";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteGate } from "../remote/RemoteWidgets";
import { RemoteLinkContext } from "../remote/useLink";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle, type } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DeviceLayout, Widget } from "../types";
import { ChecklistWidget, NotesWidget } from "../NotesWidgets";
import { RefusalTextContext, WidgetFrame, WidgetGateContext } from "../widgetContext";
import { forgetDrafts } from "./NotesDirect";
import { forgetWaiting } from "./waitingEntries";

const notesWidget = (count = 1): Widget => ({ id: "w-notes", kind: "notes", x: 0, y: 0, w: 4, h: 2, config: {
  notes: [
    { id: "n1", title: "Einkaufen", text: "# Markt\n- Brot\n- [x] Milch\nÄpfel und **Birnen**", updated: 1 },
    { id: "n2", title: "Ideen", text: "Regal bauen", updated: 2 },
    { id: "n3", title: "Urlaub", text: "Koffer packen", updated: 3 },
  ].slice(0, count) } });
const checklist = (showDone = true): Widget => ({ id: "w-list", kind: "checklist", x: 0, y: 0, w: 4, h: 2, config: { showDone,
  lists: [{ id: "l1", title: "Wochenende", items: [
    { id: "i1", text: "Rasen mähen", done: true }, { id: "i2", text: "Fahrrad putzen", done: false }, { id: "i3", text: "Pflanzen gießen", done: false },
    { id: "i4", text: "Garage aufräumen", done: false }, { id: "i5", text: "Kuchen backen", done: false }] }] } });
/** A checklist with these tasks to do. */
const tasks = (...texts: string[]): Widget => ({ ...checklist(), config: { showDone: true, lists: [{ id: "l1", title: "Wochenende", items: texts.map((text, i) => ({ id: `t${i + 1}`, text, done: false })) }] } });
const link = (tier: RemoteTierName): RemoteLink => {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["notes"], secure: false,
    tier, name: "Demo-Pixel", lastConnected: null, everOpen: true, identify: null } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
};

interface Shown { role: HostRole; tier?: RemoteTierName; form?: DeviceLayout["form"]; controlMode?: DeviceLayout["controlMode"]; width?: number; height?: number }
let shown: Shown = { role: "remote" }, device = link("control");
/** The widget in a card of `width` × `height` px, through the device's gate on a phone or tablet. */
async function show(w: Widget, options: Shown) {
  shown = options;
  const { role, tier = "control", form = "phone", controlMode = "auto", width = 180, height = 160 } = options;
  asRole(role);
  device = link(tier);
  const profile = defaultProfile();
  profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), controlMode }];
  fakeDeck.reset({ profile });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await draw(w);
}
/** Draws the widget (again: the PC's profile brought it as it is now). */
async function draw(w: Widget) {
  const content = <WidgetFrame widget={w}>{w.kind === "notes" ? <NotesWidget widget={w} /> : <ChecklistWidget widget={w} />}</WidgetFrame>;
  await render(<div className="app"><div className="grid-stack-item-content"><header className="widget-title-bar" />
    {shown.role === "panel" ? content : <RemoteLinkContext.Provider value={device}><RefusalTextContext.Provider value={(method) => refusedText(device.get(), commandWay(method, device.get()))}>
      <WidgetGateContext.Provider value={RemoteGate}>{content}</WidgetGateContext.Provider></RefusalTextContext.Provider></RemoteLinkContext.Provider>}
  </div></div>);
}
const card = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const line = () => document.querySelector<HTMLElement>(".widget-title-bar")!;
const sheet = () => document.querySelector<HTMLElement>(".widget-sheet");
const readOnlyBox = () => document.querySelector<HTMLFieldSetElement>("fieldset.remote-readonly");
const buttons = (scope: ParentNode = card()) => allByRole("button", scope).map(nameOf);
const rows = (scope: ParentNode = card()) => allByRole("checkbox", scope).map((row) => `${row.getAttribute("aria-checked") === "true" ? "✓ " : ""}${nameOf(row)}`);
const field = () => getByRole("textbox", "Neue Aufgabe", sheet()!) as HTMLInputElement;
/** Types a task and presses Enter (a form's own submit). */
async function enter(text: string) {
  await type(field(), text);
  await act(async () => { field().form!.requestSubmit(); });
  await settle();
}

/** The PC, simulated: it takes what the device sends into the widget, answers, and its next profile (`bring`) shows it.
 * `takes = false`: it refuses; `hold()`: it answers only after the function this gives is called. */
function pc(w: Widget) {
  let wait: Promise<void> | null = null, n = 0;
  const sent: [string, unknown][] = [], desk = { sent, takes: true, widget: structuredClone(w), bring: () => draw(structuredClone(desk.widget)),
    hold: () => { let go!: () => void; wait = new Promise((resolve) => { go = resolve; }); return async () => { await act(async () => { go(); await wait; }); wait = null; await settle(); }; } };
  fakeDeck.actions.run.mockImplementation(async (method, args) => {
    sent.push([method, args]);
    if (wait) await wait;
    if (!desk.takes) { fakeDeck.actions.toast("Der PC hat nicht geantwortet."); return undefined; }
    const { config } = desk.widget, id = `pc-${++n}`;
    if (method === "notes.add") {
      const { title = "", text } = args as { title?: string; text: string };
      (config.notes ??= [] as Note[]).push({ id, title, text, updated: n });
      return { id };
    }
    const lists = (config.lists ??= [] as Checklist[]), { list: wanted } = args as { list?: string };
    if (method === "lists.add" && !lists.length) lists.push({ id: "pc-list", title: "Aufgaben", items: [] });
    const list = lists.find((l) => l.id === wanted) ?? lists[0];
    if (method === "lists.add") { list.items.push({ id, text: (args as { text: string }).text, done: false }); return { list: list.id, id }; }
    const { item, done } = args as { item: string; done: boolean };
    list.items.find((i) => i.id === item)!.done = done;
    return true;
  });
  return desk;
}
const refusal = "Der PC hat nicht geantwortet.";

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); forgetWaiting(); forgetDrafts(); vi.restoreAllMocks(); vi.useRealTimers(); asRole("panel"); });

describe("notes", () => {
  it("are unchanged on the PC's panel: no direct note, nothing measured or marked", async () => {
    await show(notesWidget(), { role: "panel" });
    expect(document.querySelector(".notes-widget")).not.toBeNull();
    expect(document.querySelector(".notes-direct")).toBeNull();
    expect(card().dataset.controlStyle).toBeUndefined();
  });

  it("open the whole note in a sheet with a tap on a phone, read-only", async () => {
    await show(notesWidget(), { role: "remote" });
    expect(card().dataset.controlStyle).toBe("direct");
    // The gate's read-only box lets the direct controls through (they edit nothing).
    expect(readOnlyBox()?.disabled).toBe(false);
    const note = getByRole("button", "Einkaufen ganz lesen");
    expect(note.textContent).toContain("Brot");
    await click(note);
    expect(sheet()?.getAttribute("aria-labelledby")).toBeTruthy();
    expect(getByRole("dialog", "Einkaufen")).not.toBeNull();
    expect(sheet()!.textContent).toContain("Äpfel und Birnen");
    // Its ticks show their state and change nothing.
    const tick = getByRole("checkbox", "Milch", sheet()!);
    expect(tick.getAttribute("aria-checked")).toBe("true");
    await click(tick);
    expect(fakeDeck.actions.update).not.toHaveBeenCalled();
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
    await click(getByRole("button", "Schließen"));
    expect(sheet()).toBeNull();
  });

  it("show the other notes behind \"+N\", all of them in the sheet", async () => {
    // All three, a little lower than usual; a flat card has room for one of them.
    await show(notesWidget(3), { role: "remote", tier: "view" });
    expect(buttons()).toEqual(["Einkaufen ganz lesen", "Ideen ganz lesen", "Urlaub ganz lesen"]);
    cleanup();
    await show(notesWidget(3), { role: "remote", tier: "view", height: 90 });
    expect(buttons()).toEqual(["Einkaufen ganz lesen", "2 weitere anzeigen"]);
    await click(getByRole("button", "2 weitere anzeigen"));
    expect(getByRole("dialog", "Notizen")).not.toBeNull();
    expect([...sheet()!.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Einkaufen", "Ideen", "Urlaub"]);
    expect(sheet()!.textContent).toContain("Koffer packen");
    expect(buttons(sheet()!)).toEqual(["Schließen"]);
  });

  it("stand side by side on a wide card, the one chosen on this device first", async () => {
    localStorage.setItem("emberdeck-note-w-notes", JSON.stringify("n2"));
    await show(notesWidget(3), { role: "remote", tier: "view", form: "tablet", width: 420, height: 180 });
    expect(buttons()).toEqual(["Ideen ganz lesen", "Einkaufen ganz lesen", "Urlaub ganz lesen"]);
  });

  it("look the same on a tablet card with room; the normal look comes with „Knöpfe wie am PC“, read-only without the right", async () => {
    await show(notesWidget(), { role: "remote", form: "tablet", width: 420, height: 260 });
    expect(card().dataset.controlStyle).toBe("direct");
    cleanup();
    await show(notesWidget(), { role: "remote", tier: "view", form: "tablet", controlMode: "buttons", width: 420, height: 260 });
    expect(card().dataset.controlStyle).toBe("normal");
    expect(document.querySelector(".notes-direct")).toBeNull();
    expect(readOnlyBox()?.disabled).toBe(true);
    expect(queryByRole("button", "Neue Notiz")).toBeNull();
  });

  it("never open the editor on a device, also with the normal look (a tap on the text)", async () => {
    for (const role of ["remote", "preview"] as const) {
      await show(notesWidget(), { role, form: "tablet", controlMode: "buttons", width: 420, height: 260 });
      await click(document.querySelector(".note-read")!);
      expect(queryByRole("dialog")).toBeNull();
      expect(document.querySelector("textarea")).toBeNull();
      // Nor does it offer to: the pencil belongs to the PC.
      expect(queryByRole("button", /bearbeiten/)).toBeNull();
      cleanup();
    }
    // The PC's panel still writes there.
    await show(notesWidget(), { role: "panel", width: 420, height: 260 });
    await click(document.querySelector(".note-read")!);
    expect(document.querySelector("textarea")).not.toBeNull();
  });

  describe("with the right „Bedienen“", () => {
    const text = () => getByRole("textbox", "Notiztext", sheet()!) as HTMLTextAreaElement;
    const save = () => getByRole("button", "Speichern", sheet()!) as HTMLButtonElement;

    it("have a plus: a new note with a text and, if wanted, a heading, which then stands first", async () => {
      const w = notesWidget(3);
      await show(w, { role: "remote", height: 90, width: 220 });
      const desk = pc(w);
      expect(buttons()).toEqual(["Einkaufen ganz lesen", "2 weitere anzeigen", "Neue Notiz"]);
      await click(getByRole("button", "Neue Notiz"));
      expect(getByRole("dialog", "Neue Notiz")).not.toBeNull();
      expect(document.activeElement).toBe(text());
      expect(save().disabled).toBe(true);
      await type(text(), "  ");
      expect(save().disabled).toBe(true);
      await type(text(), "Zelt lüften\n- [ ] Heringe zählen");
      await type(getByRole("textbox", "Überschrift der Notiz", sheet()!), "Camping");
      await click(save());
      expect(desk.sent).toEqual([["notes.add", { widget: "w-notes", title: "Camping", text: "Zelt lüften\n- [ ] Heringe zählen" }]]);
      expect(sheet()).toBeNull();
      expect(document.activeElement).toBe(getByRole("button", "Neue Notiz"));
      await desk.bring();
      expect(buttons()[0]).toBe("Camping ganz lesen");
      // The next one starts empty; without a heading it is sent without one.
      await click(getByRole("button", "Neue Notiz"));
      expect(text().value).toBe("");
      await type(text(), "Reifen prüfen");
      await click(save());
      expect(desk.sent[1]).toEqual(["notes.add", { widget: "w-notes", text: "Reifen prüfen" }]);
    });

    it("stay in the form when the PC does not take them, and keep what was written", async () => {
      const w = notesWidget();
      await show(w, { role: "remote" });
      const desk = pc(w);
      desk.takes = false;
      await click(getByRole("button", "Neue Notiz"));
      await type(text(), "Reifen prüfen");
      await click(save());
      expect(fakeDeck.actions.toast).toHaveBeenCalledWith(refusal);
      expect(text().value).toBe("Reifen prüfen");
      expect(save().disabled).toBe(false);
      // Closed and opened again (or the phone turned): still there.
      await click(getByRole("button", "Schließen"));
      await click(getByRole("button", "Neue Notiz"));
      expect(text().value).toBe("Reifen prüfen");
      desk.takes = true;
      await click(save());
      expect(sheet()).toBeNull();
    });

    it("are sent once, however often „Speichern“ is tapped", async () => {
      const w = notesWidget();
      await show(w, { role: "remote" });
      const desk = pc(w), go = desk.hold();
      await click(getByRole("button", "Neue Notiz"));
      await type(text(), "Reifen prüfen");
      await click(save());
      expect(save().disabled).toBe(true);
      await click(save());
      await go();
      expect(desk.sent).toHaveLength(1);
      expect(sheet()).toBeNull();
    });

    it("can be written from the sheets, too, and an empty card is one button for the first one", async () => {
      await show(notesWidget(3), { role: "remote", height: 90 });
      await click(getByRole("button", "2 weitere anzeigen"));
      expect(buttons(sheet()!)).toEqual(["Neue Notiz", "Schließen"]);
      await click(getByRole("button", "Neue Notiz", sheet()!));
      expect(getByRole("dialog", "Neue Notiz")).not.toBeNull();
      cleanup();
      const w = { ...notesWidget(0), config: {} };
      await show(w, { role: "remote" });
      const desk = pc(w);
      expect(buttons()).toEqual(["Noch keine Notizen. Neue Notiz"]);
      expect(card().textContent).not.toContain("Am PC einrichten.");
      await click(getByRole("button", "Noch keine Notizen. Neue Notiz"));
      await type(text(), "Reifen prüfen");
      await click(save());
      await desk.bring();
      expect(buttons()).toEqual(["Notiz ganz lesen", "Neue Notiz"]);
    });

    it("say at once when there are as many as a widget holds", async () => {
      const w = notesWidget();
      w.config.notes = Array.from({ length: 12 }, (_, i) => ({ id: `n${i}`, title: `Notiz ${i + 1}`, text: "Text", updated: i }));
      await show(w, { role: "remote", width: 220, height: 90 });
      await click(getByRole("button", "Neue Notiz"));
      expect(sheet()).toBeNull();
      expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Mehr als 12 Notizen passen nicht in das Widget. Löschen geht am PC.");
    });

    it("have the plus also with „Knöpfe wie am PC“, small and large", async () => {
      for (const [width, height] of [[420, 260], [200, 160]]) {
        await show(notesWidget(2), { role: "remote", form: "tablet", controlMode: "buttons", width, height });
        expect(readOnlyBox()?.disabled).toBe(false);
        await click(getByRole("button", "Neue Notiz", card()));
        expect(getByRole("dialog", "Neue Notiz")).not.toBeNull();
        cleanup();
      }
    });

    it("show the plus in the preview, where it does nothing", async () => {
      await show(notesWidget(), { role: "preview" });
      await click(getByRole("button", "Neue Notiz"));
      expect(sheet()).toBeNull();
      expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    });
  });
});

describe("checklists", () => {
  it("are unchanged on the PC's panel", async () => {
    await show(checklist(), { role: "panel" });
    expect(document.querySelector(".checklist-widget")).not.toBeNull();
    expect(document.querySelector(".checklist-direct")).toBeNull();
    expect(card().dataset.controlStyle).toBeUndefined();
  });

  describe("without the right „Bedienen“", () => {
    const way = "Für dieses Gerät nicht freigegeben – am PC unter Handy & Tablet → „Demo-Pixel“ → Einstellungen → Rechte → Bedienen freigeben.";
    const view = { role: "remote", tier: "view" } as const;

    it("show the entries that fit whole and the rest behind \"+N\"", async () => {
      await show(checklist(), { ...view, height: 120 });
      expect(card().dataset.controlStyle).toBe("direct");
      expect(readOnlyBox()?.disabled).toBe(false);
      // 120 px of list hold three rows of two short lines, "+N" stands beside the last one; what is still to do comes first.
      expect(rows()).toEqual(["Fahrrad putzen", "Pflanzen gießen", "Garage aufräumen"]);
      await click(getByRole("button", "2 weitere anzeigen"));
      expect(getByRole("dialog", "Wochenende")).not.toBeNull();
      expect(allByRole("checkbox", sheet()!)).toHaveLength(5);
      expect(sheet()!.textContent).toContain("1 von 5 erledigt");
    });

    it("have no plus and no field, and say where on the PC the right is instead of ticking", async () => {
      await show(checklist(), { ...view, height: 120 });
      expect(queryByRole("button", "Neue Aufgabe")).toBeNull();
      const said = () => document.querySelector<HTMLElement>(".check-direct-said");
      // A live region that is there before anything is said (screen readers announce changes of an existing one).
      expect(said()?.getAttribute("role")).toBe("status");
      expect(said()?.textContent).toBe("");
      const row = getByRole("checkbox", "Fahrrad putzen");
      expect(row.getAttribute("aria-readonly")).toBe("true");
      await click(row);
      expect(row.getAttribute("aria-checked")).toBe("false");
      expect(fakeDeck.actions.run).not.toHaveBeenCalled();
      expect(fakeDeck.actions.update).not.toHaveBeenCalled();
      expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way);
      expect(said()?.textContent).toBe(way);
      // In the sheet (a modal: the card is hidden from screen readers then) it has its own.
      await click(getByRole("button", "2 weitere anzeigen"));
      expect(queryByRole("textbox")).toBeNull();
      expect(sheet()!.textContent).toContain("Abhaken und neue Aufgaben: Am PC unter Handy & Tablet → „Demo-Pixel“ → Einstellungen → Rechte → Bedienen freigeben.");
      const inSheet = sheet()!.querySelector<HTMLElement>(".check-direct-said")!;
      expect(inSheet.getAttribute("role")).toBe("status");
      await click(getByRole("checkbox", "Kuchen backen", sheet()!));
      // Said again: every second time with a no-break space at its end, so the region changes and is read once more.
      expect(inSheet.textContent).toBe(`${way}\u00a0`);
    });

    it("stand a little closer together where all of them fit so", async () => {
      await show(checklist(), { ...view, height: 150 });
      expect(allByRole("checkbox")).toHaveLength(5);
      expect(queryByRole("button", /weitere anzeigen/)).toBeNull();
    });

    it("show the one entry a card has room for, \"+N\" beside it", async () => {
      await show(checklist(), { ...view, height: 44 });
      expect(rows()).toEqual(["Fahrrad putzen"]);
      expect(getByRole("button", "4 weitere anzeigen")).not.toBeNull();
    });

    it("keep the body at its own size while a card just turned still shows the entries of before", async () => {
      // Content higher than its box: a widget without the shared list would step down to a smaller level and stay there.
      vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(400);
      await show(checklist(), { ...view, form: "tablet", height: 148 });
      expect(document.querySelector<HTMLElement>("[data-fit]")!.dataset.fit).toBe("full");
      expect(allByRole("checkbox")).toHaveLength(3);
      expect(getByRole("button", "2 weitere anzeigen")).not.toBeNull();
    });

    it("draw no entries before the list is measured (no whole list for a frame)", async () => {
      await show(checklist(), { ...view, height: 0 });
      expect(allByRole("checkbox")).toEqual([]);
      expect(queryByRole("button", /weitere anzeigen/)).toBeNull();
    });
  });

  it("open every list of the widget from the card's title line, also when all tasks are on the card", async () => {
    const w = checklist();
    w.config.lists!.push({ id: "l2", title: "Garten", items: [{ id: "g1", text: "Hecke schneiden", done: false }] });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(44);
    await show(w, { role: "remote", height: 400 });
    expect(allByRole("checkbox")).toHaveLength(5);
    await click(getByRole("button", "Wochenende: Alle zeigen. 1 von 5 erledigt"));
    expect(getByRole("checkbox", "Hecke schneiden", sheet()!)).not.toBeNull();
  });

  it("say how many tasks are done in the card's title line, also when there is nothing more to open", async () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(33);
    await show(checklist(), { role: "remote", height: 400 });
    expect(buttons(line())).toEqual(["Neue Aufgabe"]);
    expect(line().querySelector("[aria-hidden]")!.textContent).toBe("1/5");
    expect(line().querySelector(".sr-only")!.textContent).toBe("1 von 5 erledigt");
    cleanup();
    await show(checklist(), { role: "remote", tier: "view", height: 80 });
    expect(getByRole("button", "3 weitere anzeigen. 1 von 5 erledigt", line()).textContent).toBe("1/5");
    // A list without tasks has nothing to count.
    cleanup();
    await show(tasks(), { role: "remote", tier: "view", height: 400 });
    expect(line().textContent).toBe("");
  });

  it("say when everything is done or nothing is noted yet, instead of an empty card", async () => {
    const w = checklist(false);
    w.config.lists![0].items.forEach((item) => { item.done = true; });
    for (const tier of ["view", "control"] as const) {
      await show(w, { role: "remote", tier });
      expect(document.querySelector(".checklist-direct")!.textContent).toContain("Alles erledigt.");
      cleanup();
    }
    await show(tasks(), { role: "remote", tier: "view" });
    expect(document.querySelector(".checklist-direct")!.textContent).toContain("Noch keine Aufgaben.");
  });

  it("leave done entries out on the card when the PC hides them", async () => {
    await show(checklist(false), { role: "remote", height: 400 });
    expect(rows()).toEqual(["Fahrrad putzen", "Pflanzen gießen", "Garage aufräumen", "Kuchen backen"]);
    expect(queryByRole("button", /weitere anzeigen/)).toBeNull();
  });

  it("look the same on a tablet card with room; the normal look comes with „Knöpfe wie am PC“", async () => {
    await show(checklist(), { role: "remote", form: "tablet", width: 420, height: 300 });
    expect(card().dataset.controlStyle).toBe("direct");
    cleanup();
    await show(checklist(), { role: "remote", tier: "view", form: "tablet", controlMode: "buttons", width: 420, height: 300 });
    expect(card().dataset.controlStyle).toBe("normal");
    expect(document.querySelector(".checklist-direct")).toBeNull();
    expect(readOnlyBox()?.disabled).toBe(true);
    // Nothing that belongs to the PC alone, and nothing to add with.
    expect(queryByRole("textbox")).toBeNull();
    expect(buttons()).toEqual([]);
  });

  describe("with the right „Bedienen“", () => {
    it("have rows of a finger's height and a plus, which opens the sheet with the cursor in the field", async () => {
      await show(checklist(), { role: "remote", height: 120, width: 220 });
      expect(rows()).toEqual(["Fahrrad putzen", "Pflanzen gießen"]);
      expect(getByRole("checkbox", "Fahrrad putzen").getAttribute("aria-readonly")).toBeNull();
      expect(buttons()).toEqual(["3 weitere anzeigen", "Neue Aufgabe"]);
      await click(getByRole("button", "Neue Aufgabe"));
      expect(getByRole("dialog", "Wochenende")).not.toBeNull();
      expect(document.activeElement).toBe(field());
      expect(rows(sheet()!)).toEqual(["✓ Rasen mähen", "Fahrrad putzen", "Pflanzen gießen", "Garage aufräumen", "Kuchen backen"]);
      // "+N" opens the same sheet to read and tick: no keyboard comes up.
      await click(getByRole("button", "Schließen"));
      await click(getByRole("button", "3 weitere anzeigen"));
      expect(document.activeElement).toBe(sheet());
      expect(field()).not.toBeNull();
    });

    it("show a new task at once, keep the field open for the next one, and give the focus back", async () => {
      const w = tasks("Brot");
      await show(w, { role: "remote" });
      const desk = pc(w), go = desk.hold();
      await click(getByRole("button", "Neue Aufgabe"));
      const add = getByRole("button", "Hinzufügen", sheet()!) as HTMLButtonElement;
      expect(add.disabled).toBe(true);
      await enter("  Milch ");
      expect(rows(sheet()!)).toEqual(["Brot", "Milch"]);
      expect([field().value, document.activeElement]).toEqual(["", field()]);
      // On its way it has no name on the PC yet, so it cannot be ticked.
      await click(getByRole("checkbox", "Milch", sheet()!));
      expect(rows(sheet()!)).toEqual(["Brot", "Milch"]);
      await type(field(), "Eier");
      expect(add.disabled).toBe(false);
      await click(add);
      expect(rows(sheet()!)).toEqual(["Brot", "Milch", "Eier"]);
      expect([field().value, document.activeElement]).toEqual(["", field()]);
      // The first one is still waiting for its answer.
      expect(desk.sent).toEqual([["lists.add", { widget: "w-list", list: "l1", text: "Milch" }]]);
      await go();
      expect(desk.sent[1]).toEqual(["lists.add", { widget: "w-list", list: "l1", text: "Eier" }]);
      await desk.bring();
      expect(rows(sheet()!)).toEqual(["Brot", "Milch", "Eier"]);
      await click(getByRole("button", "Schließen"));
      expect(rows()).toEqual(["Brot", "Milch", "Eier"]);
      expect(document.activeElement).toBe(getByRole("button", "Neue Aufgabe"));
      expect(fakeDeck.actions.update).not.toHaveBeenCalled();
    });

    it("take a task back when the PC does not confirm it, say so, and give its text back", async () => {
      const w = tasks("Brot");
      await show(w, { role: "remote" });
      const desk = pc(w);
      desk.takes = false;
      await click(getByRole("button", "Neue Aufgabe"));
      await enter("Milch");
      expect(fakeDeck.actions.toast).toHaveBeenCalledWith(refusal);
      expect(rows(sheet()!)).toEqual(["Brot"]);
      expect(field().value).toBe("Milch");
      // Closed and opened again it is still there.
      await click(getByRole("button", "Schließen"));
      await click(getByRole("button", "Neue Aufgabe"));
      expect(field().value).toBe("Milch");
      // Not over what was typed meanwhile.
      const go = desk.hold();
      await enter("Milch");
      await type(field(), "Ei");
      await go();
      expect(field().value).toBe("Ei");
      desk.takes = true;
      await enter("Milch");
      expect([rows(sheet()!), field().value]).toEqual([["Brot", "Milch"], ""]);
    });

    it("make the first list with the first task: the empty card is one button", async () => {
      for (const w of [{ ...checklist(), config: {} }, tasks()]) {
        await show(w, { role: "remote" });
        const desk = pc(w);
        expect(buttons()).toEqual(["Noch keine Aufgaben. Neue Aufgabe"]);
        expect(card().textContent).not.toContain("Am PC einrichten.");
        await click(getByRole("button", "Noch keine Aufgaben. Neue Aufgabe"));
        expect(document.activeElement).toBe(field());
        await enter("Brot");
        await enter("Milch");
        expect(rows(sheet()!)).toEqual(["Brot", "Milch"]);
        const list = w.config.lists ? { list: "l1" } : {};
        expect(desk.sent).toEqual([["lists.add", { widget: "w-list", ...list, text: "Brot" }], ["lists.add", { widget: "w-list", ...list, text: "Milch" }]]);
        await desk.bring();
        expect(getByRole("dialog", w.config.lists ? "Wochenende" : "Aufgaben")).not.toBeNull();
        expect(rows(sheet()!)).toEqual(["Brot", "Milch"]);
        // What opened the sheet is gone: the focus goes to the card's plus.
        await click(getByRole("button", "Schließen"));
        expect(rows()).toEqual(["Brot", "Milch"]);
        expect(document.activeElement).toBe(getByRole("button", "Neue Aufgabe"));
        cleanup();
      }
    });

    it("tick with a tap, on the card and in the sheet; the row keeps its place for a moment, a refused tick goes back", async () => {
      vi.useFakeTimers();
      const w = checklist();
      await show(w, { role: "remote", height: 120 });
      const desk = pc(w);
      expect(rows()).toEqual(["Fahrrad putzen", "Pflanzen gießen"]);
      await click(getByRole("checkbox", "Fahrrad putzen"));
      expect(rows()).toEqual(["✓ Fahrrad putzen", "Pflanzen gießen"]);
      expect(desk.sent).toEqual([["lists.tick", { widget: "w-list", list: "l1", item: "i2", done: true }]]);
      await desk.bring();
      expect(rows()).toEqual(["✓ Fahrrad putzen", "Pflanzen gießen"]);
      await act(async () => { vi.advanceTimersByTime(2500); });
      expect(rows()).toEqual(["Pflanzen gießen", "Garage aufräumen"]);
      await click(getByRole("button", "3 weitere anzeigen"));
      await click(getByRole("checkbox", "Fahrrad putzen", sheet()!));
      expect(rows(sheet()!)[1]).toBe("Fahrrad putzen");
      expect(desk.sent[1]).toEqual(["lists.tick", { widget: "w-list", list: "l1", item: "i2", done: false }]);
      desk.takes = false;
      await click(getByRole("checkbox", "Kuchen backen", sheet()!));
      await settle();
      expect(rows(sheet()!)[4]).toBe("Kuchen backen");
      expect(fakeDeck.actions.toast).toHaveBeenCalledWith(refusal);
    });

    it("tick on the smallest card as well: its sign ticks, the rest opens everything", async () => {
      const w = checklist();
      await show(w, { role: "remote", width: 130, height: 50 });
      const desk = pc(w);
      expect([rows(), buttons()]).toEqual([["Fahrrad putzen"], ["Fahrrad putzen. 4 weitere anzeigen"]]);
      await click(getByRole("checkbox", "Fahrrad putzen"));
      expect(rows()).toEqual(["✓ Fahrrad putzen"]);
      expect(desk.sent).toHaveLength(1);
      await click(getByRole("button", "Fahrrad putzen. 4 weitere anzeigen"));
      expect(allByRole("checkbox", sheet()!)).toHaveLength(5);
    });

    it("keep a task just ticked in sight for a moment where the PC hides done ones", async () => {
      vi.useFakeTimers();
      const w = checklist(false);
      await show(w, { role: "remote", height: 400 });
      pc(w);
      await click(getByRole("checkbox", "Pflanzen gießen"));
      expect(rows()).toEqual(["Fahrrad putzen", "✓ Pflanzen gießen", "Garage aufräumen", "Kuchen backen"]);
      await act(async () => { vi.advanceTimersByTime(2500); });
      expect(rows()).toEqual(["Fahrrad putzen", "Garage aufräumen", "Kuchen backen"]);
    });

    it("let the number of the card jump after a new task, which may stand behind it", async () => {
      vi.useFakeTimers();
      const w = checklist();
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(33);
      await show(w, { role: "remote", height: 100 });
      const desk = pc(w);
      expect(buttons(line())).toEqual(["3 weitere anzeigen. 1 von 5 erledigt", "Neue Aufgabe"]);
      await click(getByRole("button", "Neue Aufgabe", line()));
      await enter("Zelt lüften");
      await desk.bring();
      expect(document.querySelector("[data-pop]")).toBeNull();
      await click(getByRole("button", "Schließen"));
      expect(line().querySelector("[data-pop]")!.textContent).toBe("1/6");
      await act(async () => { vi.advanceTimersByTime(1500); });
      expect(document.querySelector("[data-pop]")).toBeNull();
      // Only read: nothing jumps.
      await click(getByRole("button", "4 weitere anzeigen. 1 von 6 erledigt", line()));
      await click(getByRole("button", "Schließen"));
      expect(document.querySelector("[data-pop]")).toBeNull();
    });

    it("let the person choose the list for a new task where there are several", async () => {
      const w = checklist();
      w.config.lists!.push({ id: "l2", title: "Garten", items: [{ id: "g1", text: "Hecke schneiden", done: false }] });
      await show(w, { role: "remote" });
      const desk = pc(w);
      await click(getByRole("button", "2 weitere anzeigen"));
      const choice = getByRole("group", "Neue Aufgabe in", sheet()!), chosen = () => allByRole("button", choice).map((b) => [nameOf(b), b.getAttribute("aria-pressed")]);
      const headings = () => [...sheet()!.querySelectorAll("h3")].map((h) => h.textContent);
      expect(chosen()).toEqual([["Wochenende", "true"], ["Garten", "false"]]);
      expect([nameOf(sheet()!), headings()]).toEqual(["Wochenende", ["Garten"]]);
      await click(getByRole("button", "Garten", choice));
      expect(chosen()).toEqual([["Wochenende", "false"], ["Garten", "true"]]);
      // The sheet's head names the list that gets the task: above a keyboard on a phone held sideways only the head is seen.
      expect([nameOf(sheet()!), headings()]).toEqual(["Garten", ["Wochenende", "Garten"]]);
      expect(sheet()!.querySelector(".widget-sheet-subtitle")!.textContent).toBe("0 von 1 erledigt");
      await enter("Laub harken");
      expect(rows(sheet()!).slice(-2)).toEqual(["Hecke schneiden", "Laub harken"]);
      expect(desk.sent).toEqual([["lists.add", { widget: "w-list", list: "l2", text: "Laub harken" }]]);
    });

    it("say that a list is full instead of pushing anything out", async () => {
      await show(tasks(...Array.from({ length: 150 }, (_, i) => `Aufgabe ${i + 1}`)), { role: "remote", width: 220 });
      await click(getByRole("button", "Neue Aufgabe"));
      expect([field().disabled, field().placeholder]).toEqual([true, "Liste ist voll"]);
    });

    it("work with „Knöpfe wie am PC“ as well: rows to tick and the plus, nothing that belongs to the PC alone", async () => {
      const w = checklist();
      await show(w, { role: "remote", form: "tablet", controlMode: "buttons", width: 420, height: 300 });
      const desk = pc(w);
      expect(card().dataset.controlStyle).toBe("normal");
      expect(readOnlyBox()?.disabled).toBe(false);
      expect(buttons()).toEqual(["Neue Aufgabe"]);
      expect(queryByRole("textbox")).toBeNull();
      await click(getByRole("checkbox", "Fahrrad putzen"));
      expect(desk.sent).toEqual([["lists.tick", { widget: "w-list", list: "l1", item: "i2", done: true }]]);
      expect(rows()[1]).toBe("✓ Fahrrad putzen");
      await click(getByRole("button", "Neue Aufgabe"));
      await enter("Zelt lüften");
      expect(rows(sheet()!)).toContain("Zelt lüften");
      expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    });

    it("show the plus in the preview, where nothing is sent and no field takes text", async () => {
      await show(checklist(), { role: "preview", height: 120, width: 220 });
      await click(getByRole("button", "Neue Aufgabe"));
      expect(sheet()).toBeNull();
      await click(getByRole("checkbox", "Fahrrad putzen"));
      expect(rows()[0]).toBe("Fahrrad putzen");
      expect(fakeDeck.actions.run).not.toHaveBeenCalled();
      expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    });

    it("say it in English, too", async () => {
      setLanguage("en");
      try {
        await show(checklist(), { role: "remote", height: 120, width: 220 });
        expect(buttons()).toEqual(["Show 3 more", "New task"]);
        await click(getByRole("button", "New task"));
        expect(getByRole("button", "Add", sheet()!)).not.toBeNull();
        cleanup();
        await show(checklist(), { role: "remote", tier: "view", height: 120 });
        await click(getByRole("button", "Show 2 more"));
        expect(sheet()!.textContent).toContain("Ticking and new tasks: Enable it on the PC under Phone & tablet → “Demo-Pixel” → Settings → Rights → Control.");
      } finally { setLanguage("de"); }
    });
  });
});
