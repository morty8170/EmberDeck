// "Vom Handy" on the PC: one card for the phone's notifications and the files that came from it, the sheet with the whole texts, the
// quiet message on the deck and the card's settings. Invented data; the pictures are never loaded here.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { openWidgetSettingsEvent } from "../dialogs/openWidgetSettings";
import { openDeviceCenterEvent } from "../devices/openDeviceCenter";
import * as i18n from "../i18n";
import { cleanup, click, nameOf, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { emptySnapshot } from "../snapshotStore";
import type { Snapshot, WidgetConfig } from "../types";
import { PhoneCard } from "./PhoneCard";
import { openPhoneSheet } from "./openPhoneSheet";
import { PhoneDesk } from "./PhoneDesk";
import { phoneFace } from "./phoneFace";
import { phonePicture } from "./PhoneFiles";
import { PhoneSettings } from "./PhoneSettings";
import type { PhoneFiles, PhoneNotice, PhoneNotices } from "./phoneState";
import { folderSentence, shortTime } from "./phoneWords";

const at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const notice = (id: string, title: string | null, text: string | null, more: Partial<PhoneNotice> = {}): PhoneNotice => ({ id, app: "Chat", kind: "message", title, text, at: at(0), read: false, alert: 0, ...more });
const phone = (items: PhoneNotice[] = [], more: Partial<PhoneNotices> = {}): PhoneNotices => ({ way: "ready", locked: false, count: items.length, items, ...more });
const files = (names: string[] = [], more: Partial<PhoneFiles> = {}): PhoneFiles => {
  const list = names.map((name, i) => ({ id: `f${i}`, name, kind: name.endsWith(".jpg") ? "photo" as const : "document" as const, size: 10, at: at(1), picture: name.endsWith(".jpg") }));
  return { way: "ready", folder: "fine", running: [], list, count: list.length, photos: list.filter((f) => f.kind === "photo").length, videos: 0, more: false, ...more };
};
const put = (state: Partial<Pick<Snapshot, "phone" | "files">>) => act(async () => fakeDeck.actions.patchSnapshot(state));
const show = async (state: Partial<Pick<Snapshot, "phone" | "files">>, config: WidgetConfig = {}) => { fakeDeck.reset({ snapshot: { ...emptySnapshot, ...state } }); return render(<PhoneCard id="card-1" config={config} />); };
const names = (selector: string) => [...document.querySelectorAll(selector)].map((el) => nameOf(el));
const title = () => document.querySelector(".phone-none strong")?.textContent;
const sentences = () => [...document.querySelectorAll(".phone-none p")].map((p) => p.textContent);

beforeEach(() => { fakeDeck.reset(); i18n.setLanguage("de"); });
afterEach(() => { cleanup(); i18n.setLanguage("de"); vi.restoreAllMocks(); });

describe("what the card shows", () => {
  it("is every part that has something, the notifications first, and a part nobody wants never", () => {
    expect(phoneFace("filled", "filled")).toEqual(["notices", "files"]);
    for (const rest of ["empty", "unset", "loading", null] as const) {
      expect(phoneFace("filled", rest)).toEqual(["notices"]);
      expect(phoneFace(rest, "filled")).toEqual(["files"]);
    }
    expect([phoneFace("empty", "empty"), phoneFace("empty", "unset"), phoneFace("unset", "empty"), phoneFace("empty", "loading"), phoneFace("empty", null)]).toEqual(Array(5).fill("empty"));
    expect([phoneFace("unset", "unset"), phoneFace(null, "unset"), phoneFace("unset", "loading")]).toEqual(["unset", "unset", "loading"]);
  });

  it.each([["none", "Noch kein Handy eingerichtet"], ["off", "„Handy & Tablet“ ist ausgeschaltet"], ["denied", "Dein Handy darf noch nichts schicken"]] as const)("says why nothing can come (%s), with the way there", async (way, says) => {
    await show({ phone: phone([], { way }), files: files([], { way }) });
    expect(title()).toBe(says);
    const opened = vi.fn();
    window.addEventListener(openDeviceCenterEvent, opened, { once: true });
    await click(document.querySelector("button")!);
    expect(opened).toHaveBeenCalledOnce();
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
  });

  it("says what to do on the phone when one is set up and nothing came yet", async () => {
    await show({ phone: phone(), files: files() });
    expect([title(), sentences()]).toEqual(["Noch nichts vom Handy", ["Fotos und Dateien schickst du am Handy mit „An den PC senden“."]]);
    expect(document.querySelectorAll("button")).toHaveLength(0);
    cleanup();
    await show({ phone: phone(), files: files([], { way: "none" }) }, { phoneShows: "notices" });
    expect(sentences()).toEqual(["Neue Mitteilungen erscheinen hier von selbst."]);
  });

  it.each([
    ["denied", "ready", "Mitteilungen sind noch aus. Erlaube sie beim Gerät unter „Rechte“."],
    // Nothing but the app can send any: a right for it would be looked for in vain.
    ["app", "ready", "Mitteilungen gibt es nur mit der EmberDeck-App für Android."],
    ["ready", "denied", "Fotos und Dateien sind noch aus. Erlaube sie beim Gerät unter „Rechte“."],
  ] as const)("says that the other part stays away, too (notifications %s, files %s), with the way there", async (notices, received, says) => {
    await show({ phone: phone([], { way: notices }), files: files([], { way: received }) });
    expect([title(), sentences().at(-1), sentences().length]).toEqual(["Noch nichts vom Handy", says, 2]);
    const opened = vi.fn();
    window.addEventListener(openDeviceCenterEvent, opened, { once: true });
    expect(names("button")).toEqual(["Handy & Tablet"]);
    await click(document.querySelector("button")!);
    expect(opened).toHaveBeenCalledOnce();
    // Only for a card that is to show it, and only until something is there.
    cleanup();
    await show({ phone: phone([], { way: notices }), files: files([], { way: received }) }, { phoneShows: notices === "ready" ? "notices" : "files" });
    expect([sentences().length, document.querySelectorAll("button").length]).toEqual([1, 0]);
    cleanup();
    await show({ phone: phone(notices === "ready" ? [notice("a", "Familie", "Essen um sieben?")] : [], { way: notices }), files: files(received === "ready" ? ["1.jpg"] : [], { way: received }) });
    expect(document.querySelector(".phone-none")).toBeNull();
  });

  it("asks for the app where only notifications are wanted and no device has it, else for the right to files", async () => {
    await show({ phone: phone([], { way: "app" }) }, { phoneShows: "notices" });
    expect([title(), sentences()]).toEqual(["Noch keine Mitteilungen", ["Mitteilungen gibt es nur mit der EmberDeck-App für Android."]]);
    cleanup();
    await show({ phone: phone([], { way: "app" }), files: files([], { way: "denied" }) });
    expect(title()).toBe("Dein Handy darf noch nichts schicken");
  });

  it("gives one part all of its room and shows only the one the person wants", async () => {
    const both = { phone: phone([notice("a", "Familie", "Essen um sieben?")]), files: files(["1.jpg"]) };
    await show(both);
    expect(document.querySelectorAll(".phone-notices, .phone-files")).toHaveLength(2);
    for (const [phoneShows, there] of [["notices", ".phone-notices"], ["files", ".phone-files"]] as const) {
      cleanup();
      await show(both, { phoneShows });
      expect(document.querySelector(".phone-card")!.children).toHaveLength(1);
      expect(document.querySelector(there)).not.toBeNull();
    }
  });
});

describe("the notifications", () => {
  it("are rows with who, the first line and when, and a tap opens the sheet at that one", async () => {
    await show({ phone: phone([notice("a", "Familie", "Essen um sieben?"), notice("b", "Paketdienst", "Dein Paket kommt heute", { app: "Paketdienst", at: at(12), read: true })]) });
    expect(names("button.phone-notice")).toEqual(["Familie, Essen um sieben?, Chat, jetzt", "Paketdienst, Dein Paket kommt heute, 12 Min"]);
    expect([...document.querySelectorAll(".phone-notice")].map((row) => row.hasAttribute("data-read"))).toEqual([false, true]);
    const opened = vi.fn();
    window.addEventListener("emberdeck:open-phone-notices", opened, { once: true });
    await click(document.querySelectorAll("button.phone-notice")[1]);
    expect(opened.mock.calls[0][0].detail).toBe("b");
  });

  it("never pass a word to the catalog, not in a label or a tooltip either", async () => {
    // Words of the catalog that nothing here says by itself, so one that is asked for came from the phone.
    const words = ["Wetter", "Kalender", "Medien"], english = /Weather|Calendar|Media/, said = vi.spyOn(i18n, "t");
    i18n.setLanguage("en");
    expect(words.map((word) => i18n.t(word)).join()).toMatch(/^Weather,Calendar,Media/);
    said.mockClear();
    const kept = () => {
      expect(document.body.outerHTML).not.toMatch(english);
      expect(said.mock.calls.filter((call) => words.some((word) => JSON.stringify(call).includes(word)))).toEqual([]);
    };
    const items = [notice("a", words[0], words[1], { app: words[2], alert: 5 }), notice("b", null, null, { app: words[2] }), notice("c", words[1], words[0], { app: words[0] })];
    await show({ phone: phone(items) });
    expect(document.querySelector("[aria-label*=Wetter]")).not.toBeNull();
    kept();
    cleanup();
    await show({ phone: { way: "ready", locked: true, count: 2, apps: [{ app: words[0], count: 2 }] } });
    kept();
    cleanup();
    fakeDeck.reset({ snapshot: { ...emptySnapshot, phone: phone([]) } });
    await render(<PhoneDesk quiet={false} waits={false} />);
    await put({ phone: phone(items) });
    kept();
    await click(document.querySelector("button.banner-open")!);
    await settle();
    expect(document.querySelectorAll(".phone-sheet-list article")).toHaveLength(3);
    kept();
    // The names of files as well.
    cleanup();
    await show({ files: files(["Wetter", "Kalender"]) });
    kept();
    // What the card itself says does ask the catalog, so this test would notice.
    expect(said).toHaveBeenCalledWith("Löschen");
  });

  it("stay as they are even when they are words of the catalog", async () => {
    const words = ["Löschen", "Handy & Tablet", "Standard"];
    i18n.setLanguage("en");
    const items = [notice("a", words[0], words[1], { app: words[2], alert: 5 })];
    await show({ phone: phone(items) });
    expect(document.querySelector(".phone-notice span")!.textContent).toBe("LöschenHandy & Tablet");
    cleanup();
    fakeDeck.reset({ snapshot: { ...emptySnapshot, phone: phone([]) } });
    await render(<PhoneDesk quiet={false} waits={false} />);
    await put({ phone: phone(items) });
    expect(document.querySelector(".banner-text")!.textContent).toBe("From your phone · StandardnowLöschenHandy & Tablet");
    await click([...document.querySelectorAll("button")].find((b) => b.className === "banner-open")!);
    await settle();
    expect(document.querySelector(".phone-sheet-list article")!.textContent).toContain("Standard · nowHandy & Tablet");
  });

  it("show app names and numbers alone while Windows is locked, and cannot be opened", async () => {
    await show({ phone: { way: "ready", locked: true, count: 5, apps: [{ app: "Chat", count: 4 }, { app: "Mail", count: 1 }] } });
    expect([...document.querySelectorAll(".phone-notice")].map((row) => row.textContent)).toEqual(["Chat4 Mitteilungen", "Mail1 Mitteilung"]);
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });

  it("say when a phone sends the name of the app alone", async () => {
    await show({ phone: phone([notice("a", null, null)]) });
    expect(document.querySelector(".phone-notice span")!.textContent).toBe("ChatNeue Mitteilung");
  });

  it("have short times", () => {
    expect([0, .9, 1, 59, 60, 1439].map((minutes) => shortTime(at(minutes)))).toEqual(["jetzt", "jetzt", "1 Min", "59 Min", "1 Std", "23 Std"]);
    expect(shortTime("?")).toBe("jetzt");
  });
});

describe("the files", () => {
  it("are one button that opens the folder, with pictures of the photos and the names of the others", async () => {
    await show({ files: files(["1.jpg", "2.jpg", "Vertrag.pdf"]) });
    expect(names("button")).toEqual(["3 Dateien auf dem PC. Ordner zeigen"]);
    expect([...document.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toEqual([phonePicture("f0"), phonePicture("f1")]);
    expect(phonePicture("x")).toBe("https://phone.emberdeck.local/x");
    expect(document.querySelector(".phone-file")!.textContent).toBe("Vertrag.pdf");
    fakeDeck.actions.run.mockResolvedValueOnce({ path: "D:\\x", standard: false, state: "missing", refused: null });
    await click(document.querySelector("button")!);
    expect(fakeDeck.actions.run).toHaveBeenLastCalledWith("phone.folder", { action: "open" });
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Der Ordner ist gerade nicht erreichbar.");
  });

  it("say how many there are, in both languages", async () => {
    const line = async (state: PhoneFiles) => { await show({ files: state }); const text = document.querySelector(".phone-line")!.textContent; cleanup(); return text; };
    expect(await line(files(["1.jpg", "2.jpg", "3.jpg"]))).toBe("3 Fotos auf dem PC");
    expect(await line(files(["1.jpg"]))).toBe("1 Foto auf dem PC");
    expect(await line(files(["1.jpg"], { count: 500, photos: 500, more: true }))).toBe("500+ Fotos auf dem PC");
    expect(await line(files([], { count: 2, videos: 2 }))).toBe("2 Videos auf dem PC");
    i18n.setLanguage("en");
    expect(await line(files(["1.jpg", "a.pdf"]))).toBe("2 files on the PC");
  });

  it("show what is on its way in the place it will have", async () => {
    const running = [{ id: "u1", name: "neu.jpg", kind: "photo" as const, size: 200, received: 90 }];
    await show({ files: files(["1.jpg"], { running }) });
    expect(document.querySelector(".phone-line")!.textContent).toMatch(/^Kommt an … 45\s?%$/);
    const [first, second] = document.querySelectorAll<HTMLElement>(".phone-photo");
    expect([first.hasAttribute("data-coming"), first.style.getPropertyValue("--part"), !!first.querySelector("img"), !!second.querySelector("img")]).toEqual([true, "0.45", false, true]);
  });

  describe("while many come one after the other", () => {
    const line = () => document.querySelector(".phone-line")!.textContent!.replace(/\s/g, " ");
    const on = (id: string, received = 0, size = 100, kind: "photo" | "video" = "photo") => ({ id, name: `${id}.jpg`, kind, size, received });
    const listed = (...ids: string[]) => { const state = files(); const list = ids.map((id) => ({ id, name: `${id}.jpg`, kind: "photo" as const, size: 100, at: new Date(id === "old" ? 0 : Date.now()).toISOString(), picture: true })); return { ...state, list, count: list.length, photos: list.length }; };
    beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }); });
    afterEach(() => { vi.useRealTimers(); });

    it("the line says so from the first to two seconds after the last, and how many instead of a jumping percentage", async () => {
      await show({ files: { ...listed("old"), running: [on("a", 40)] } });
      expect(line()).toMatch(/^Kommt an … 40 ?%$/);
      const said = [];
      for (const state of [{ ...listed("a", "old"), running: [] }, { ...listed("a", "old"), running: [on("b")] }, { ...listed("b", "a", "old"), running: [] }, { ...listed("b", "a", "old"), running: [on("c", 90)] }, { ...listed("c", "b", "a", "old"), running: [] }]) {
        await put({ files: state });
        said.push(line());
        await act(async () => { vi.advanceTimersByTime(900); });
      }
      expect(said[0]).toMatch(/^Kommt an … 100 ?%$/);
      expect(said.slice(1)).toEqual(["Kommt an … 2 Fotos", "Kommt an … 2 Fotos", "Kommt an … 3 Fotos", "Kommt an … 3 Fotos"]);
      expect(line()).toBe("Kommt an … 3 Fotos");
      await act(async () => { vi.advanceTimersByTime(1200); });
      expect(line()).toBe("4 Fotos auf dem PC");
    });

    it("one that was called off is not counted, and nothing is said of a file nobody waits for", async () => {
      await show({ files: { ...listed("old"), running: [on("a"), on("b", 0, 100, "video")] } });
      expect(line()).toBe("Kommt an … 2 Dateien");
      await put({ files: { ...listed("a", "old"), running: [] } });
      expect(line()).toMatch(/^Kommt an … 100 ?%$/);
      cleanup();
      await show({ files: { ...listed("old"), running: [on("a")] } });
      await put({ files: listed("old") });
      expect(line()).toBe("1 Foto auf dem PC");
      // Deleted in Explorer: an older one that moves up did not just arrive.
      await put({ files: files(["1.jpg", "2.jpg"]) });
      expect(line()).toBe("2 Fotos auf dem PC");
    });
  });

  it("say when the folder takes nothing, and lead to the card's settings", async () => {
    await show({ files: files([], { folder: "programs" }) });
    expect(document.querySelector(".phone-line")!.textContent).toBe("Der Ordner nimmt nichts an");
    const opened = vi.fn();
    window.addEventListener(openWidgetSettingsEvent, opened, { once: true });
    await click(document.querySelector("button")!);
    expect(opened.mock.calls[0][0].detail).toEqual({ id: "card-1", focus: "Ordner für Empfangenes" });
    expect(fakeDeck.actions.run).not.toHaveBeenCalledWith("phone.folder", expect.anything());
  });

  it("have a sentence for every reason, in both languages", () => {
    for (const language of ["de", "en"] as const) {
      i18n.setLanguage(language);
      const says = (["refused", "programs", "network", "link", "noMark", "missing", "unknown"] as const).map(folderSentence);
      expect(new Set(says).size).toBe(5);
      for (const sentence of says) expect(sentence.endsWith(".")).toBe(true);
    }
    expect(folderSentence("fine")).toBe("");
  });
});

