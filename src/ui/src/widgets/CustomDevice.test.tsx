// A built widget on the cards of a phone or tablet (CustomDevice.tsx): what stands on a card of a size, what is a button
// there, and that everything else is one tap away. customArrange.test.ts asks about the places themselves. Invented data.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import type { Block, CustomWidget } from "../custom";
import { setLanguage } from "../i18n";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, click, getByRole, queryByRole, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Snapshot } from "../types";
import { CustomDevice } from "./CustomDevice";

const lamp = (label: string, entity: string): Omit<Block, "id"> => ({ type: "toggle", label, source: { kind: "ha", entity }, action: { kind: "ha", entity } }) as Omit<Block, "id">;
const button = (label: string): Omit<Block, "id"> => ({ type: "button", label, action: { kind: "deck", action: "micMute" } }) as Omit<Block, "id">;
const story = "Am Samstag zuerst zum Markt, danach das Paket abholen und die Lampe zurückbringen. Abends kommt Besuch.";
const built = (blocks: Omit<Block, "id">[], layout: CustomWidget["layout"] = "column"): CustomWidget => ({ layout, blocks: blocks.map((block, i) => ({ id: `b${i}`, ...block })) }) as CustomWidget;

/** Shows the widget with this much room on its card (happy-dom lays nothing out). */
async function on(width: number, height: number, custom?: CustomWidget, title?: string) {
  cleanup();
  vi.restoreAllMocks();
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<CustomDevice custom={custom} title={title} />);
}
const card = () => document.querySelector<HTMLElement>(".cw-device")!;
const buttons = () => [...card().querySelectorAll<HTMLElement>("button")];

beforeEach(() => fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot, haStatus: "Verbunden", haControls: [
  { id: "light.desk", domain: "light", state: "on", name: "Desk" }, { id: "light.hall", domain: "light", state: "unavailable", name: "Hall" }, { id: "light.floor", domain: "light", state: "off", name: "Floor" },
] } as unknown as Snapshot }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); });

