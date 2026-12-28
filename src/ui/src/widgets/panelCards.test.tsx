// What cards on the PC keep at any size (happy-dom, no host): whole parts instead of cut ones, "…" with the full text in the
// tooltip, values that stay readable. The sizes themselves are looked at in showcase/panelfit.showcase.ts. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../textWidth", async (original) => ({ ...(await original<object>()), textWidth: (text: string) => text.length * 7 }));
import { ClockFace } from "../clock/ClockFace";
import { wholeParts } from "../GitHubWidget";
import { setLanguage } from "../i18n";
import { newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { FriendRow, FriendsWidget, type Friend } from "../SteamFriends";
import { cssRules, selectorList } from "../test/cssRules";
import { cleanup, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Snapshot } from "../types";
import { LargeMixer } from "./Audio";
import { GameLibrary } from "./Games";

beforeEach(() => fakeDeck.reset());
afterEach(() => { cleanup(); document.body.replaceChildren(); vi.restoreAllMocks(); setLanguage("de"); });
const rect = (top: number, bottom: number) => ({ top, bottom, height: bottom - top, left: 0, right: 100, width: 100 }) as DOMRect;
/** The values a stylesheet gives `prop` in rules whose selector ends with `end`, each with the queries around it. */
const declared = (file: string, end: string, prop: string) => cssRules(readFileSync(join(__dirname, "..", file), "utf8"))
  .filter((rule) => selectorList(rule.selector).some((selector) => selector.endsWith(end)))
  .flatMap((rule) => rule.declarations.filter((d) => d.prop === prop).map((d) => ({ value: d.value, context: rule.context.join(" ").replaceAll("> =", ">=") })));

describe("GitHub", () => {
  it("leaves out whole what a large card is too low for, and brings it back", () => {
    const box = document.createElement("button");
    box.innerHTML = `<span class="gh-head"></span><span class="gh-large-chart"></span><span class="gh-large-commits"><small></small><small></small></span>`;
    let room = 100;
    vi.spyOn(box, "getBoundingClientRect").mockImplementation(() => rect(0, room));
    const parts = [...box.querySelectorAll<HTMLElement>(".gh-head, .gh-large-chart, small")];
    parts.forEach((part, i) => vi.spyOn(part, "getBoundingClientRect").mockReturnValue(rect(i * 40, i * 40 + 40)));
    const shown = () => { wholeParts(box); return parts.map((part) => !part.hidden); };
    expect(shown()).toEqual([true, true, false, false]);
    room = 120;
    expect(shown()).toEqual([true, true, true, false]);
    room = 160;
    expect(shown()).toEqual([true, true, true, true]);
  });

  it("shows its numbers in one row or two and two, never three and one", () => {
    // The columns come from the even row alone (styles/panels.css, evenRow.test.ts).
    expect(declared("styles/features.css", ".gh-numbers.compact", "grid-template-columns")).toEqual([]);
    expect(readFileSync(join(__dirname, "..", "GitHubWidget.tsx"), "utf8")).toContain(`className="gh-numbers compact even-row" style={evenRow(names)}`);
  });
});

describe("Steam friends", () => {
  const friend: Friend = { id: "1", name: "Kestrel", state: "online", game: "Lantern Woods", visible: true };
  /** Nothing is laid out in a test: the title line's room, the title (100 px) and the signs (6 px a letter) are told. */
  const sizes = (line: number, width: number, height: number) => {
    const told = (name: "clientWidth" | "clientHeight" | "scrollWidth" | "offsetWidth", value: (el: HTMLElement) => number) =>
      vi.spyOn(HTMLElement.prototype, name, "get").mockImplementation(function (this: HTMLElement) { return value(this); });
    told("clientWidth", (el) => (el.matches(".widget-title-bar") ? line : width));
    told("clientHeight", () => height);
    told("scrollWidth", (el) => (el.matches(".widget-heading-text") ? 100 : 0));
    told("offsetWidth", (el) => (el.matches(".friends-online") ? el.textContent!.length * 6 : 0));
  };

  it("show the game alone where “Spielt …” has no room, then an ellipsis, and all of it in the tooltip", async () => {
    const line = async (width: number) => { cleanup(); sizes(0, width, 0); return (await render(<FriendRow friend={friend} favorite={false} />)).querySelector<HTMLElement>(".friend-text small")!; };
    expect((await line(150)).textContent).toBe("Spielt Lantern Woods");
    const short = await line(100);
    expect([short.textContent, short.title]).toEqual(["Lantern Woods", "Spielt Lantern Woods"]);
    // The ellipsis belongs to the text beside the sign, not to the flex line of both.
    expect(declared("styles/features.css", ".friend-text small) > span", "text-overflow").map((d) => d.value)).toEqual(["ellipsis"]);
  });

  it("are counted in the title line of a low card where that fits beside the whole title, so a second one fits below", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "steam.friends" ? { ready: true, friends: [friend, { ...friend, id: "2", name: "Nova", game: null }] } : undefined));
    const show = async (line: number, height: number) => {
      cleanup();
      sizes(line, 380, height);
      await render(<div className="widget"><header className="widget-title-bar"><span className="widget-heading"><span className="widget-heading-text">Steam-Freunde</span></span></header>
        <div className="widget-body"><FriendsWidget widget={newWidget("friends")} /></div></div>);
      return [document.querySelector(".widget-title-bar > .friends-online[data-fits]")?.textContent, document.querySelector(".friends-summary")?.textContent];
    };
    const words = "2 online · 1 im Spiel";
    for (const height of [127, 137, 187]) expect(await show(380, height), `${height} px`).toEqual([words, undefined]);
    // Less room: the number alone; none: the line below the title. A higher card keeps it there.
    expect(await show(160, 137)).toEqual(["2 online", undefined]);
    expect(await show(120, 137)).toEqual([undefined, words]);
    expect(await show(380, 300)).toEqual([undefined, words]);
  });
});