describe("the sheet", () => {
  const open = async (items: PhoneNotice[], id = items[0].id) => {
    fakeDeck.reset({ snapshot: { ...emptySnapshot, phone: phone(items) } });
    await render(<PhoneDesk quiet={false} waits={false} />);
    await act(async () => { window.dispatchEvent(new CustomEvent("emberdeck:open-phone-notices", { detail: id })); });
    await settle();
  };
  const dialog = () => document.querySelector('[role="dialog"]');

  it("has the whole texts and deletes one or all of them", async () => {
    await open([notice("a", "Familie", "Essen um sieben? Und bring bitte Brot mit."), notice("b", "Anna", "Bis gleich")], "b");
    expect(nameOf(dialog()!)).toBe("Vom Handy");
    expect([...document.querySelectorAll(".phone-sheet p[dir]")].map((p) => p.textContent)).toEqual(["Essen um sieben? Und bring bitte Brot mit.", "Bis gleich"]);
    // Seen now.
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("phone.read");
    const button = (name: string) => [...document.querySelectorAll("button")].find((b) => nameOf(b) === name)!;
    await click(button("Löschen: Anna"));
    expect(fakeDeck.actions.run).toHaveBeenLastCalledWith("phone.delete", { id: "b" });
    await click(button("Alle löschen"));
    expect(fakeDeck.actions.run).toHaveBeenLastCalledWith("phone.delete");
  });

  it("closes with the last one: deleted here, answered on the phone, or Windows is locked", async () => {
    await open([notice("a", "Familie", "Essen um sieben?")]);
    // One alone needs no "all".
    expect([...document.querySelectorAll("button")].map((b) => b.textContent)).not.toContain("Alle löschen");
    await put({ phone: { way: "ready", locked: true, count: 1, apps: [{ app: "Chat", count: 1 }] } });
    expect(dialog()).toBeNull();
    expect(document.body.textContent).not.toContain("Essen");
    // It does not come back by itself when Windows is unlocked.
    await put({ phone: phone([notice("a", "Familie", "Essen um sieben?")]) });
    expect(dialog()).toBeNull();
  });
});

