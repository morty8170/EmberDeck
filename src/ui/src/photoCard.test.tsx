// The picture frame on a phone or tablet (PhotoFrame.tsx, remote/photoCard.css): the picture is the whole card, what it says
// lies on it, and without a picture it is the shared empty card (widgets/direct/DeviceEmpty.tsx). The PC's panel keeps its
// own look. Invented data only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { act } from "react";
import { newDeviceLayout } from "./deviceLayouts";
import { setLanguage } from "./i18n";
import { defaultProfile } from "./profile";
import { cssRules } from "./test/cssRules";
import { cleanup, click, getByRole, render, settle } from "./test/dom";
import { fakeDeck } from "./test/fakeDeck";
import { asRole } from "./test/roles";
import type { HostRole } from "./transport";
import type { WidgetConfig } from "./types";
import { StandbyBackdrop } from "./standby/StandbyBackdrop";
import { WidgetContent } from "./widgets";

const source: WidgetConfig = { photoSource: { id: "p1", name: "Urlaub", kind: "folder" }, photoOrder: "name" };
const listing = { found: true, missing: 0, items: [{ url: "https://photos.emberdeck.local/a.jpg", name: "Hafen am Abend", date: Date.UTC(2026, 8, 12, 12) }] };

async function show(config: WidgetConfig, answer: unknown = listing, role: HostRole = "remote") {
  asRole(role);
  const profile = defaultProfile();
  if (role !== "panel") profile.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
  fakeDeck.reset({ profile });
  fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "photos.list" ? answer : undefined));
  await render(<div className="grid-stack-item-content"><div className="widget-body"><WidgetContent widget={{ id: "w-photos", kind: "photos", x: 0, y: 0, w: 4, h: 3, config }} /></div></div>);
  await settle();
}
const frame = () => document.querySelector<HTMLElement>(".photo-frame")!;
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); asRole("panel"); });

describe("the picture frame without a picture", () => {
  const gone = { found: false, exists: false, unsupported: 0, missing: 0, items: [] };
  const empty = () => document.querySelector<HTMLElement>(".device-empty")!;
  const says = () => [empty().querySelector("strong")!.textContent, empty().querySelector("p")?.textContent];
  it("says on a phone what is missing, and offers nothing that only the PC can do", async () => {
    await show({});
    expect(says()).toEqual(["Eigene Bilder zeigen", "Am PC einrichten."]);
    expect(document.querySelector("button, .photo-picker, .photo-picker-pc")).toBeNull();
    cleanup();
    await show(source, gone);
    expect(says()).toEqual(["Bilder nicht gefunden", expect.stringMatching(/^„Urlaub“ wurde verschoben/)]);
    cleanup();
    await show(source, { ...gone, exists: true });
    expect(says()).toEqual(["Keine passenden Bilder", expect.stringMatching(/^Der Ordner „Urlaub“ enthält keine/)]);
    cleanup();
    await show(source, { ...gone, exists: true, unsupported: 12 });
    expect(says()).toEqual(["Keine passenden Bilder", expect.stringMatching(/^„Urlaub“ enthält 12 Bilder in einem Format/)]);
    cleanup();
    // The PC keeps screenshots to itself: the phone says so, and names nothing it cannot do.
    await show(source, { ...gone, exists: true, kept: true });
    expect(says()).toEqual(["Keine passenden Bilder", "In „Urlaub“ liegen Screenshots. EmberDeck zeigt sie nur am PC."]);
  });
  it("says while it reads the folder that it does", async () => {
    await show(source, new Promise(() => undefined));
    expect(says()).toEqual(["Bilder werden gelesen …", undefined]);
    expect(empty().querySelector("svg.spin")).not.toBeNull();
  });
  it("keeps its own look and the way to choose pictures on the PC's panel", async () => {
    await show(source, gone, "panel");
    expect(frame().className).toBe("photo-frame empty");
    expect([...frame().children].map((part) => part.localName)).toEqual(["svg", "strong", "span", "div"]);
    expect(getByRole("button", "Ordner wählen")).toBeTruthy();
    expect(empty()).toBeNull();
  });
  it.each(["remote", "panel"] as const)("reads the folder again when its pictures cannot be read (%s)", async (role) => {
    await show(source, listing, role);
    const image = () => document.querySelector<HTMLImageElement>(".photo-layer.entering")!;
    await act(async () => { image().dispatchEvent(new Event("error")); });
    await settle();
    const reads = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "photos.list").length;
    const before = reads();
    // On a phone the whole card is the button, and what it does is no dialog.
    const again = getByRole("button", role === "panel" ? "Neu einlesen" : "Bilder nicht lesbar. Neu einlesen");
    expect(again.hasAttribute("aria-haspopup")).toBe(false);
    await click(again);
    await settle();
    expect(reads()).toBe(before + 1);
    expect(image()).not.toBeNull();
  });
});

