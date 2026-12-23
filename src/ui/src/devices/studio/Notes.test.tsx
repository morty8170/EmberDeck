// The quiet notes at the lower end of the left column (Notes.tsx) on the real profile: why the devices do not reach the PC,
// cards a device leaves out when it is held upright, an arrangement two devices share, and what an update arranged anew. Each
// says what is the matter and what can be done about it, and goes when it is no longer so.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../../bridge", async (original) => ({ ...(await original<object>()), ...(await import("../../test/deskHost")).deskBridge }));

import type { RemoteStatus } from "../../commands";
import { toFinePage } from "../../gridUnit";
import { setLanguage } from "../../i18n";
import { host, resetHost } from "../../test/deskHost";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole } from "../../test/dom";
import { deck, kinds, layoutOf, now, open, own, pc, phone, press, profile, room, second, statusOf, tell, texts, widget } from "../../test/studioDesk";
import type { Page } from "../../types";
import { boxesOf, unplaced } from "../layout/follow";
import { addPage } from "../layout/model";
import { openPairingEvent } from "../openDeviceCenter";
import { Notes } from "./Notes";

const show = <Notes />;
const notes = () => document.querySelector<HTMLElement>(".st-notes")!;
const buttons = (scope: ParentNode = notes()) => allByRole("button", scope).map(nameOf);
/** What a button asks the window for. */
async function event(name: string, button: HTMLElement) {
  const asked = vi.fn();
  window.addEventListener(name, asked);
  await click(button);
  window.removeEventListener(name, asked);
  return asked.mock.calls.map(([e]) => (e as CustomEvent).detail);
}

beforeEach(resetHost);
afterEach(() => { cleanup(); vi.useRealTimers(); setLanguage("de"); });

describe("why the devices do not reach the PC", () => {
  const asleep = phone({ connected: false }), closed = { listening: false, reason: "publicProfile", category: "public" } as const;

  it("names the reason of a stopped server and the way to the settings, until it listens again", async () => {
    await open([asleep], { over: closed, show });
    const hint = getByRole("status", undefined, notes());
    expect(hint.textContent).toContain("Eingeschaltet, aber noch nicht erreichbar: Das Netzwerk ist in Windows „Öffentlich“.");
    expect(buttons(hint)).toEqual(["Einstellungen öffnen", "Es klappt nicht?"]);
    expect(await event("emberdeck:open-settings", getByRole("button", "Einstellungen öffnen", hint))).toEqual(["remote"]);
    await tell([phone()], { listening: true, reason: null, category: "private" });
    expect(notes().childElementCount).toBe(0);
  });

  it("says that devices on the USB cable go on working while only the Wi-Fi does not reach the PC", async () => {
    const usb: RemoteStatus["usb"] = { enabled: true, listening: true, reason: null, adb: "ok", source: "path", devices: [], reverse: true };
    await open([asleep], { over: { ...closed, usb }, show });
    expect(notes().textContent).toContain("Per USB-Kabel verbundene Geräte funktionieren weiter.");
    await tell([asleep], { usb: statusOf([]).usb });
    expect(notes().textContent).toContain("Eingeschaltet, aber noch nicht erreichbar");
    expect(notes().textContent).not.toContain("USB-Kabel");
  });

  it("keeps the note after the PC's address changed until the next pairing", async () => {
    await open([asleep], { over: { addressChangedAt: "2026-12-13T09:00:00Z" }, show });
    const hint = getByRole("note", undefined, notes());
    expect(hint.textContent).toContain("Die Adresse des PCs hat sich geändert.");
    expect(await event(openPairingEvent, getByRole("button", "Gerät koppeln", hint))).toHaveLength(1);
    // The host clears it with the next pairing.
    await tell([asleep], { addressChangedAt: null });
    expect(notes().childElementCount).toBe(0);
  });

  it("says that paused devices stay paired while EmberDeck shows on the second screen only", async () => {
    await open([asleep], { over: { usage: "panel", listening: false, reason: "off" }, show });
    expect(getByRole("status", undefined, notes()).textContent).toContain("Aus. EmberDeck zeigt nur auf dem zweiten Bildschirm. Gekoppelte Geräte sind pausiert und bleiben gekoppelt.");
    expect(buttons()).toEqual(["Einstellungen öffnen"]);
  });

  it("a server that has just been started is worth a note only when it takes long", async () => {
    vi.useFakeTimers();
    await open([asleep], { over: { listening: false, reason: null }, show });
    await act(async () => { vi.advanceTimersByTime(3900); });
    expect(notes().childElementCount).toBe(0);
    await act(async () => { vi.advanceTimersByTime(200); });
    expect(getByRole("status", undefined, notes()).textContent).toContain("Startet …");
    await tell([phone()], { listening: true });
    expect(notes().childElementCount).toBe(0);
  });

  it("says when the state of the PC cannot be read, and reads it again", async () => {
    await open([], { unread: true, show });
    expect(getByRole("alert", undefined, notes()).textContent).toContain("Der Stand von Handy & Tablet ließ sich nicht lesen.");
    host.status = statusOf([phone()]);
    await click(getByRole("button", "Erneut lesen", notes()));
    expect(queryByRole("alert")).toBeNull();
    expect(room.device?.name).toBe("Testgerät");
  });
});