describe("the message on the deck", () => {
  const banner = () => document.querySelector(".notification-banner");
  const start = async (state: PhoneNotices | undefined, props = { quiet: false, waits: false }) => { fakeDeck.reset({ snapshot: { ...emptySnapshot, phone: state } }); await render(<PhoneDesk {...props} />); };

  it("comes for a new one only: not for what was there, a quiet one, or the same again", async () => {
    await start(phone([notice("a", "Familie", "Alt", { alert: 3 })]));
    expect(banner()).toBeNull();
    await put({ phone: phone([notice("b", "Leise", "…", { alert: 0 }), notice("a", "Familie", "Alt", { alert: 3 })]) });
    expect(banner()).toBeNull();
    await put({ phone: phone([notice("c", "Anna", "Bin da", { alert: 4 }), notice("a", "Familie", "Alt", { alert: 3 })]) });
    expect(document.querySelector(".banner-text strong")!.textContent).toBe("Anna");
    expect(document.querySelector(".banner-meta")!.textContent).toContain("Vom Handy · Chat");
    // No sound and no notification of Windows.
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
  });

  it("waits for the first word of the host, which counts as seen", async () => {
    await start(undefined);
    await put({ phone: phone([notice("a", "Familie", "Alt", { alert: 3 })]) });
    expect(banner()).toBeNull();
  });

  it("does not come with Nicht stören or in a game, and not afterwards either", async () => {
    await start(phone([]), { quiet: true, waits: false });
    await put({ phone: phone([notice("a", "Familie", "Neu", { alert: 1 })]) });
    expect(banner()).toBeNull();
    await render(<PhoneDesk quiet={false} waits={false} />);
    expect(banner()).toBeNull();
  });

  it("leaves when Nicht stören or a game starts, and never appears if that starts while it waits", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"] });
    const news = phone([notice("a", "Familie", "Neu", { alert: 1 })]), wait = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
    await start(phone([]));
    await put({ phone: news });
    await wait(100);
    expect(banner()).not.toBeNull();
    await render(<PhoneDesk quiet waits={false} />);
    await wait(600);
    expect(banner()).toBeNull();
    for (const [name, meanwhile, state] of [["Nicht stören", true, news], ["answered on the phone", false, phone([])], ["Windows locked", false, { way: "ready", locked: true, count: 1, apps: [{ app: "Chat", count: 1 }] }]] as [string, boolean, PhoneNotices][]) {
      cleanup();
      await start(phone([]), { quiet: false, waits: true });
      await put({ phone: news });
      await render(<PhoneDesk quiet={meanwhile} waits />);
      await put({ phone: state });
      await render(<PhoneDesk quiet={false} waits={false} />);
      expect([name, banner()]).toEqual([name, null]);
    }
    vi.useRealTimers();
  });

  it("leaves it to Standby's own line, and tells whether the sheet is open", async () => {
    const onSheet = vi.fn();
    fakeDeck.reset({ snapshot: { ...emptySnapshot, phone: phone([]) } });
    await render(<PhoneDesk quiet={false} waits={false} elsewhere onSheet={onSheet} />);
    await put({ phone: phone([notice("a", "Familie", "Neu", { alert: 1 })]) });
    expect(banner()).toBeNull();
    await act(async () => { openPhoneSheet("a"); });
    expect([onSheet.mock.calls[0], onSheet.mock.lastCall]).toEqual([[false], [true]]);
    await render(<PhoneDesk quiet={false} waits={false} onSheet={onSheet} />);
    expect(banner()).toBeNull();
  });

  it("lets a message of the PC itself go first", async () => {
    await start(phone([]), { quiet: false, waits: true });
    await put({ phone: phone([notice("a", "Familie", "Neu", { alert: 1 })]) });
    expect(banner()).toBeNull();
    await render(<PhoneDesk quiet={false} waits={false} />);
    expect(banner()).not.toBeNull();
  });
});