describe("clock", () => {
  const file = "clock/designs.css";
  it("keeps the lower parts of letters whole in every small line", () => {
    for (const line of [".cf-date", ":is(.cf-zone,.wp-name,.wp-meta)"]) expect(declared(file, line, "padding-bottom").map((d) => d.value), line).toEqual([".14em"]);
  });

  it("puts a place's name and day beside its time in the middle of the row", () => {
    for (const row of [".world-row", ".world-row[data-rows]"]) {
      expect(declared(file, `${row} .world-place`, "align-content").map((d) => d.value), row).toEqual(["center"]);
      expect(declared(file, `${row} .wp-meta`, "grid-area").map((d) => d.value), row).toEqual(["2 / 1"]);
    }
  });

  it("never writes AM and PM smaller than 12 px on the PC", () => {
    expect(declared(file, ":is(.rings-time,.arc-time,.wp-time) small", "font-size").map((d) => d.value)).toEqual([expect.stringMatching(/^max\(12px,/)]);
  });

  it("keeps the time beside the analog face on one line and off the card's edge", () => {
    expect(declared("styles/features.css", ".analog-digital", "white-space").map((d) => d.value)).toEqual(["nowrap"]);
    expect(declared("styles/features.css", ".analog-clock.with-side", "padding-inline").map((d) => d.value)).toEqual([expect.stringMatching(/^clamp\(8px,/)]);
  });

  it("makes the analog face smaller where a long date below it takes two lines, so neither is cut", () => {
    const below = expect.stringContaining("max-aspect-ratio: 1/1");
    expect(declared("styles/features.css", ".analog-clock.with-side .analog-face", "flex-shrink")).toEqual([{ value: "1", context: below }]);
    expect(declared("styles/features.css", ".analog-clock.with-side .analog-face", "min-height")).toEqual([{ value: "0", context: below }]);
    expect(declared("styles/features.css", ".analog-side", "flex-shrink")).toEqual([{ value: "0", context: below }]);
  });

  it("writes the date inside the rings on lines of their own, never broken after the day's number", async () => {
    const lines = async (config: object) => {
      cleanup();
      return [...(await render(<ClockFace config={{ clockDesign: "rings", ...config }} time={new Date(2026, 11, 23, 4, 36)} />)).querySelectorAll(".rings-date > span")].map((line) => line.textContent);
    };
    expect(await lines({})).toEqual(["Mittwoch", "23. Dezember"]);
    expect(await lines({ clockWeek: true })).toEqual(["Mittwoch", "23. Dezember", "KW 52"]);
    expect(await lines({ clockWeek: true, clockDateStyle: "short" })).toEqual(["Mi., 23.12.", "KW 52"]);
  });

  it("gives the room of the lines a low card hides to the sun's arc, the rings and their time", () => {
    const values = (end: string, prop: string) => declared(file, end, prop).map((d) => d.value.replaceAll(" ", ""));
    expect(values(".arc-layout:has(.arc-line):has(.cf-zone)", "--arc-w")).toEqual(["min(100cqw,104cqh)", "min(100cqw,122cqh)", "min(100cqw,140cqh)"]);
    expect(values(".cf-rings:has(.cf-zone) .rings-wrap", "height")).toEqual(["min(100cqw,84cqh)", "min(100cqw,100cqh)"]);
    expect(values(".rings-time", "font-size").at(-1)).toBe("max(12px,20cqw)");
  });

  it("fits the longest day line of three and four places into its column", () => {
    const share = (places: number) => Number(/([\d.]+)cqw/.exec(declared(file, `.world-row[data-count="${places}"]`, "--wp-meta")[0].value)![1]) / 100;
    // "Tomorrow · +10 h" is about 8 em wide; a column also has its padding (three places 2.5cqw a side, four 3cqw - 10px).
    for (const width of [481, 823, 1240]) {
      expect(8 * Math.max(12, share(3) * width), `three at ${width}`).toBeLessThan((width - 32) / 3 - .05 * width);
      expect(8 * Math.max(12, share(4) * width), `four at ${width}`).toBeLessThan((width - 32) / 4 - 2 * Math.max(2, .03 * width - 10));
    }
  });

  it("gives a long date a second line on a narrow card", () => {
    expect(declared(file, ".cf-date", "white-space")).toContainEqual({ value: "normal", context: expect.stringContaining("max-width: 240px") });
  });
});

describe("games", () => {
  it("end below a whole row of covers", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "games.library" ? ["Skyline Drift", "Lantern Woods", "Tidewater"].map((title, i) => ({ id: `steam:${i}`, title, source: "Steam" })) : undefined));
    // Two covers beside each other, 200 px high; the card has room for 370 px.
    const row = (el: Element) => Math.floor([...el.parentElement!.children].indexOf(el) / 2) * 200;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) { return this.matches(".game-tile") ? rect(row(this), row(this) + 200) : rect(0, 370); });
    for (const [name, height] of [["clientHeight", 370], ["offsetHeight", 370], ["scrollHeight", 400]] as const) vi.spyOn(HTMLElement.prototype, name, "get").mockReturnValue(height);
    const grid = (await render(<GameLibrary />)).querySelector<HTMLElement>(".game-grid")!;
    expect(grid.children).toHaveLength(3);
    expect(grid.style.marginBottom).toBe("170px");
  });

  it("keep the lower parts of letters whole in the rows of a flat card", () => {
    const rows = expect.stringContaining("height < 461px");
    expect(declared("design/widgetLayout.css", ".game-tile :is(.game-tile-title,small)", "padding-bottom")).toEqual([{ value: ".14em", context: rows }]);
    expect(declared("design/widgetLayout.css", ".game-tile :is(.game-tile-title,small)", "margin-bottom")).toEqual([{ value: "-.14em", context: rows }]);
  });
});

