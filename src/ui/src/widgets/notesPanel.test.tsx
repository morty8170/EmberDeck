// Checklists and notes on the PC's own cards (happy-dom, no host): a plus where there is no field for a new task, and
// nothing a phone adds is lost while the same card is being written in. Invented data; nothing is laid out here, so every
// size is told.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { useProfile } from "../DeckContext";
import { limits, type Checklist, type Note } from "../featureConfig";
import { setLanguage } from "../i18n";
import { ChecklistWidget, NotesWidget } from "../NotesWidgets";
import { defaultProfile } from "../profile";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle, type } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Widget, WidgetConfig } from "../types";

const list = (): Checklist => ({ id: "l1", title: "Einkauf", items: [{ id: "i1", text: "Milch", done: true }, { id: "i2", text: "Eier", done: false }] });
const note = (): Note => ({ id: "n1", title: "Idee", text: "Regal", updated: 5 });
const inProfile = (id = "card") => fakeDeck.profile.layouts.standard[0].widgets.find((w) => w.id === id)!.config;
const tasks = () => inProfile().lists?.flatMap((l) => l.items.map((i) => `${i.done ? "✓ " : ""}${i.text}`));
const texts = () => inProfile().notes?.map((n) => n.text);

function Card({ kind }: { kind: "checklist" | "notes" }) {
  const widget = useProfile().layouts.standard[0].widgets.find((w) => w.id === "card")!;
  return kind === "notes" ? <NotesWidget widget={widget} /> : <ChecklistWidget widget={widget} />;
}
/** The card with `width` × `height` px for what it shows. */
async function show(kind: "checklist" | "notes", config: WidgetConfig, width = 420, height = 300) {
  const profile = defaultProfile();
  profile.layouts.standard = [{ ...profile.layouts.standard[0], widgets: [{ id: "card", kind, x: 0, y: 0, w: 4, h: 3, config } as Widget] }];
  fakeDeck.reset({ profile });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<Card kind={kind} />);
}
/** A phone's entry, as the host's event writes it into the profile. */
const fromPhone = (change: (config: WidgetConfig) => void) => act(async () => { fakeDeck.actions.update((p) => change(p.layouts.standard[0].widgets.find((w) => w.id === "card")!.config)); });
const bread = () => fromPhone((c) => c.lists![0].items.push({ id: "i9", text: "Brot", done: false }));
const buttons = (scope?: ParentNode) => allByRole("button", scope).map(nameOf);
const pause = (ms: number) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); });