describe("the settings of the card", () => {
  const buttons = () => Object.fromEntries([...document.querySelectorAll("button")].map((b) => [nameOf(b), b]));
  const settings = async (state: Partial<Pick<Snapshot, "phone" | "files">>, answer: object, config: WidgetConfig = {}) => {
    fakeDeck.reset({ snapshot: { ...emptySnapshot, ...state } });
    fakeDeck.actions.run.mockResolvedValue(answer);
    const setDraft = vi.fn();
    await render(<PhoneSettings draft={config} setDraft={setDraft} />);
    return setDraft;
  };
  const fine = { path: "C:\\Demo\\Downloads\\EmberDeck", standard: true, state: "fine", refused: null };

  it("choose the parts and show where files go", async () => {
    const setDraft = await settings({ phone: phone(), files: files() }, fine);
    expect(document.querySelector(".phone-folder-path")!.textContent).toBe(fine.path);
    expect([buttons()["Öffnen"].disabled, buttons().Standard.disabled]).toEqual([false, true]);
    expect(document.querySelector(".phone-way")).toBeNull();
    await click(buttons()["Mitteilungen"] ?? [...document.querySelectorAll('[role="radio"]')].find((r) => r.textContent === "Mitteilungen")!);
    expect(setDraft).toHaveBeenCalledWith({ phoneShows: "notices" });
  });

  it("say why another folder does not work and keep the one before", async () => {
    await settings({ phone: phone(), files: files() }, { ...fine, refused: "network" });
    await click(buttons()["Ändern"]);
    expect(fakeDeck.actions.run).toHaveBeenLastCalledWith("phone.folder", { action: "choose" });
    expect(document.querySelector('[role="alert"]')!.textContent).toBe("Netzwerkordner und Verknüpfungen gehen hier nicht. Bitte einen Ordner auf diesem PC wählen.");
    expect(document.querySelector(".phone-folder-path")!.textContent).toBe(fine.path);
  });

  it("lead to Handy & Tablet while no phone may send what the card shows, and hide the folder with the files", async () => {
    await settings({ phone: phone([], { way: "denied" }), files: files() }, fine);
    expect(document.querySelector(".phone-way p")!.textContent).toBe("Mitteilungen erlaubst du beim Gerät unter „Rechte“ mit „Mitteilungen dieses Handys zeigen“.");
    cleanup();
    await settings({ phone: phone(), files: files([], { way: "denied" }) }, fine);
    expect(document.querySelector(".phone-way p")!.textContent).toBe("Dateien erlaubst du beim Gerät unter „Rechte“ mit „Dateien an den PC senden“.");
    cleanup();
    await settings({ phone: phone(), files: files([], { way: "denied" }) }, fine, { phoneShows: "notices" });
    expect([document.querySelector(".phone-way"), document.querySelector(".phone-folder")]).toEqual([null, null]);
    // Both, and a device that can send none: each has its own sentence.
    cleanup();
    await settings({ phone: phone([], { way: "app" }), files: files([], { way: "denied" }) }, fine);
    expect([...document.querySelectorAll(".phone-way p")].map((p) => p.textContent)).toEqual(["Mitteilungen gibt es nur mit der EmberDeck-App für Android.", "Dateien erlaubst du beim Gerät unter „Rechte“ mit „Dateien an den PC senden“."]);
    cleanup();
    await settings({ phone: phone([], { way: "off" }), files: files([], { way: "off" }) }, fine);
    expect([...document.querySelectorAll(".phone-way p")].map((p) => p.textContent)).toEqual(["„Handy & Tablet“ ist ausgeschaltet"]);
  });
});