describe("audio", () => {
  it("writes a program's name in whole words, each with its own ellipsis, never broken inside one", async () => {
    const audio = { devices: [{ id: "out", name: "Lautsprecher", flow: "Render", active: true, volume: .5, mute: false }], sessions: [{ id: "1", name: "Music production suite", deviceId: "out", playing: true, volume: .5, mute: false, pid: 1 }] };
    fakeDeck.reset({ snapshot: { ...emptySnapshot, audio } as Snapshot });
    const name = [...(await render(<LargeMixer />)).querySelectorAll<HTMLElement>(".mix-name")].find((el) => el.textContent === "Music production suite")!;
    expect([...name.querySelectorAll(".mix-word")].map((word) => word.textContent)).toEqual(["Music", "production", "suite"]);
    expect(name.closest<HTMLElement>(".mix-strip")!.title).toBe("Music production suite");
    const value = (part: string, prop: string) => declared("design/widgetLayout.css", part, prop).map((d) => d.value);
    for (const [prop, wanted] of [["display", "inline-block"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]) expect(value(".mix-word", prop), prop).toEqual([wanted]);
    // The letters follow the widest word, so dots come only below 12 px.
    // Where a name has one line, a word with a soft hyphen stays whole and counts whole.
    expect(value(".mix-title.long", "font-size").map((v) => /^clamp\(12px,.*\/ var\((--\w+)\)\),1em\)$/.exec(v)?.[1])).toEqual(["--word", "--whole", "--whole"]);
    expect(declared("design/widgetLayout.css", ".mix-word.soft", "white-space")).toContainEqual({ value: "nowrap", context: expect.stringContaining("height < 121px") });
  });

  it("gives the fader of a flat card the whole strip to grab, name and all", () => {
    expect(declared("design/widgetLayout.css", ".mix-strip .fader-hit", "inset")).toEqual([{ value: "-3px -2px calc(-1*var(--foot))", context: expect.stringContaining("height < 96px") }]);
    expect(declared("design/widgetLayout.css", ".mix-strip .fader-hit", "padding")).toContainEqual({ value: "3px 2px var(--foot)", context: expect.stringContaining("height < 96px") });
  });

  it("lets the fader of every card without mute buttons reach into the gap above its name", () => {
    expect(declared("design/widgetLayout.css", ".mix-strip .fader-hit", "margin-bottom")).toEqual([{ value: "-6px", context: expect.stringContaining("height < 205px") }]);
    expect(declared("design/widgetLayout.css", ".mix-strip .fader-hit", "padding-bottom")).toEqual([{ value: "6px", context: expect.stringContaining("height < 205px") }]);
  });

  it("makes a wide card's numbers no wider than the room beside the level", () => {
    const size = declared("design/widgetLayout.css", ".mix-strip .fader > output", "font-size").map((d) => d.value).find((v) => v.includes("28px"))!;
    expect(size).toContain("100cqw/var(--slots)");
  });

  it("ends the title's button before the list button where both stand close", () => {
    expect(declared("design/widgetLayout.css", ".widget-open:has(.mix-count)", "margin-inline-end")).toEqual([{ value: "0", context: expect.stringContaining("width < 262px") }]);
  });

  it("writes no % on a flat card that larger ones leave out", () => {
    const [low] = declared("design/widgetLayout.css", ".mix-number small", "display").filter((d) => d.value === "none");
    expect(low.context).toContain("width < 130px");
    expect(low.context).not.toContain("96px");
  });

  it("keeps a mixer name's box inside its strip on a flat card, whose sides are narrower", () => {
    for (const prop of ["margin-inline", "padding-inline"]) expect(declared("design/widgetLayout.css", ".mix-strip :is(.mix-name,.mix-title)", prop), prop).toEqual([{ value: "0", context: expect.stringContaining("height < 96px") }]);
  });

  it("keeps the mixer's list button off the strips below it on a low card", () => {
    expect(declared("design/widgetLayout.css", "[data-widget-kind=mixer] .widget-options", "height")).toEqual([{ value: "32px", context: expect.stringContaining("height < 150px") }]);
  });

  it("shows the volume on every mixer card", () => {
    expect(declared("design/widgetLayout.css", ".fader > output", "display").map((d) => d.value)).toEqual(["flex"]);
  });

  it("places the button for more devices beside the row of a flat card", () => {
    // The widget is the container "endpoints" itself: a query of it never reaches its own box.
    const own = declared("design/controlCards.css", ".audio-devices-widget[data-paged]", "position");
    expect(own.map((d) => d.value)).toEqual(["relative"]);
    expect(own[0].context).not.toContain("endpoints");
    expect(declared("design/controlCards.css", ".audio-devices-more", "position").map((d) => d.value)).toEqual(["absolute"]);
  });
});