describe("a built widget on a device's card", () => {
  it("one switch or button is the card itself", async () => {
    await on(120, 90, built([lamp("Stehlampe", "light.desk")]));
    expect(card().dataset.alone).toBe("toggle");
    expect(buttons()).toHaveLength(1);
    expect(getByRole("switch", "Stehlampe").getAttribute("aria-checked")).toBe("true");
    expect(card().querySelector(".cwd-switch")).not.toBeNull();
    await on(120, 90, built([button("Mikro stumm")]));
    expect(card().dataset.alone).toBe("button");
    expect(getByRole("button", "Mikro stumm")).toBe(buttons()[0]);
  });

  it("a switch that does not answer always says so: in a word, else by its dimmed sign", async () => {
    const custom = built([lamp("Stehlampe Arbeitszimmer", "light.hall"), lamp("Flur", "light.hall"), lamp("Leselampe", "light.floor"), lamp("Regal", "light.floor")]);
    let words = 0;
    for (const width of [84, 129, 160, 204, 260, 320]) for (const height of [60, 90, 112, 150, 200, 260]) {
      await on(width, height, custom);
      for (const tile of card().querySelectorAll<HTMLElement>("[data-away].cwd-tile")) {
        const state = tile.querySelector(".cwd-state")?.textContent;
        if (state) { words++; expect(["Nicht erreichbar", "Offline"]).toContain(state); }
        // Neither of them only where the names of all tiles needed the place of their signs.
        else if (!tile.querySelector(".cwd-switch")) expect(tile.style.getPropertyValue("--mark"), `${width}x${height}`).toBe("0px");
        expect(tile.getAttribute("aria-label")).toMatch(/: Nicht erreichbar$/);
      }
    }
    expect(words).toBeGreaterThan(20);
  });

  it("a button or switch keeps its name while the data it shows are empty, on every card", async () => {
    // A video in the browser has no album.
    fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot, media: { available: true, playing: true, title: "Video", artist: "", album: "" } } as unknown as Snapshot });
    const next = (type: "button" | "toggle", label?: string) => ({ type, label, source: { kind: "media", field: "album" }, action: { kind: "deck", action: "mediaNext" } }) as Omit<Block, "id">;
    for (const type of ["button", "toggle"] as const) for (const [label, name] of [["Nächster Titel", "Nächster Titel"], [" ", type === "button" ? "Knopf" : "Schalter"], [undefined, type === "button" ? "Knopf" : "Schalter"]] as const)
      // Without a name of its own it is called by its kind, which is shorter: fewer sizes say the same.
      for (const count of label?.trim() ? [1, 2, 4, 5] : [1, 4]) for (const width of label?.trim() ? [84, 146, 320] : [84, 320]) for (const height of label?.trim() ? [34, 38, 46, 54, 90, 200] : [34, 54, 200]) {
        await on(width, height, built(Array.from({ length: count }, () => next(type, label))));
        const names = [...card().querySelectorAll<HTMLElement>(".cwd-name, .cwd-value")], where = `${count} ${type} "${label}" ${width}x${height}`;
        expect(names.length, where).toBeGreaterThan(0);
        // Every word of it stands there; where the room ends "…" does.
        for (const el of names) expect(name.startsWith(el.textContent!.replace(/\s*…?\s*$/, "")) && el.textContent!.trim() !== "", `${where}: "${el.textContent}"`).toBe(true);
        for (const tile of card().querySelectorAll(".cwd-tile")) expect(tile.getAttribute("aria-label"), where).toMatch(new RegExp(`^${name}(: Aus)?$`));
        // Nothing is said about data that are not there.
        if (type === "button") expect(card().querySelector(".cwd-state"), where).toBeNull();
      }
    // A value with an action but no name of its own is at least called a value.
    await on(146, 90, built([{ ...next("button"), type: "value" } as Omit<Block, "id">]));
    expect(buttons().map((el) => el.getAttribute("aria-label"))).toEqual(["Wert"]);
  });

  it("a button carries the symbol the person chose on the PC, and the usual one where this version does not know it", async () => {
    const with_ = (sign?: string) => built([{ ...button("Mikro stumm"), ...(sign ? { sign } : {}) }]), drawn = () => card().querySelector(".cwd-sign")!.classList;
    await on(160, 120, with_());
    expect(drawn()).toContain("lucide-mic-off");
    await on(160, 120, with_("star"));
    await settle();
    expect(drawn()).toContain("lucide-star");
    for (const unknown of ["hologram", "constructor"]) {
      await on(160, 120, with_(unknown));
      await settle();
      expect(drawn(), unknown).toContain("lucide-mic-off");
    }
  });

  it("a button that starts a program shows the program's picture, as the PC sends it or as the picture of a phone on the PC knows it", async () => {
    const png = "data:image/png;base64,AA==", start = (over: object) => built([{ ...button("Browser"), sign: "app", action: { kind: "shortcut", id: "s" }, ...over } as Omit<Block, "id">]), picture = () => card().querySelector<HTMLImageElement>("img.cwd-sign")?.src;
    await on(160, 120, start({ image: png }));
    await settle();
    expect(picture()).toBe(png);
    fakeDeck.profile.shortcuts = [{ id: "s", label: "Browser", type: "app", target: "", icon: png }];
    await on(160, 120, start({}));
    await settle();
    expect(picture()).toBe(png);
    // Another symbol was chosen: that one.
    await on(160, 120, start({ sign: "star", image: png }));
    await settle();
    expect([picture(), card().querySelector(".cwd-sign")!.classList.contains("lucide-star")]).toEqual([undefined, true]);
  });

  it("a state is a word where the person has it in words, on a button too", async () => {
    const state: Omit<Block, "id"> = { type: "value", label: "Ruhe", source: { kind: "deck", field: "dnd" } };
    await on(200, 140, built([state]));
    expect(card().textContent).toContain("0");
    await on(200, 140, built([{ ...state, word: true }]));
    expect([card().textContent!.includes("Aus"), card().textContent!.includes("0")]).toEqual([true, false]);
  });

  it("a button says what its data read below its name, and nothing else about it changes", async () => {
    setLanguage("en");
    fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot, media: { available: true, playing: true, title: "A song with quite a long title", artist: "", album: "" } } as unknown as Snapshot });
    const lock = (source: unknown) => built([{ type: "button", label: "Lock", source, action: { kind: "power", action: "lock" } } as Omit<Block, "id">]);
    await on(220, 120, lock({ kind: "time", field: "time" }));
    expect(card().querySelector(".cwd-state")!.textContent).toMatch(/^\d\d:\d\d [AP]M$/);
    // A long title is no text to read from its beginning: the name stays in the middle of its button.
    await on(320, 120, lock({ kind: "media", field: "title" }));
    expect(getByRole("button", "Lock: A song with quite a long title").hasAttribute("data-story")).toBe(false);
  });

  it("\"+N\" opens the sheet with every block", async () => {
    const names = ["Mikro stumm", "Filmabend", "Musik", "Szene", "Garage"];
    await on(150, 92, built(names.map(button)));
    const shown = names.filter((name) => queryByRole("button", name));
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.length).toBeLessThan(5);
    await click(getByRole("button", `${5 - shown.length} weitere anzeigen`));
    const sheet = getByRole("dialog", "Eigenes Widget");
    expect(allByRole("button").filter((el) => sheet.contains(el)).map((el) => el.getAttribute("aria-label"))).toEqual(expect.arrayContaining(names));
  });

  it("a card without room for a finger per button is one button that opens them all", async () => {
    await on(84, 40, built([lamp("Stehlampe", "light.desk"), lamp("Flur", "light.hall"), button("Musik")]), "Wohnzimmer");
    expect(buttons().map((el) => el.getAttribute("aria-label"))).toEqual(["Wohnzimmer · Alle zeigen"]);
    // It names the first, a dot says that it is on.
    expect(card().querySelector(".cwd-value")?.textContent).toMatch(/^Stehlampe/);
    expect(card().querySelector(".cwd-dot")?.hasAttribute("data-on")).toBe(true);
    await click(buttons()[0]);
    expect(allByRole("switch").map((el) => el.getAttribute("aria-label"))).toEqual(["Stehlampe", "Flur: Nicht erreichbar"]);
  });

  it("a long text ends after a whole word and is read in the sheet", async () => {
    await on(120, 60, built([{ type: "text", text: story } as Omit<Block, "id">]));
    const text = card().querySelector(".cwd-value")!.textContent!, start = text.replace(/\s…$/, "");
    expect(text).toMatch(/\S\u00a0…$/);
    expect(story.startsWith(start)).toBe(true);
    expect(story.slice(start.length)).toMatch(/^[.,]? /);
    await click(getByRole("button", story));
    expect(getByRole("dialog").textContent).toContain(story);
    // With room for all of it there is nothing to open.
    await on(300, 220, built([{ type: "text", text: story } as Omit<Block, "id">]));
    expect(card().querySelector(".cwd-value")!.textContent).toBe(story);
    expect(buttons()).toHaveLength(0);
  });

  it("a picture far from the shape of its place stands whole, its colours behind it", async () => {
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(320);
    vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(100);
    const custom = built([{ type: "image", label: "Garten", image: "data:image/png;base64,AAAA" } as Omit<Block, "id">]);
    const shown = async (width: number, height: number) => {
      cleanup();
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
      await render(<CustomDevice custom={custom} />);
      await act(async () => { card().querySelector("img[alt=Garten]")!.dispatchEvent(new Event("load")); });
      return [card().querySelector("img[alt=Garten]")!.hasAttribute("data-fills"), card().querySelectorAll(".cwd-behind").length];
    };
    expect(await shown(120, 300)).toEqual([false, 1]);
    expect(card().querySelector(".cwd-behind")!.getAttribute("aria-hidden")).toBe("true");
    expect(await shown(300, 100)).toEqual([true, 0]);
  });

  it("nothing built yet says where that is done", async () => {
    await on(160, 120, undefined);
    expect(document.body.textContent).toContain("Noch leer");
    expect(document.body.textContent).toContain("Am PC einrichten.");
  });
});
