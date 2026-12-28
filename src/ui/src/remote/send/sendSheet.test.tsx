// What a person sees of sending photos and files from a phone: the one entry in the page's menu, the sheet with its two ways to
// pick and a row for each file, and the small sign while the sheet is closed. The PC is testPc.ts, so "arrived" is real.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const toast = vi.fn();
vi.mock("../../DeckContext", () => ({ useDeckActions: () => ({ toast }) }));
import { setLanguage } from "../../i18n";
import { cleanup, click, getByRole, key, nameOf, queryByRole, render, settle } from "../../test/dom";
import type { LinkState, RemoteLink } from "../remoteLink";
import { SendHost, SendRow } from "../SendEntry";
import { RemoteLinkContext } from "../useLink";
import type { FileLink } from "./lane";
import { TestPc, testFile } from "./testPc";

let pc: TestPc, state: LinkState, listeners: Set<() => void>, link: RemoteLink, now: number;
const change = (patch: Partial<LinkState>) => act(async () => { state = { ...state, ...patch }; for (const fn of [...listeners]) fn(); });
/** The page's clock: a tap right after something changed answers nothing. */
const wait = async (ms: number) => { now += ms; await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); };

beforeEach(() => {
  setLanguage("de");
  toast.mockClear();
  now = 1_000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  pc = new TestPc();
  state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: [], secure: false, tier: "launch", name: "Testgerät", haScripts: true, pcActions: true,
    pcControl: true, discordControl: true, agentApprovals: true, files: true, lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null };
  listeners = new Set();
  link = { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, pair: vi.fn(), forget: vi.fn(),
    files: Object.assign(pc, { base: "http://192.0.2.10:47823" }) as FileLink };
  sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const opened = vi.fn(), closed = vi.fn();
const draw = (open: boolean) => render(<RemoteLinkContext.Provider value={link}><div className="app"><SendHost open={open} onOpen={opened} onClose={closed} /></div></RemoteLinkContext.Provider>);
/** (The page is always there before its sheet.) */
const page = async (open: boolean) => { if (open && !document.querySelector(".app")) await draw(false); return draw(open); };
const file = (name: string, size = 10, type?: string) => testFile(size, { name, type }) as unknown as File;
/** Picks files as the phone's own chooser hands them over. */
async function pick(which: "Fotos" | "Dateien", ...files: File[]) {
  const input = document.querySelectorAll<HTMLInputElement>('input[type="file"]')[which === "Fotos" ? 0 : 1];
  Object.defineProperty(input, "files", { value: files, configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
}
/** Until the PC has answered everything and the page has drawn it. */
async function done() { for (let i = 0; i < 40; i++) await wait(0); await settle(); }
const rows = () => [...document.querySelectorAll(".send-row")].map((row) => `${row.querySelector(".send-name")!.textContent} – ${row.querySelector(".send-word")!.textContent}`);
const said = () => [document.querySelector(".send-told strong")?.textContent, document.querySelector(".send-told [role=status]")?.textContent];

describe("the entry in the page's menu", () => {
  const menu = (onOpen = vi.fn()) => render(<RemoteLinkContext.Provider value={link}><SendRow onOpen={onOpen} /></RemoteLinkContext.Provider>).then(() => onOpen);
  it("opens the sheet for a device that may send files", async () => {
    const open = await menu();
    const button = getByRole("button");
    expect(button.textContent).toBe("An den PC sendenFotos und Dateien");
    await click(button);
    await settle();
    expect(open).toHaveBeenCalledOnce();
  });
  it("without the right says in one sentence where it is switched on, and is no button", async () => {
    state = { ...state, files: false };
    await menu();
    expect(queryByRole("button")).toBeNull();
    expect(document.body.textContent).toBe("An den PC sendenAm PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → Dateien an den PC senden freigeben.");
    await change({ files: true, tier: "view" });
    expect(document.body.textContent).toContain("Rechte → Bedienen, Dateien an den PC senden freigeben.");
    // An EmberDeck that does not say it: not allowed.
    await change({ files: undefined, tier: "launch" });
    expect(queryByRole("button")).toBeNull();
  });
  it("on the road says that it works at home, before anything is picked", async () => {
    state = { ...state, road: true };
    await menu();
    expect(queryByRole("button")).toBeNull();
    expect(document.body.textContent).toBe("An den PC sendenDateien senden geht zu Hause im WLAN.");
  });
  it("waits for the PC, but not for the short check of a link", async () => {
    state = { ...state, state: "connecting" };
    await menu();
    expect(queryByRole("button")).not.toBeNull();
    await change({ state: "closed", attemptsFailed: 1 });
    expect(document.body.textContent).toBe("An den PC sendenGeht, sobald der PC verbunden ist.");
    await change({ state: "connecting" });
    expect(queryByRole("button")).toBeNull();
  });
  it("is not there in the preview on the PC", async () => {
    link = { ...link, files: undefined };
    await menu();
    expect(document.body.textContent).toBe("");
  });
});

describe("the sheet", () => {
  it("offers photos and files, says where they go, and that the home Wi-Fi does not encrypt them", async () => {
    await page(true);
    expect(getByRole("dialog", "An den PC senden")).toBeTruthy();
    expect(getByRole("button", "Fotos")).toBeTruthy();
    expect(getByRole("button", "Dateien")).toBeTruthy();
    const inputs = [...document.querySelectorAll<HTMLInputElement>('input[type="file"]')];
    expect(inputs.map((i) => [i.accept, i.multiple])).toEqual([["image/*,video/*", true], ["", true]]);
    expect(document.querySelector(".send-hint")!.textContent).toBe("Alles landet am PC in einem eigenen Ordner. Im WLAN gehen Dateien unverschlüsselt zum PC.");
    // Over the cable nothing is open to anybody.
    await change({ secure: true });
    expect(document.querySelector(".send-hint")!.textContent).toBe("Alles landet am PC in einem eigenen Ordner.");
  });

  it("shows a row for each file and at the end where they are", async () => {
    pc.hold = true;
    await page(true);
    await pick("Fotos", file("IMG_0001.jpg", 2_400_000), file("Film.mp4", 12_000_000, "video/mp4"));
    await done();
    expect(rows()).toEqual(["IMG_0001.jpg – 0,0 von 2,4 MB", "Film.mp4 – Wartet"]);
    expect(said()).toEqual(["0 von 2 gesendet", "Lass EmberDeck offen, bis alles da ist."]);
    expect(getByRole("progressbar", "IMG_0001.jpg").getAttribute("aria-valuenow")).toBe("0");
    pc.hold = false;
    for (const answer of pc.held.splice(0)) answer();
    await done();
    expect(rows()).toEqual(["IMG_0001.jpg – 2,4 MB", "Film.mp4 – 12,0 MB"]);
    expect(said()).toEqual(["Angekommen", "2 Dateien sind am PC im Ordner „EmberDeck“."]);
    expect(document.querySelectorAll('.send-row svg[aria-label="Angekommen"]')).toHaveLength(2);
    expect(queryByRole("progressbar")).toBeNull();
  });

  it("takes the same file once more, picked right after", async () => {
    await page(true);
    await pick("Dateien", file("Notiz.txt", 5, "text/plain"));
    await done();
    const input = document.querySelectorAll<HTMLInputElement>('input[type="file"]')[1];
    expect(input.value).toBe("");
    await pick("Dateien", file("Notiz.txt", 5, "text/plain"));
    await done();
    expect(pc.saved).toHaveLength(2);
    expect(rows()).toEqual(["Notiz.txt – 5 B"]);
  });

  it("cancels one with its button; the row stays where it is, and a double tap does not send it again", async () => {
    pc.hold = true;
    await page(true);
    await pick("Fotos", file("a.jpg"), file("b.jpg"));
    await done();
    now += 1_000;
    const button = getByRole("button", "„a.jpg“ abbrechen");
    expect(button.textContent).toBe("Abbrechen");
    await click(button);
    expect(rows()[0]).toBe("a.jpg – Abgebrochen");
    await click(getByRole("button", "„a.jpg“ noch mal senden"));
    expect(rows()[0]).toBe("a.jpg – Abgebrochen");
    now += 1_000;
    await click(getByRole("button", "„a.jpg“ noch mal senden"));
    expect(rows()[0]).toMatch(/^a\.jpg – (Wartet|0 von 10 B)$/);
  });

  it("says why nothing arrived, and sends all of it once more", async () => {
    pc.twist = (seen) => (seen.what === "files.begin" ? { result: { error: "space" } } : undefined);
    await page(true);
    await pick("Fotos", file("a.jpg"), file("b.jpg"));
    await done();
    expect(said()).toEqual(["Nicht gesendet", "Am PC ist nicht genug Platz frei."]);
    expect(rows()).toEqual(["a.jpg – Nicht gesendet", "b.jpg – Nicht gesendet"]);
    pc.twist = () => undefined;
    now += 1_000;
    await click(getByRole("button", "Alle noch mal"));
    await done();
    expect(said()).toEqual(["Angekommen", "2 Dateien sind am PC im Ordner „EmberDeck“."]);
    expect(getByRole("button", "Fertig")).toBeTruthy();
  });

  it("cancels everything with one button when there are several", async () => {
    pc.hold = true;
    await page(true);
    await pick("Fotos", file("a.jpg"), file("b.jpg"), file("c.jpg"));
    await done();
    now += 1_000;
    await click(getByRole("button", "Alle abbrechen"));
    await done();
    expect(said()[0]).toBe("Abgebrochen");
  });

  it("without the right or on the road there is nothing to pick, and the reason stands there", async () => {
    await page(true);
    await change({ files: false });
    expect(queryByRole("button", "Fotos")).toBeNull();
    expect(document.querySelector(".send-hint")!.textContent).toContain("Dateien an den PC senden freigeben.");
    await change({ files: true, road: true });
    expect(getByRole("button", "Fotos").hasAttribute("disabled")).toBe(true);
    expect(document.querySelector(".send-hint")!.textContent).toBe("Dateien senden geht zu Hause im WLAN.");
  });

  it("closes with Escape and starts empty the next time", async () => {
    await page(true);
    await pick("Fotos", file("a.jpg"));
    await done();
    await key(document.body, "Escape");
    expect(closed).toHaveBeenCalled();
    await page(false);
    await page(true);
    expect(rows()).toEqual([]);
  });
});

describe("while the sheet is closed", () => {
  it("without the right nothing offers another try, which could only fail; with it again, all of it is there", async () => {
    pc.twist = (seen) => (seen.what === "files.begin" ? { result: { error: "space" } } : undefined);
    await page(true);
    await pick("Fotos", file("a.jpg"), file("b.jpg"));
    await done();
    pc.twist = () => undefined;
    await change({ files: false });
    now += 1_000;
    const again = () => [...document.querySelectorAll<HTMLButtonElement>(".send-act > button")];
    expect(again().map((button) => button.disabled)).toEqual([true, true]);
    expect(document.querySelector(".send-foot")!.textContent).toBe("Fertig");
    await change({ files: true });
    now += 1_000;
    expect(again().map((button) => button.disabled)).toEqual([false, false]);
    await click(getByRole("button", "Alle noch mal"));
    await done();
    expect(said()[0]).toBe("Angekommen");
  });

  it("a small sign says how far it is and leads back; the end is said in a message", async () => {
    pc.hold = true;
    await page(true);
    await pick("Fotos", file("a.jpg", 400_000), file("b.jpg", 400_000));
    await done();
    expect(document.querySelector(".send-sign")).toBeNull();
    await page(false);
    const sign = document.querySelector<HTMLElement>(".send-sign")!;
    expect(nameOf(sign)).toBe("An den PC senden: 0 von 2 gesendet, 0 %");
    await click(sign);
    expect(opened).toHaveBeenCalled();
    pc.hold = false;
    for (const answer of pc.held.splice(0)) answer();
    await done();
    expect(toast).toHaveBeenCalledExactlyOnceWith("2 Dateien sind am PC im Ordner „EmberDeck“.", undefined);
    expect(document.querySelector(".send-sign")!.getAttribute("data-tone")).toBe("good");
    expect(nameOf(document.querySelector(".send-sign")!)).toBe("An den PC senden: Angekommen");
  });

  it("what did not arrive offers the way to the list", async () => {
    pc.twist = (seen) => (seen.what === "files.begin" ? { result: { error: "folder" } } : undefined);
    pc.goAway();
    await page(true);
    await pick("Fotos", file("a.jpg"));
    await page(false);
    await act(async () => { pc.signIn(); });
    await done();
    const [text, action] = toast.mock.calls[0] as [string, { label: string; run: () => void }];
    expect(text).toBe("Der Ordner am PC nimmt gerade keine Dateien an.");
    expect(action.label).toBe("Ansehen");
    opened.mockClear();
    action.run();
    expect(opened).toHaveBeenCalled();
  });

  it("nothing of it is loaded or shown before the person opens it", async () => {
    await page(false);
    await settle();
    expect(document.querySelector(".app")!.childElementCount).toBe(0);
  });
});

describe("a page that was loaded anew while files were on their way", () => {
  it("says it once, with the way to pick them again, and the PC hears that nothing more comes", async () => {
    sessionStorage.setItem("emberdeck.remote.send", JSON.stringify(["QEFCQ0RFRkdISUpLTE1OTw"]));
    await page(false);
    await done();
    const [text, action] = toast.mock.calls[0] as [string, { label: string }];
    expect(text).toBe("Die Seite wurde neu geladen. Bitte die übrigen Dateien noch einmal auswählen.");
    expect(action.label).toBe("Auswählen");
    expect(pc.asked("files.cancel")).toHaveLength(1);
    await page(true);
    expect(document.querySelector(".send-hint")!.textContent).toContain("Die Seite wurde neu geladen.");
    expect(toast).toHaveBeenCalledOnce();
  });
});