describe("hardware", () => {
  it("keeps the rows of a flat card in line with its title", () => {
    const body = ".widget-body:has(.default-sensors:not(.graphs))";
    // Only cards without room (narrow, or so flat that there is no title) set an inner edge of their own.
    expect(declared("design/widgets.css", body, "padding").map((d) => d.context)).toEqual([expect.stringContaining("height < 113px")]);
    expect(declared("design/widgets.css", body, "padding-inline").map((d) => d.context)).toEqual([expect.stringContaining("width < 226px")]);
  });
});

describe("letters", () => {
  it("keep their foot on a channel's button and on a PC action", () => {
    const file = "design/panelCards.css";
    // styles/touch-widgets.css cuts every span of such a button, also the box around its lines; only the lines need it.
    expect(declared(file, ".discord-quick .deck-channel", "overflow").map((d) => d.value)).toEqual(["visible"]);
    const room = (line: string) => [declared(file, line, "padding-bottom")[0]?.value, declared(file, line, "margin-bottom")[0]?.value];
    for (const line of [".deck-channel > span", ":is(.discord-profile > div:last-child > *,.deck-channel > small)", ".deck-tile-text :is(strong,small,.fit-label)"])
      expect(room(line), line).toEqual([".1em", "-.1em"]);
    // On a small tile the box around name and state cuts as well.
    expect(room(".deck-tile .deck-tile-text")).toEqual(["3px", "-3px"]);
  });

  it("keep all of the \"…\" beside a centred line that is too long", () => {
    // The browser adds it to the line as it stands in the middle, so up to half of it is outside.
    const line = ".deck-message > span", value = (property: string) => declared("design/panelCards.css", line, property)[0]?.value;
    expect([value("padding-inline"), value("margin-inline")]).toEqual([".45em", "-.45em"]);
  });
});

