// The same list and note on a card of the PC and on a phone's and a tablet's own pages (happy-dom with the real profile, no
// host): what is written in one card right before its window closes or its page goes is in all of them, once. Invented data.
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../bridge", async (original) => ({ ...(await original<object>()), ...(await import("../test/deskHost")).deskBridge }));
import { useProfile } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import type { Checklist, Note } from "../featureConfig";
import { ChecklistWidget, NotesWidget } from "../NotesWidgets";
import { host, resetHost } from "../test/deskHost";
import { cleanup, click, getByRole, type } from "../test/dom";
import { open, own, pc, phone, profile } from "../test/studioDesk";
import type { Page, Profile, Widget } from "../types";

const list = (): Checklist => ({ id: "l1", title: "Einkauf", items: [{ id: "i1", text: "Milch", done: false }] });
const note = (): Note => ({ id: "n1", title: "Idee", text: "Regal", updated: 5 });
const cards = (owner: string): Widget[] => [{ id: `${owner}-list`, kind: "checklist", x: 0, y: 0, w: 4, h: 3, config: { lists: [list()] } }, { id: `${owner}-notes`, kind: "notes", x: 4, y: 0, w: 4, h: 3, config: { notes: [note()] } }];
const page = (id: string, owner: string): Page => ({ id, name: "Eins", widgets: cards(owner) });
const shared = () => pc([own({ pages: [page("own-1", "phone")] }), own({ id: "dl-two", form: "tablet", pages: [page("two-1", "tablet")] })], (p) => { p.layouts.standard = [page("p1", "pc")]; });
const owners = ["pc", "phone", "tablet"];
const said = (id: string, p: Profile = profile) => allPages(p).flatMap((all) => all.widgets).find((w) => w.id === id)!.config;
/** What the PC has saved. (`said` without a profile looks at the running one, so nothing saved yet must not get there.) */
const kept = () => { expect(host.saved, "the PC has saved").toBeDefined(); return host.saved as unknown as Profile; };
/** What every card says, in the running interface and as it was saved. */
const everywhere = <T,>(what: (owner: string, p: Profile) => T) => [profile, kept()].flatMap((p) => owners.map((owner) => what(owner, p)));

function Card({ id }: { id: string }) {
  const widget = allPages(useProfile()).flatMap((all) => all.widgets).find((w) => w.id === id)!;
  return <section data-card={id}>{widget.kind === "notes" ? <NotesWidget widget={widget} /> : <ChecklistWidget widget={widget} />}</section>;
}
/** Two of the cards; `leave`: the page with the first one goes. */
let leave: () => void;
function Cards({ first, second }: { first: string; second: string }) {
  const [here, setHere] = useState(true);
  leave = () => setHere(false);
  return <>{here && <Card id={first} />}<Card id={second} /></>;
}
const show = async (first: string, second: string, width: number, height: number) => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await open([phone({ layoutId: "dl-own" })], { from: shared(), show: <Cards first={first} second={second} /> });
};
const inCard = (id: string) => document.querySelector<HTMLElement>(`[data-card="${id}"]`)!;
const enter = async (field: HTMLElement, text: string) => { await type(field, text); await act(async () => { (field as HTMLInputElement).form!.requestSubmit(); }); };

describe("a list or note that is on several cards", () => {
  beforeEach(resetHost);
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

  it("has two tasks added right after each other once, also when the window closes at once", async () => {
    for (const [first, second] of [["pc-list", "phone-list"], ["phone-list", "pc-list"]]) {
      host.saved = undefined;
      await show(first, second, 200, 160);
      // Stepped: on a busy PC the profile was saved between the two, and the test looked at that.
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      await click(getByRole("button", "Neue Aufgabe", inCard(first)));
      const field = getByRole("textbox", "Neue Aufgabe");
      await enter(field, "Brot");
      await enter(field, "Brot");
      await click(getByRole("button", "Schließen"));
      await act(async () => { await vi.advanceTimersByTimeAsync(450); }); // the profile is saved
      const ids = said("pc-list").lists![0].items.map((item) => item.id);
      expect(new Set(ids).size).toBe(3);
      expect(everywhere((owner, p) => said(`${owner}-list`, p).lists![0].items.map((item) => [item.id, item.text]))).toEqual(Array(6).fill([["i1", "Milch"], [ids[1], "Brot"], [ids[2], "Brot"]]));
      cleanup();
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it("has the task and the name typed right before the page goes", async () => {
    await show("pc-list", "phone-list", 420, 300);
    await click(getByRole("button", "Liste bearbeiten", inCard("pc-list")));
    await type(getByRole("textbox", "Name der Liste"), "Markt");
    await enter(getByRole("textbox", "Neue Aufgabe", inCard("pc-list")), "Brot");
    await type(getByRole("textbox", "Name der Liste"), "Wochenmarkt");
    await act(async () => leave());
    expect(owners.map((owner) => said(`${owner}-list`).lists!.map((l) => [l.title, ...l.items.map((item) => item.text)]))).toEqual(Array(3).fill([["Wochenmarkt", "Milch", "Brot"]]));
  });

  it("has what was typed in a note right before its window closes or its page goes", async () => {
    await show("pc-notes", "phone-notes", 420, 300);
    await click(getByRole("button", "Idee bearbeiten", inCard("pc-notes")));
    await type(getByRole("textbox", "Notiztext"), "Regal, Balkon");
    await click(getByRole("button", "Fertig"));
    expect(owners.map((owner) => said(`${owner}-notes`).notes!.map((n) => n.text))).toEqual(Array(3).fill(["Regal, Balkon"]));
    await click(getByRole("button", "Idee bearbeiten", inCard("pc-notes")));
    await type(getByRole("textbox", "Notiztext"), "Regal, Balkon, Keller");
    await act(async () => leave());
    expect(owners.map((owner) => said(`${owner}-notes`).notes!.map((n) => n.text))).toEqual(Array(3).fill(["Regal, Balkon, Keller"]));
  });
});