describe("a card the device leaves out upright", () => {
  /** Arranged before every card had its place on both sides: three large cards fill the page upright. */
  const full = (more: Page["widgets"] = []): Page => ({ id: "own-1", name: "Eigene", widgets: [widget("c-clock", "clock", 0, 0, 4, 3, { x: 0, y: 0, w: 6, h: 4 }), widget("c-sensors", "sensors", 4, 0, 4, 3, { x: 0, y: 4, w: 6, h: 4 }),
    widget("c-media", "media", 8, 0, 4, 3, { x: 0, y: 8, w: 6, h: 4 }), widget("c-timer", "timer", 0, 3, 3, 3), ...more] });
  const volume = () => widget("c-volume", "volume", 3, 3, 3, 3);
  const mine = phone({ layoutId: "dl-own" }), at = (pages: Page[], over = {}) => ({ from: pc([own({ pages, ...over })]), show });
  const places = (index = 0, side: "portrait" | "landscape" = "portrait") => boxesOf(room.studio.set.pages[index], side);

  it("is named with its page and side; “Platz machen” gives it one, in one step", async () => {
    await open([mine], at([full()]));
    const before = places(), turned = places(0, "landscape");
    expect(getByRole("note", undefined, notes()).textContent).toContain("Im Hochformat passt „Timer“ nicht auf „Eigene“.");
    expect(buttons()).toEqual(["Platz machen", "Auf eine neue Seite"]);
    await now(() => room.studio.turn("landscape"));
    await click(getByRole("button", "Platz machen"));
    // It stands upright now, with the card chosen: that is where something happened.
    expect([room.studio.side, room.studio.selected, texts()]).toEqual(["portrait", "c-timer", ["Im Hochformat hat jetzt alles Platz."]]);
    expect(places().map((box) => box.id)).toContain("c-timer");
    expect(places(0, "landscape")).toEqual(turned);
    expect(notes().childElementCount).toBe(0);
    await press();
    expect(places()).toEqual(before);
    expect(buttons()).toEqual(["Platz machen", "Auf eine neue Seite"]);
  });

  it("goes to a new page with the others that have none; the page it leaves stays as it is upright", async () => {
    await open([mine], at([full([volume()])]));
    const before = places();
    expect(getByRole("note", undefined, notes()).textContent).toContain("Im Hochformat passen 2 Widgets nicht auf „Eigene“: Timer, Lautstärke.");
    await click(getByRole("button", "Auf eine neue Seite"));
    expect(kinds()).toEqual([["clock", "sensors", "media"], ["timer", "volume"]]);
    expect([room.studio.page, room.studio.selected, texts()]).toEqual([1, "c-timer", ["Im Hochformat hat jetzt alles Platz."]]);
    expect(places()).toEqual(before);
    expect(room.studio.set.pages.flatMap((page) => unplaced(page, "portrait"))).toEqual([]);
    expect(notes().childElementCount).toBe(0);
    await press();
    expect(kinds()).toEqual([["clock", "sensors", "media", "timer", "volume"]]);
  });

  it("is told about a page that is not shown too, and only beside the pages", async () => {
    await open([mine], at([{ id: "own-0", name: "Zuerst", widgets: [widget("c-notes", "notes", 0, 0)] }, full()]));
    expect(notes().textContent).toContain("Im Hochformat passt „Timer“ nicht auf „Eigene“.");
    await now(() => room.setHalf("settings"));
    expect(notes().childElementCount).toBe(0);
    await now(() => room.setHalf("design"));
    await click(getByRole("button", "Platz machen"));
    expect(room.studio.page).toBe(1);
  });

  it("is no news on a device that is never held upright, unless one looks at that side", async () => {
    await open([mine], at([full()], { orientation: "landscape" }));
    expect([room.studio.side, notes().childElementCount]).toEqual(["landscape", 0]);
    await now(() => room.studio.turn("portrait"));
    expect(notes().textContent).toContain("Im Hochformat passt „Timer“ nicht auf „Eigene“.");
  });

  it("has only the way that is open, else the note says what helps", async () => {
    // Six wide cards never share a page upright.
    const six = Array.from({ length: 6 }, (_, i) => widget(`c-${i}`, "agents", i % 3 * 4, i < 3 ? 0 : 3, 4, 3, i < 4 ? { x: 0, y: i * 3, w: 6, h: 3 } : undefined));
    const pages: Page[] = [{ id: "own-1", name: "Eigene", widgets: six }];
    await open([mine], at(pages));
    expect(buttons()).toEqual(["Auf eine neue Seite"]);
    let set = room.studio.set;
    while (set.pages.length < 12) set = addPage(set)!.set;
    await now(() => room.apply(set));
    expect(buttons()).toEqual([]);
    expect(notes().textContent).toContain("Entferne dort ein Widget oder verschiebe eines auf eine andere Seite.");
  });

  it("speaks English as well", async () => {
    setLanguage("en");
    await open([mine], { from: pc([own({ pages: [full([volume()])] })], (p) => { p.settings.language = "en"; }), show });
    expect(notes().textContent).toContain("In portrait, 2 widgets do not fit on “Eigene”: Timer, Volume.");
    expect(buttons()).toEqual(["Make room", "Move to a new page"]);
  });
});