describe("a checklist on the PC", () => {
  it("has a plus on small and very small cards, which opens the list with the cursor in the field", async () => {
    for (const [width, height, around] of [[118, 84, ["1 von 2 erledigt. Eier", "Neue Aufgabe"]], [200, 160, ["Neue Aufgabe", "Liste bearbeiten"]]] as const) {
      await show("checklist", { lists: [list()] }, width, height);
      expect(buttons()).toEqual(around);
      const plus = getByRole("button", "Neue Aufgabe");
      expect(plus.parentElement!.closest("button")).toBeNull();
      await click(plus);
      const sheet = getByRole("dialog"), field = getByRole("textbox", "Neue Aufgabe", sheet) as HTMLInputElement;
      expect(document.activeElement).toBe(field);
      await type(field, "Brot");
      await act(async () => { field.form!.requestSubmit(); });
      await settle();
      expect(tasks()).toEqual(["✓ Milch", "Eier", "Brot"]);
      // Ready for the next one.
      expect([field.value, document.activeElement === field]).toEqual(["", true]);
      cleanup();
    }
  });

  it("keeps its field on large cards, without a second plus", async () => {
    await show("checklist", { lists: [list()] });
    expect(getByRole("textbox", "Neue Aufgabe")).not.toBeNull();
    expect(buttons()).toEqual(["Liste bearbeiten", "Bildschirmtastatur", "Hinzufügen"]);
  });

  it("keeps what a phone adds while its tasks are being changed, before the next key and after it", async () => {
    await show("checklist", { lists: [list()] });
    await click(getByRole("button", "Liste bearbeiten"));
    const milk = () => allByRole("textbox").find((el) => (el as HTMLInputElement).value.startsWith("Milch"))!;
    await type(milk(), "Milch, 2 l");
    await bread();
    await fromPhone((c) => { c.lists![0].items[1].done = true; });
    // Typing pauses: what is saved now was typed before the phone's entry came.
    await pause(620);
    expect(tasks()).toEqual(["✓ Milch, 2 l", "✓ Eier", "Brot"]);
    await type(milk(), "Milch, 3 l");
    await click(getByRole("button", "Bearbeiten beenden"));
    expect(tasks()).toEqual(["✓ Milch, 3 l", "✓ Eier", "Brot"]);
  });

  it("keeps it in the sheet of a small card as well, together with the name being typed there", async () => {
    await show("checklist", { lists: [list()] }, 200, 160);
    await click(getByRole("button", "Neue Aufgabe"));
    await type(getByRole("textbox", "Name der Liste"), "Wochenmarkt");
    await bread();
    expect((getByRole("textbox", "Name der Liste") as HTMLInputElement).value).toBe("Wochenmarkt");
    await pause(620);
    expect([inProfile().lists![0].title, tasks()]).toEqual(["Wochenmarkt", ["✓ Milch", "Eier", "Brot"]]);
  });

  it("follows the profile while nothing is written in it", async () => {
    await show("checklist", { lists: [list()] });
    await bread();
    expect(allByRole("checkbox").map(nameOf)).toEqual(["Milch", "Eier", "Brot"]);
    await act(async () => { fakeDeck.actions.undo(); });
    expect(allByRole("checkbox").map(nameOf)).toEqual(["Milch", "Eier"]);
  });

  it("brings a task added here into view, the cursor stays in the field; a phone's moves nothing", async () => {
    const seen = new Set<string>();
    const proto = HTMLElement.prototype as { scrollIntoView: (options?: unknown) => void }, was = proto.scrollIntoView;
    proto.scrollIntoView = function (this: HTMLElement, options) { seen.add(`${this.textContent} ${(options as ScrollIntoViewOptions).behavior}`); };
    try {
      await show("checklist", { lists: [list()] });
      const field = getByRole("textbox", "Neue Aufgabe") as HTMLInputElement;
      field.focus();
      await type(field, "Obst");
      await act(async () => { field.form!.requestSubmit(); });
      await pause(80);
      expect([[...seen], document.activeElement === field]).toEqual([["Obst smooth"], true]);
      await bread();
      await pause(80);
      expect([seen.size, tasks()]).toEqual([1, ["✓ Milch", "Eier", "Obst", "Brot"]]);
      // Without motion where the person asked for less.
      document.body.classList.add("reduce-motion");
      await type(field, "Käse");
      await act(async () => { field.form!.requestSubmit(); });
      await pause(80);
      expect([...seen]).toEqual(["Obst smooth", "Käse auto"]);
    } finally { proto.scrollIntoView = was; document.body.classList.remove("reduce-motion"); }
  });

  it("names the plus in English, too", async () => {
    setLanguage("en");
    await show("checklist", { lists: [list()] }, 118, 84);
    expect(buttons()).toEqual(["1 of 2 done. Eier", "New task"]);
  });
});

describe("notes on the PC", () => {
  it("have a plus on small cards, which opens a new note to write", async () => {
    await show("notes", { notes: [note()] }, 200, 120);
    expect(buttons()).toEqual(["Neue Notiz", "Idee bearbeiten"]);
    await click(getByRole("button", "Neue Notiz"));
    const editor = getByRole("dialog");
    await type(getByRole("textbox", "Notiztext", editor), "Balkon");
    await click(getByRole("button", "Fertig", editor));
    expect(texts()).toEqual(["Regal", "Balkon"]);
  });

  it("leave the plus out where there is no room for another note", async () => {
    await show("notes", { notes: Array.from({ length: limits.notes }, (_, i) => ({ ...note(), id: `n${i}` })) }, 200, 120);
    expect(queryByRole("button", "Neue Notiz")).toBeNull();
  });

  it("save a tick in the card at once, so a phone's note right after it does not undo it", async () => {
    await show("notes", { notes: [{ ...note(), text: "- [ ] Regal" }] });
    await click(getByRole("checkbox", "Regal"));
    expect(texts()).toEqual(["- [x] Regal"]);
    await fromPhone((c) => { c.notes!.push({ id: "n9", title: "", text: "Vom Handy", updated: 9 }); });
    await pause(820);
    expect(texts()).toEqual(["- [x] Regal", "Vom Handy"]);
  });

  it("keep a phone's note while one of them is being written, before the next key and after it", async () => {
    await show("notes", { notes: [note()] });
    await click(getByRole("button", "Idee bearbeiten"));
    const field = () => getByRole("textbox", "Notiztext");
    await type(field(), "Regal und Balkon");
    await fromPhone((c) => { c.notes!.push({ id: "n9", title: "", text: "Vom Handy", updated: 9 }); });
    await pause(820);
    expect(texts()).toEqual(["Regal und Balkon", "Vom Handy"]);
    await type(field(), "Regal, Balkon");
    await click(getByRole("button", "Fertig"));
    expect(texts()).toEqual(["Regal, Balkon", "Vom Handy"]);
  });
});