describe("a picture that does not load", () => {
  const many = (names: string[]) => ({ ...listing, items: names.map((name, i) => ({ url: `https://photos.emberdeck.local/${name}.png`, name, date: i })) });
  const image = () => document.querySelector<HTMLImageElement>(".photo-layer.entering");
  const fail = async () => { await act(async () => { image()!.dispatchEvent(new Event("error")); }); await settle(); };
  it.each(["remote", "panel"] as const)("is skipped, and one that loads counts the others anew (%s)", async (role) => {
    await show(source, many(["a", "b", "c"]), role);
    expect(image()!.alt).toBe("a");
    await fail();
    expect(image()!.alt).toBe("b");
    await act(async () => { image()!.dispatchEvent(new Event("load")); });
    await fail();
    expect(image()!.alt).toBe("c");
  });
  // The PC leaves out what it refused (PhotoService.List): what a phone sent must not stop the person's own pictures.
  it.each(["remote", "panel"] as const)("does not stop the show when the PC has refused five in a row (%s)", async (role) => {
    // The newest first: the pictures that stay are the first ones of the PC's list before and after.
    await show({ ...source, photoOrder: "date" }, many(["1", "2", "3", "4", "5", "6", "7"]), role);
    for (let i = 0; i < 4; i++) await fail();
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "photos.list" ? many(["1", "2"]) : undefined));
    await fail();
    expect(["1", "2"]).toContain(image()?.alt);
  });
  it("nor the photos behind the Standby", async () => {
    asRole("panel");
    fakeDeck.reset({ profile: defaultProfile() });
    let offered = many(["1", "2", "3", "4", "5", "6"]);
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "photos.list" ? offered : undefined));
    await render(<StandbyBackdrop look={{ template: "photoFrame", background: "photo", photoSource: { id: "p1", name: "Urlaub", kind: "folder" }, photoSeconds: 30, cover: false, drift: false }} reducedTransparency={false} />);
    await settle();
    const behind = () => document.querySelector<HTMLImageElement>(".standby-photo.current");
    const first = behind()!.getAttribute("src")!;
    for (let i = 0; i < 5; i++) {
      // The first one of the list stays, whatever the shuffle did.
      if (i === 4) offered = many(["1", "2"]);
      await act(async () => { behind()!.dispatchEvent(new Event("error")); });
      await settle();
    }
    expect(first).toMatch(/^https:\/\/photos\.emberdeck\.local\//);
    expect(behind()?.getAttribute("src")).toMatch(/\/[12]\.png$/);
  });
  it("still stops when nothing changed, as with a drive that is gone", async () => {
    await show(source, many(["1", "2", "3", "4", "5", "6", "7"]), "panel");
    for (let i = 0; i < 5; i++) await fail();
    expect(image()).toBeNull();
    expect(getByRole("button", "Neu einlesen")).toBeTruthy();
  });
});

describe("the whole picture, never cut off", () => {
  const layers = () => [...document.querySelectorAll<HTMLImageElement>(".photo-frame > img")].map((image) => image.className.split(" ")[0]);
  it("stands before itself on a phone, so its card has no empty edge; a cut picture and the PC's panel do without", async () => {
    await show({ ...source, photoFit: "contain" });
    expect(layers()).toEqual(["photo-behind", "photo-layer"]);
    const [behind, picture] = document.querySelectorAll<HTMLImageElement>(".photo-frame > img");
    expect(behind.getAttribute("src")).toBe(picture.getAttribute("src"));
    // It says nothing a screen reader would read twice.
    expect([behind.getAttribute("alt"), behind.getAttribute("aria-hidden")]).toEqual(["", "true"]);
    cleanup();
    await show(source);
    expect(layers()).toEqual(["photo-layer"]);
    cleanup();
    await show({ ...source, photoFit: "contain" }, listing, "panel");
    expect(layers()).toEqual(["photo-layer"]);
  });
});