describe("an arrangement of two devices", () => {
  const both = () => open([phone({ layoutId: "dl-own" }), second({ layoutId: "dl-own", connected: false })], { from: pc([own()]), show });

  it("says so; “Nur für dieses Gerät” gives this one a copy", async () => {
    await both();
    expect(getByRole("note", undefined, notes()).textContent).toContain("Diese Anordnung gilt für 2 Geräte.");
    await now(() => room.setHalf("settings"));
    expect(notes().childElementCount).toBe(0);
    await now(() => room.setHalf("design"));
    await click(getByRole("button", "Nur für dieses Gerät"));
    expect(room.layout!.id).not.toBe("dl-own");
    expect(kinds()).toEqual(kinds(layoutOf().pages!));
    expect(notes().childElementCount).toBe(0);
  });

  it("can be shared again with the message's button", async () => {
    await both();
    await click(getByRole("button", "Nur für dieses Gerät"));
    expect(texts()).toEqual(["„Testgerät“ hat jetzt eine eigene Kopie. Änderungen gelten nur noch für dieses Gerät."]);
    await press();
    expect([room.layout!.id, room.sharedBy, profile.deviceLayouts!.map((l) => l.id)]).toEqual(["dl-own", 2, ["dl-own"]]);
    expect(getByRole("note", undefined, notes()).textContent).toContain("Diese Anordnung gilt für 2 Geräte.");
  });
});

describe("what the update arranged anew", () => {
  /** A strip of small cards turned, as an old editor left it. */
  const strip = (): Page => ({ id: "own-1", name: "Eigene", widgets: [widget("c-batteries", "batteries", 0, 0, 2, 3, { x: 0, y: 0, w: 6, h: 3 }), widget("c-storage", "storage", 2, 0, 2, 2, { x: 0, y: 3, w: 6, h: 4 }), widget("c-oled", "oled", 4, 0, 2, 2, { x: 0, y: 7, w: 6, h: 4 })] });
  const turned = () => room.studio.set.pages[0].widgets.map(({ x, y, w, h }) => [x, y, w, h]), was = toFinePage(strip()).widgets.map(({ x, y, w, h }) => [x, y, w, h]);
  const old = () => ({ from: pc([own({ pages: [strip()] })], (p) => { p.settings.schema = 9; }), show });

  const news = () => queryByRole("note", undefined, notes())?.textContent ?? null, says = "Das Update hat die Queransicht von „Eigene“ neu angeordnet. Das Hochformat ist gleich geblieben.";

  it("can go back to exactly how it was, in one step", async () => {
    await open([phone({ layoutId: "dl-own" })], old());
    const anew = turned(), before = structuredClone(layoutOf());
    expect(anew).not.toEqual(was);
    expect(news()).toContain(says);
    await click(getByRole("button", "Rückgängig", notes()));
    expect([turned(), texts(), news(), room.canUndo]).toEqual([was, ["Die Queransicht ist wieder wie vor dem Update."], null, true]);
    await now(room.undo);
    expect([layoutOf(), turned(), room.canUndo, room.canRedo]).toEqual([before, anew, false, true]);
    expect(news()).toContain(says);
    await now(room.redo);
    expect([turned(), news()]).toEqual([was, null]);
  });

  it("the message about it takes it back as well", async () => {
    await open([phone({ layoutId: "dl-own" })], old());
    const anew = turned();
    await click(getByRole("button", "Rückgängig", notes()));
    await press();
    expect([turned(), room.canUndo]).toEqual([anew, false]);
    expect(news()).toContain(says);
  });

  it("stays with “So lassen”, and that is a step too", async () => {
    await open([phone({ layoutId: "dl-own" })], old());
    const kept = turned();
    await now(() => room.addPage());
    expect(news()).toContain(says);
    await click(getByRole("button", "So lassen", notes()));
    expect([turned(), texts(), layoutOf().widened, news(), room.canUndo]).toEqual([kept, [], undefined, null, true]);
    await now(room.undo);
    expect([turned(), room.studio.set.pages.length]).toEqual([kept, 2]);
    expect(news()).toContain(says);
  });

  it("waits until the PC's own editor is done, and is no news beside the settings", async () => {
    await open([phone({ layoutId: "dl-own" })], old());
    const anew = turned();
    await now(() => deck.setEditing(true));
    for (const name of ["Rückgängig", "So lassen"]) await click(getByRole("button", name, notes()));
    expect([turned(), texts()]).toEqual([anew, ["Beende erst das Bearbeiten am PC mit „Fertig“."]]);
    expect(news()).toContain(says);
    await now(() => deck.setEditing(false));
    await now(() => room.setHalf("settings"));
    expect(news()).toBeNull();
  });
});