describe("picture frame", () => {
  it("gives the name and the date of a picture a second line on a narrow card", () => {
    const value = (property: string) => declared("design/panelCards.css", ".photo-info > *", property);
    expect(value("white-space")).toEqual([{ value: "normal", context: expect.stringMatching(/width < 190px\) and \(height >= 110px/) }]);
    // Never broken inside a word: a word that is too long ends with "…" (design/widgetFit.css).
    expect([value("overflow-wrap")[0]?.value, value("hyphens")[0]?.value]).toEqual(["normal", "manual"]);
  });
});

describe("Codex and Claude", () => {
  it("never keep a scroll bar beside the hint, which is there whole or not at all", () => {
    expect(declared("design/panelCards.css", ".development-output[data-hint] > div", "overflow").map((d) => d.value)).toEqual(["hidden"]);
    expect(readFileSync(join(__dirname, "Agents.tsx"), "utf8")).toContain(`className="development-output" data-hint={hint ? "" : undefined}`);
  });
});

describe("network", () => {
  it("wraps the line of ping and loss instead of cutting it", () => {
    expect(declared("design/widgets.css", ".net-ping-row", "flex-wrap").map((d) => d.value)).toContain("wrap");
    expect(declared("design/widgets.css", ".net-ping-row > span", "white-space").map((d) => d.value)).toContain("nowrap");
  });
});