describe("what a picture says", () => {
  const lines = () => [...document.querySelectorAll<HTMLElement>(".photo-info > *")].map((line) => line.textContent);
  it("puts the card's own title on the picture of a phone, before its name and date; the panel has its title line", async () => {
    await show({ ...source, title: "Sommer", photoInfo: true });
    expect(lines()).toEqual(["Sommer", "Hafen am Abend", "12. September 2026"]);
    cleanup();
    await show({ ...source, title: "Sommer" });
    expect(lines()).toEqual(["Sommer"]);
    cleanup();
    await show({ ...source, title: "Sommer", hideTitle: true });
    expect(lines()).toEqual([]);
    cleanup();
    await show({ ...source, title: "Sommer", photoInfo: true }, listing, "panel");
    expect(lines()).toEqual(["Hafen am Abend", "12. September 2026"]);
    expect(document.querySelector(".photo-info")!.hasAttribute("data-fit")).toBe(false);
  });
  it("leaves out the picture's name before its date where the lines do not fit whole", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(180);
    let widths: Record<string, number> = { all: 260, date: 170 };
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) { return widths[this.dataset.fit ?? ""] ?? 0; });
    const info = () => document.querySelector<HTMLElement>(".photo-info")!;
    await show({ ...source, title: "Sommer", photoInfo: true });
    expect(info().dataset.fit).toBe("date");
    cleanup();
    widths = { all: 260, date: 200, title: 230 };
    await show({ ...source, title: "Sommer", photoInfo: true });
    expect(info().dataset.fit).toBe("title");
  });
  it("lets a file's name break after its underscores, never inside a part of it", async () => {
    const named = { ...listing, items: [{ ...listing.items[0], name: "IMG_20260912__183022_Panorama" }] };
    await show({ ...source, photoInfo: true }, named);
    const name = document.querySelector(".photo-info > strong")!;
    expect(name.innerHTML.split(/<wbr\s*\/?>/)).toEqual(["IMG_", "20260912__", "183022_", "Panorama"]);
    expect(name.getAttribute("title")).toBe("IMG_20260912__183022_Panorama");
  });
  it("writes the date in the interface's language", async () => {
    setLanguage("en");
    vi.spyOn(navigator, "language", "get").mockReturnValue("en-US");
    await show({ ...source, photoInfo: true });
    expect(lines()).toEqual(["Hafen am Abend", "September 12, 2026"]);
  });
  it("keeps both badges beside each other instead of one over the other", async () => {
    await show(source, { ...listing, missing: 3, truncated: true });
    const notes = document.querySelectorAll(".photo-notes");
    expect(notes).toHaveLength(1);
    expect([...notes[0].children].map((note) => note.textContent)).toEqual(["3 fehlen", "1 von mehr als 1 Bildern"]);
    cleanup();
    await show(source);
    expect(document.querySelector(".photo-notes")).toBeNull();
  });
});

describe("the picture frame's stylesheets", () => {
  it("are its own: no class of the shared list, whose styles come only with a card that shows one", async () => {
    await show(source);
    const onPhone = frame().className;
    cleanup();
    await show(source, listing, "panel");
    expect(onPhone).toBe(frame().className);
    expect(onPhone).not.toMatch(/\bfit-(box|list|cell)\b/);
  });

  const read = (file: string) => cssRules(readFileSync(join(__dirname, file), "utf8"), file);
  const card = read("remote/photoCard.css");
  const value = (end: string, prop: string, context = 0) => card.filter((rule) => rule.selector.endsWith(end) && rule.context.length === context).flatMap((rule) => rule.declarations).filter((d) => d.prop === prop).at(-1)?.value;
  const weight = (selector: string) => (selector.match(/\.[\w-]+|\[[^\]]+\]|:(?!not|is|has)[\w-]+/g) ?? []).length;

  it("gives the picture the whole card and outweighs the flat cards' padding (remote.css)", () => {
    expect(value(".widget > .widget-title-bar", "display")).toBe("none");
    expect(value(".widget > .widget-body", "padding")).toBe("0");
    const body = card.find((rule) => rule.selector.endsWith(".widget > .widget-body"))!;
    const others = [...read("remote/remote.css"), ...read("styles/features.css"), ...read("design/mobile.css")]
      .filter((rule) => /\.widget-body$/.test(rule.selector) && rule.declarations.some((d) => d.prop.startsWith("padding")));
    expect(others.length).toBeGreaterThan(2);
    for (const other of others) for (const selector of other.selector.split(/,(?![^(]*\))/)) expect(weight(body.selector), selector).toBeGreaterThan(weight(selector));
  });
  it("leaves the arrows above the picture's own button and visible on a device; a narrow or very low card shows them with the keyboard", () => {
    const picture = read("widgets/infoDirect.css").find((rule) => rule.selector === ".info-open.photo-open")!.declarations.find((d) => d.prop === "z-index")!.value;
    expect(Number(value(".photo-nav", "z-index"))).toBeGreaterThan(Number(picture));
    expect(value(".photo-nav", "opacity")).toBe(".85");
    expect(value(".photo-nav", "width")).toBe("44px");
    const hidden = card.filter((rule) => rule.declarations.some((d) => d.prop === "opacity" && d.value === "0"));
    expect(hidden.map((rule) => [rule.context[0], rule.selector.split(" ").at(-1)])).toEqual([["@container deck-widget (width < 200px) or (height < 90px)", ".photo-nav:not(:focus-visible)"]]);
  });
  it("applies to phones and tablets only", () => {
    for (const rule of card) expect(rule.selector.startsWith(":root[data-ultra] .app[data-role=device] "), rule.selector).toBe(true);
  });
});
