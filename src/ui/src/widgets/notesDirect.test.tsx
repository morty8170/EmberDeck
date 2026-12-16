// Notes and checklists with the direct controls on a phone or tablet (lane L9t): a note on the card is one button – a
// tap opens a sheet with the whole note; a checklist shows the entries that fit whole, the rest behind "+N" in a sheet.
// A device reads them and never edits them (no host command changes a widget's configuration from a device), so ticking
// an entry says that it is done on the PC. The device gate's read-only box lets the direct controls through; a tablet
// card with room keeps the normal look; and the PC's panel is unchanged. Invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile } from "../profile";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteGate } from "../remote/RemoteWidgets";
import { RemoteLinkContext } from "../remote/useLink";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DeviceLayout, Widget } from "../types";
import { ChecklistWidget, NotesWidget } from "../NotesWidgets";
import { WidgetFrame, WidgetGateContext } from "../widgetContext";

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
const link = (): RemoteLink => {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["notes"], secure: false,
    tier: "control", name: "Demo-Pixel", lastConnected: null, everOpen: true, identify: null } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
};

/** The widget in a card of `width` × `height` px, through the device's gate on a phone or tablet. */
async function show(w: Widget, { role, form = "phone", width = 180, height = 160 }: { role: HostRole; form?: DeviceLayout["form"]; width?: number; height?: number }) {
  asRole(role);
  const profile = defaultProfile();
  profile.deviceLayouts = [newDeviceLayout(form, "Gerät")];
  fakeDeck.reset({ profile });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  const content = <WidgetFrame widget={w}>{w.kind === "notes" ? <NotesWidget widget={w} /> : <ChecklistWidget widget={w} />}</WidgetFrame>;
  await render(<div className="app"><div className="grid-stack-item-content">
    {role === "panel" ? content : <RemoteLinkContext.Provider value={link()}><WidgetGateContext.Provider value={RemoteGate}>{content}</WidgetGateContext.Provider></RemoteLinkContext.Provider>}
  </div></div>);
}
const card = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const sheet = () => document.querySelector<HTMLElement>(".widget-sheet");
const readOnlyBox = () => document.querySelector<HTMLFieldSetElement>("fieldset.remote-readonly");

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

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
    await click(getByRole("button", "Schließen"));
    expect(sheet()).toBeNull();
  });

  it("show the other notes behind \"+N\", all of them in the sheet", async () => {
    await show(notesWidget(3), { role: "remote" });
    await click(getByRole("button", "2 weitere anzeigen"));
    expect(getByRole("dialog", "Notizen")).not.toBeNull();
    expect([...sheet()!.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Einkaufen", "Ideen", "Urlaub"]);
    expect(sheet()!.textContent).toContain("Koffer packen");
  });

  it("keep the normal, read-only look on a tablet card with room", async () => {
    await show(notesWidget(), { role: "remote", form: "tablet", width: 420, height: 260 });
    expect(card().dataset.controlStyle).toBe("normal");
    expect(document.querySelector(".notes-direct")).toBeNull();
    expect(readOnlyBox()?.disabled).toBe(true);
  });

  it("never open the editor on a device, also with the normal look (a tap on the text)", async () => {
    for (const role of ["remote", "preview"] as const) {
      await show(notesWidget(), { role, form: "tablet", width: 420, height: 260 });
      await click(document.querySelector(".note-read")!);
      expect(queryByRole("dialog")).toBeNull();
      expect(document.querySelector("textarea")).toBeNull();
      cleanup();
    }
    // The PC's panel still writes there.
    await show(notesWidget(), { role: "panel", width: 420, height: 260 });
    await click(document.querySelector(".note-read")!);
    expect(document.querySelector("textarea")).not.toBeNull();
  });
});

describe("checklists", () => {
  it("are unchanged on the PC's panel", async () => {
    await show(checklist(), { role: "panel" });
    expect(document.querySelector(".checklist-widget")).not.toBeNull();
    expect(document.querySelector(".checklist-direct")).toBeNull();
    expect(card().dataset.controlStyle).toBeUndefined();
  });

  it("show the entries that fit whole and the rest behind \"+N\" on a phone", async () => {
    await show(checklist(), { role: "remote" });
    expect(card().dataset.controlStyle).toBe("direct");
    expect(readOnlyBox()?.disabled).toBe(false);
    // 160 px of list hold three rows of 44 px: two entries and the "+N".
    const rows = allByRole("checkbox");
    expect(rows.map((r) => [r.textContent, r.getAttribute("aria-checked")])).toEqual([["Rasen mähen", "true"], ["Fahrrad putzen", "false"]]);
    await click(getByRole("button", "3 weitere anzeigen"));
    expect(getByRole("dialog", "Wochenende")).not.toBeNull();
    expect(allByRole("checkbox", sheet()!)).toHaveLength(5);
    expect(sheet()!.textContent).toContain("1 von 5 erledigt");
  });

  it("say that ticking is done on the PC instead of changing a list a device cannot save", async () => {
    await show(checklist(), { role: "remote" });
    const said = () => document.querySelector<HTMLElement>(".check-direct-said");
    // A live region that is there before anything is said (screen readers announce changes of an existing one).
    expect(said()?.getAttribute("role")).toBe("status");
    expect(said()?.textContent).toBe("");
    const row = getByRole("checkbox", "Fahrrad putzen");
    expect(row.getAttribute("aria-readonly")).toBe("true");
    await click(row);
    expect(row.getAttribute("aria-checked")).toBe("false");
    expect(fakeDeck.actions.update).not.toHaveBeenCalled();
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Abhaken geht nur am PC.");
    expect(said()?.textContent).toBe("Abhaken geht nur am PC.");
    // In the sheet (a modal: the card is hidden from screen readers then) it has its own.
    await click(getByRole("button", "3 weitere anzeigen"));
    const inSheet = sheet()!.querySelector<HTMLElement>(".check-direct-said")!;
    expect(inSheet.getAttribute("role")).toBe("status");
    await click(getByRole("checkbox", "Kuchen backen", sheet()!));
    // Said again: every second time with a no-break space at its end, so the region changes and is read once more.
    expect(inSheet.textContent).toBe("Abhaken geht nur am PC. ");
  });

  it("show the one entry a card has room for, \"+N\" beside it", async () => {
    await show(checklist(), { role: "remote", height: 44 });
    expect(allByRole("checkbox").map((r) => r.textContent)).toEqual(["Rasen mähen"]);
    expect(getByRole("button", "4 weitere anzeigen")).not.toBeNull();
  });

  it("draw no entries before the list is measured (no whole list for a frame)", async () => {
    await show(checklist(), { role: "remote", height: 0 });
    expect(allByRole("checkbox")).toEqual([]);
    expect(queryByRole("button", /weitere anzeigen/)).toBeNull();
  });

  it("leave done entries out on the card when the PC hides them", async () => {
    await show(checklist(false), { role: "remote", height: 400 });
    expect(allByRole("checkbox").map((r) => r.textContent)).toEqual(["Fahrrad putzen", "Pflanzen gießen", "Garage aufräumen", "Kuchen backen"]);
    expect(queryByRole("button", /weitere anzeigen/)).toBeNull();
  });

  it("keep the normal look on a tablet card with room", async () => {
    await show(checklist(), { role: "remote", form: "tablet", width: 420, height: 300 });
    expect(card().dataset.controlStyle).toBe("normal");
    expect(document.querySelector(".checklist-direct")).toBeNull();
    expect(readOnlyBox()?.disabled).toBe(true);
  });
});
