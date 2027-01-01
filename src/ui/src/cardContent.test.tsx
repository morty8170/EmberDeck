// Component tests (happy-dom, no host): what small cards say. The drive that is meant, the charge before the note about
// what cannot be read, limits in shared columns, and no German rest on an English card. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { limitColumns, limitWindows } from "./agentLimits";
import { setLanguage } from "./i18n";
import { defaultProfile, newWidget } from "./profile";
import { cardTextScale } from "./featureHooks";
import { mixerStripCapacity } from "./mixer";
import { emptySnapshot } from "./snapshotStore";
import { BatteriesWidget, StorageWidget } from "./SystemWidgets";
import { cleanup, click, getByRole, render } from "./test/dom";
import { fakeDeck } from "./test/fakeDeck";
import { labelsMissingInName } from "./test/labelInName";
import type { AgentState, Snapshot, WidgetKind } from "./types";
import { WidgetContent } from "./widgets";
import { MediaWidget } from "./widgets/Media";
import { soon } from "./test/soon";

/** The box the card gives the widget. */
const box = (width: number, height: number) => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
};
const show = async (snapshot: Partial<Snapshot>, kind: WidgetKind, config = {}) => {
  cleanup();
  fakeDeck.reset({ snapshot: { ...emptySnapshot, ...snapshot } as Snapshot });
  const widget = { ...newWidget(kind), config };
  await render(kind === "storage" ? <StorageWidget widget={widget} /> : kind === "batteries" ? <BatteriesWidget widget={widget} /> : <WidgetContent widget={widget} />);
};
beforeEach(() => fakeDeck.reset());
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); });

describe("small cards with a title bar", () => {
  const css = (file: string) => readFileSync(join(__dirname, file), "utf8");
  const px = (text: string, pattern: RegExp) => (pattern.exec(text) ?? []).slice(1).map(Number);

  it("keep the drive's ring and the two lines below it whole", () => {
    const [off] = px(css("styles/features.css"), /\(width < 201px\) and \(height >= 125px\) \{ \.storage-ring \{ width: min\(110px, 44cqw, calc\(100cqh - (\d+)px\)\)/);
    // 2.5 × 2 at 1024 × 600 and 2 × 1.5 at 1280 × 720. Measured: 41 px for the title bar and the edges, 40 px for the lines.
    for (const [width, height] of [[196, 153], [197, 142]]) expect(41 + Math.min(110, width * .44, height - off) + 40).toBeLessThanOrEqual(height);
  });
  it("have room for two entries below the next appointment", () => {
    const [next, item] = px(css("design/widgets.css"), /\(156px <= height < 190px\) \{\s*& \.agenda \.calendar-next \{padding-block:(\d+)px\}\s*& \.agenda \.calendar-item \{padding-block:(\d+)px\}/);
    // Three rows at 800 × 480. Measured: 122 px of body; 39 px for the next one, 5 px gap, 17 px for the day, 21.5 px per entry.
    expect(39 + 2 * next + 5 + 17 + 2 * (21.5 + 2 * item)).toBeLessThanOrEqual(122);
  });
});

describe("drives", () => {
  const drive = (letter: string, label: string, free: number) => ({ letter, label, total: 1e12, free, format: "NTFS", media: "ssd", ready: true, temperature: 41 });
  const storage = (...letters: string[]) => ({ storage: { at: 1, drives: letters.map((letter, i) => drive(letter, ["System", "Spiele", "Archiv", "Daten"][i], 3e11)) } }) as unknown as Partial<Snapshot>;

  it("names every drive on the smallest cards instead of one ring without a name", async () => {
    // The body of a 2 × 2 card at 800 × 480, 1280 × 800 and of a 4 × 3 card at 800 × 480.
    for (const [width, height] of [[102, 93], [181, 156], [232, 112]] as const) {
      box(width, height);
      await show(storage("C:", "D:", "E:"), "storage");
      expect([...document.querySelectorAll(".drive-letter")].map((el) => el.textContent)).toEqual(["C:", "D:", "E:"]);
      expect(document.querySelector(".storage-ring")).toBeNull();
    }
  });
  it("says how many drives a very low card leaves out", async () => {
    box(102, 70);
    await show(storage("C:", "D:", "E:", "F:"), "storage");
    expect([...document.querySelectorAll(".drive-letter")].map((el) => el.textContent)).toEqual(["C:", "D:"]);
    expect(document.body.textContent).toContain("+2 weitere");
  });
  /** The text size a card grants (--card-text, design/cardText.css). */
  const grant = (text: number) => vi.spyOn(window, "getComputedStyle").mockReturnValue({ getPropertyValue: () => String(text) } as unknown as CSSStyleDeclaration);
  it("keeps the rows and that line whole at every text size", async () => {
    const css = readFileSync(join(__dirname, "design/widgetFit.css"), "utf8");
    /** The height of a line: max(floor, clamp(floor, share of the card, most) * text) and its line-height. */
    const high = (rule: RegExp, width: number, text: number) => {
      const { line, floor, share, most } = Object.fromEntries(Object.entries(rule.exec(css)!.groups!).map(([name, value]) => [name, Number(value)]));
      return line * Math.max(floor, text * Math.min(most, Math.max(floor, width * share / 100)));
    };
    const size = /font-size:max\((?<floor>\d+)px,calc\(clamp\(\d+px,(?<share>[\d.]+)cqw,(?<most>\d+)px\) \* var\(--card-text\)\)\)/.source;
    const row = new RegExp(`\\.drive-row\\.line \\{line-height:(?<line>[\\d.]+);& > \\* \\{${size}`), rest = new RegExp(`\\.storage-widget\\.compact \\.storage-more \\{${size};line-height:(?<line>[\\d.]+)`);
    // Text sizes and the lowest body of the cards that grant them.
    for (const [text, lowest] of [[.8, 44], [1, 44], [1.08, 45], [1.2, 80], [1.4, 130]]) for (const width of [102, 301, 380]) for (let height = lowest; height <= 300; height += 9) {
      box(width, height);
      grant(text);
      await show(storage(..."CDEFGHIJKL"), "storage");
      const rows = document.querySelectorAll(".drive-row.line").length, more = document.querySelector(".storage-more")?.textContent;
      expect(more, `${width}x${height}, text ${text}`).toBe(rows < 10 ? `+${10 - rows} weitere` : undefined);
      expect(rows * high(row, width, text) + (more ? 4 + high(rest, width, text) : 0), `${width}x${height}, text ${text}`).toBeLessThanOrEqual(height);
    }
  });
  it("names one drive even where a single line and the count have to do", async () => {
    for (const height of [44, 45, 46, 60]) {
      box(102, height);
      await show(storage("C:", "D:", "E:"), "storage");
      expect([...document.querySelectorAll(".drive-letter")].map((el) => el.textContent), `${height} px`).toEqual(["C:"]);
      expect(document.body.textContent).toContain("+2 weitere");
    }
  });
  it("shows every drive without a rest to scroll to: with details, then as lines, never fewer", async () => {
    for (const [width, height, letters, rows] of [[380, 270, "CDE", "details"], [380, 270, "CDEFG", "details"], [380, 230, "CDEFG", "lines"], [470, 330, "CDEF", "details"], [280, 200, "CDEF", "details"], [280, 200, "CDEFG", "lines"]] as const) {
      box(width, height);
      await show(storage(...[...letters].map((l) => `${l}:`)), "storage");
      expect([...document.querySelectorAll(".drive-letter")].map((el) => el.textContent), `${letters} ${width}x${height}`).toEqual([...letters].map((l) => `${l}:`));
      expect(document.querySelectorAll(".drive-row.line").length > 0).toBe(rows === "lines");
      expect(document.querySelector(".storage-more")).toBeNull();
      if (rows === "details") expect(document.querySelector<HTMLElement>(".drive-list")!.style.getPropertyValue("--drives")).toBe(String(letters.length));
    }
  });
  it("keeps the details a row leaves out in its title", async () => {
    box(380, 270);
    await show(storage("C:"), "storage", { storageDetails: ["type", "temp"] });
    expect(document.querySelector(".drive-row")?.getAttribute("title")).toMatch(/System.*SSD.*41 °C/);
  });
  /** The temperatures one can see (the line below the bar is hidden in compact rows, styles/features.css, and without
   * `below`: rows too low for it). */
  const heats = (below = true) => [...document.querySelectorAll(`.drive-temp, .drive-cell small, .storage-tiny-text small${below ? ", .storage-widget:not(.compact) .drive-meta > span" : ""}`)]
    .map((el) => /\d+ °C/.exec(el.textContent ?? "")?.[0]).filter(Boolean);
  it("tells every drive's temperature in each form of the card that has room for it", async () => {
    // Strip, two rows, compact rows, lines, ring, rows with details: wide and narrow.
    for (const [width, height, letters] of [[590, 90, "CDE"], [590, 120, "CD"], [250, 100, "CD"], [590, 150, "CDE"], [1216, 150, "CDE"], [380, 100, "CDE"], [280, 90, "CDE"],
      [170, 150, "C"], [380, 100, "C"], [590, 380, "CDE"], [280, 200, "CDEF"], [206, 122, "CD"], [175, 114, "CD"], [175, 360, "CDE"]] as const) {
      box(width, height);
      await show(storage(...[...letters].map((l) => `${l}:`)), "storage");
      expect(heats(), `${letters} ${width}x${height}`).toEqual([...letters].map(() => "41 °C"));
      await show(storage(...[...letters].map((l) => `${l}:`)), "storage", { storageDetails: ["type", "speed"] });
      expect(document.body.textContent).not.toContain("°C");
    }
  });
  it("leaves the temperature out of all rows alike where a long name or a narrow card needs the room", async () => {
    const long = { storage: { at: 1, drives: [drive("C:", "System", 3e11), drive("D:", "Sicherungen und Archiv", 3e11)] } } as unknown as Partial<Snapshot>;
    box(190, 100);
    await show(long, "storage");
    expect(document.querySelectorAll(".pair .drive-row")).toHaveLength(2);
    expect(heats()).toEqual([]);
    expect(document.querySelector(".drive-row")?.getAttribute("title")).toContain("41 °C");
    box(120, 90);
    await show(storage("C:", "D:", "E:"), "storage");
    expect(document.querySelectorAll(".drive-row.line")).toHaveLength(3);
    expect(heats()).toEqual([]);
  });
  it("makes the letters a little smaller where that gives every drive its line of details", async () => {
    const text = async (width: number, height: number, letters: string) => {
      box(width, height);
      await show(storage(...[...letters].map((l) => `${l}:`)), "storage");
      expect(document.querySelectorAll(".storage-widget:not(.compact) .drive-row")).toHaveLength(letters.length);
      return parseFloat(document.querySelector<HTMLElement>(".drive-list")!.style.getPropertyValue("--drive-text"));
    };
    // 2.37 lines of letters, the bar and the gaps (design/widgetFit.css) are the drive's share of the card.
    for (const [width, height, letters] of [[590, 140, "CD"], [460, 114, "CD"], [590, 176, "CDE"], [800, 450, "CDEFGH"]] as const) {
      const share = (height - (letters.length - 1) * 10) / letters.length, size = await text(width, height, letters);
      expect(size).toBeGreaterThanOrEqual(14);
      expect(size * 2.37 + 18).toBeLessThanOrEqual(share);
    }
    // Room for it anyway, or not even with the smallest letters.
    expect(await text(590, 380, "CDE")).toBeNaN();
    expect(await text(590, 346, "CDEFGH")).toBeNaN();
  });
  it("never loses the temperature when the card grows", async () => {
    const widths = [100, 150, 175, 200, 240, 280, 420, 590, 1216], heights = [44, 60, 76, 90, 110, 128, 155, 200, 380];
    // With large text a small card grants less of it (design/cardText.css; its edges and title around the body).
    for (const user of [1, 1.4]) for (const letters of ["C", "CD", "CDE", "CDEFGH"]) {
      const seen: [number, number][] = [];
      for (const width of widths) for (const height of heights) {
        box(width, height);
        grant(Math.min(user, width < 158 || height < 85 ? 1.08 : width < 228 || height < 135 ? 1.2 : 1.4));
        await show(storage(...[...letters].map((l) => `${l}:`)), "storage");
        if (heats((height + 10) / letters.length >= 62).length) seen.push([width, height]);
        else expect(seen.filter(([w, h]) => w <= width && h <= height), `${letters} ${width}x${height}, text ${user}`).toEqual([]);
      }
      expect(seen.length).toBeGreaterThan(30);
    }
  });
  it("leaves only the place of the one drive empty that has no temperature, without a hint", async () => {
    for (const [width, height] of [[590, 150], [590, 380], [380, 100]] as const) {
      box(width, height);
      await show({ storage: { at: 1, drives: [drive("C:", "System", 3e11), { ...drive("D:", "Archiv", 3e11), temperature: null, temperatureIssue: "asleep" }, drive("E:", "Spiele", 3e11)] } } as unknown as Partial<Snapshot>, "storage");
      expect([...document.querySelectorAll(".drive-temp")].map((el) => el.textContent)).toEqual(["41 °C", "", "41 °C"]);
      expect(document.querySelector(".storage-note")).toBeNull();
    }
  });
  it("keeps the letter beside the ring of a single drive", async () => {
    box(102, 93);
    await show(storage("C:"), "storage");
    expect(document.querySelector(".storage-ring")).not.toBeNull();
    expect(document.querySelector(".storage-tiny-text")?.textContent).toContain("C:");
  });
});

describe("the text size a card grants", () => {
  const granted = (value: string) => {
    vi.spyOn(window, "getComputedStyle").mockReturnValue({ getPropertyValue: () => value } as unknown as CSSStyleDeclaration);
    return cardTextScale(document.body);
  };
  it("is read as a number, also from a small card's limit", () => {
    // The browser hands out the limit as written: min(1.4,1.2). Read as 1 it gave the mixer strips too narrow for their names.
    expect(["1.4", " 1", "min(1.4,1.2)", "min( 0.8 , 1.08 )", ""].map(granted)).toEqual([1.4, 1, 1.2, 0.8, 1]);
    expect(mixerStripCapacity(330, 6, granted("min(1.4,1.2)"))).toBeLessThan(mixerStripCapacity(330, 6, 1));
  });
});

describe("batteries", () => {
  const device = (name: string, level: number, charging = false) => ({ id: name, name, type: "mouse", connection: "receiver", level, charging, connected: true, source: "Test" });
  const batteries = (count: number, more = {}) => ({ batteries: { at: 1, devices: ["Testmaus", "Testtastatur", "Testheadset", "Testcontroller"].slice(0, count).map((n, i) => device(n, 80 - i * 20, i === 3)),
    unsupported: [{ name: "Testempfänger", reason: "Herstellereigenes Protokoll" }], ...more } }) as unknown as Partial<Snapshot>;
  const view = () => document.querySelector<HTMLElement>(".r2-batteries")!;

  it("leads with the charge; what cannot be read is a small question mark with the whole sentence as its name", async () => {
    box(181, 88); // 2 × 1 at 1280 × 800
    await show(batteries(1), "batteries");
    expect(view().dataset.view).toBe("one");
    expect(document.querySelector(".battery-value")?.textContent).toBe("80\u202f%");
    expect(document.querySelector(".battery-text strong")?.textContent).toBe("Testmaus");
    expect(document.body.textContent).not.toContain("nicht lesbar");
    await click(getByRole("button", "Ein weiteres Gerät nicht lesbar"));
    expect(document.querySelector("[role=dialog]")?.textContent).toContain("Testempfänger");
  });
  it("shows the names as long as a line per device fits, then symbols and values", async () => {
    box(232, 100); await show(batteries(4), "batteries");
    expect(view().dataset.view).toBe("lines");
    box(181, 80); await show(batteries(4), "batteries");
    expect(view().dataset.view).toBe("grid");
    expect(view().dataset.notes).toBe("icon"); // a column beside the values
    box(102, 93); await show(batteries(4), "batteries");
    expect(view().dataset.notes).toBe("cell"); // two values side by side, the mark below them
    expect(document.querySelector(".battery-list .battery-help-icon")).not.toBeNull();
    box(370, 240); await show(batteries(4), "batteries");
    expect(view().dataset.view).toBe("list");
    expect(document.querySelector(".battery-help-link")?.textContent).toBe("Ein weiteres Gerät nicht lesbar");
  });
  it("shows symbols on the narrowest cards, where the question mark's column leaves no room for names", async () => {
    // The body of a 2 × 4 card at 800 × 480, then without anything that cannot be read and with room for the note's own row.
    box(102, 189); await show(batteries(4), "batteries");
    expect([view().dataset.view, view().dataset.notes]).toEqual(["grid", "cell"]);
    await show(batteries(4, { unsupported: [] }), "batteries");
    expect(view().dataset.view).toBe("list");
    box(102, 317); await show(batteries(4), "batteries");
    expect([view().dataset.view, view().dataset.notes]).toEqual(["list", "row"]);
  });
  it("shows whole chips only on a strip: the ones with the least charge, the others counted", async () => {
    const chips = () => [...document.querySelectorAll(".battery-chip strong")].map((el) => el.textContent);
    box(346, 36); await show(batteries(4), "batteries"); // the body of a 6 × 1 card at 800 × 480
    expect(chips()).toEqual(["80", "60", "40", "20"]);
    expect(document.querySelector(".battery-more")).toBeNull();
    await show({ batteries: { at: 1, devices: [70, 20, 90, 50, 60, 100].map((level) => device(`Testgerät ${level}`, level)), unsupported: [] } } as unknown as Partial<Snapshot>, "batteries");
    expect(chips()).toEqual(["20", "50", "60"]);
    expect(document.querySelector(".battery-more")?.textContent).toBe("+3");
  });
  it("names a failed source in the note and in the help", async () => {
    box(181, 88);
    await show(batteries(1, { unsupported: [], failedProviders: ["Logitech HID++"] }), "batteries");
    await click(getByRole("button", "Nicht lesbar: Logitech"));
    expect(document.querySelector("[role=dialog]")?.textContent).toContain("Nicht lesbar: Logitech");
  });
});

describe("usage limits", () => {
  const window = (minutes: number, usedPercent: number) => ({ usedPercent, windowDurationMins: minutes, resetsAt: Math.floor(Date.now() / 1000) + 3600 });
  const agent = (primary?: object, secondary?: object) => ({ status: "Verbunden", sessions: [], installed: true, limitsAt: new Date().toISOString(), limits: { rateLimits: { primary, secondary } } }) as unknown as AgentState;

  it("puts the same window of both agents into the same place, and says when it starts anew", async () => {
    // Codex reports only its week (as its first window), Claude five hours and the week.
    await show({ codex: agent(window(10080, 42)), claude: agent(window(300, 21), window(10080, 8)) }, "limits");
    const column = (label: string) => [...document.querySelectorAll<HTMLElement>(`[aria-label^="${label} Nutzungslimits"] .quota-place`)].map((place) => place.style.gridColumn);
    expect(column("Codex")).toEqual(["2"]);
    expect(column("Claude")).toEqual(["1", "2"]);
    expect([...document.querySelectorAll(".quota-heads .quota-windows span")].map((el) => el.textContent)).toEqual(["5 Std.", "Woche"]);
    // In an hour: from 23:00 on that is tomorrow, and the day stands before it.
    expect(document.querySelector(".quota-gauge")?.getAttribute("title")).toMatch(/^Woche: 42\u202f% genutzt, Reset (?:\p{L}+ )?\d\d:\d\d/u);
  });
  const row = (name: string) => document.querySelector(`section[aria-label^="${name} "]`)!;
  it("says in a strip why an agent has no limits, and only what is missing leads to the settings", async () => {
    const claude = agent(window(300, 21), window(10080, 8));
    for (const [language, state, words, way] of [["de", agent(), "Keine Daten", null], ["en", agent(), "No data", null],
      ["de", { ...agent(), status: "Nicht verbunden" }, "Nicht verbunden", "Codex: Nicht verbunden. Einrichten"], ["en", { ...agent(), installed: false }, "Not installed", "Codex: Not installed. Set up"]] as const) {
      setLanguage(language);
      await show({ codex: state as AgentState, claude }, "limits");
      expect(row("Codex").querySelector("p")?.textContent).toBe(words);
      expect(row("Codex").querySelector("button")?.getAttribute("aria-label") ?? null).toBe(way);
      expect(row("Codex").getAttribute("aria-label")).toContain(words);
      expect(row("Codex").querySelectorAll(".quota-gauge")).toHaveLength(0);
      expect(row("Claude").querySelectorAll(".quota-gauge")).toHaveLength(2);
    }
  });
  it("is one calm card when nobody has data, and leads from what is missing to the settings", async () => {
    await show({ codex: agent(), claude: { ...agent(), auth: { loggedIn: false, authMethod: "" } } as AgentState }, "limits");
    expect(document.querySelector(".quota-card")).toBeNull();
    expect(document.querySelector(".empty-state")?.textContent).toContain("Codex: Keine Daten, Claude: Nicht angemeldet");
    const asked: unknown[] = [], listen = (event: Event) => asked.push((event as CustomEvent).detail);
    globalThis.addEventListener("emberdeck:open-settings", listen);
    try { await click(getByRole("button", "Einrichten")); } finally { globalThis.removeEventListener("emberdeck:open-settings", listen); }
    expect(asked).toEqual(["agents"]);
    // Nothing about the automatic refresh while nobody is signed in.
    expect(document.querySelector(".limits-auto-note")).toBeNull();
  });
  it("keeps a window without a value as a dash in its own place", async () => {
    await show({ codex: agent({ windowDurationMins: 10080, resetsAt: null }), claude: agent(window(300, 21), window(10080, 8)) }, "limits");
    const gauge = row("Codex").querySelector<HTMLElement>(".quota-gauge")!;
    expect([gauge.parentElement!.style.gridColumn, gauge.querySelector("strong")?.textContent]).toEqual(["2", "—"]);
    expect(gauge.getAttribute("title")).toBe("Woche: keine Daten");
    expect(document.querySelector(".quota-rest")).toBeNull();
  });
  it("does not name columns whose windows differ between the agents", () => {
    const codex = limitWindows("codex", agent(window(180, 10), window(10080, 5))), claude = limitWindows("claude", agent(window(300, 10), window(10080, 5)));
    expect(limitColumns([codex, claude])).toEqual({ columns: ["short", "week"], names: null });
    expect(limitColumns([limitWindows("codex", agent())])).toEqual({ columns: [], names: null });
  });
  it("shows the switched-off refresh in words that are part of the button's name", async () => {
    for (const language of ["de", "en"] as const) {
      setLanguage(language);
      await show({ claude: agent(window(300, 21), window(10080, 8)) }, "limits");
      expect(document.querySelector(".limits-auto-note")).not.toBeNull();
      expect(labelsMissingInName()).toEqual([]);
    }
  });
});

describe("cards without content", () => {
  it("the media card names its offer in full, whatever wording fits", async () => {
    const profile = defaultProfile();
    profile.settings.weather = { ...profile.settings.weather, enabled: true };
    fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, media: undefined } as Snapshot });
    await render(<MediaWidget widget={newWidget("media")} />);
    expect(document.querySelector(".media-rest strong")?.textContent).toBe("Keine Wiedergabe");
    expect(getByRole("button", "Wetter zeigen, solange nichts läuft").querySelector(".fit-label")).not.toBeNull();
    expect(labelsMissingInName()).toEqual([]);
  });
  it("the game library has its button inside the empty state, not below the card", async () => {
    fakeDeck.reset();
    await render(<WidgetContent widget={newWidget("game")} />);
    await soon(() => expect(document.querySelector(".empty-state")?.textContent).toContain("Keine Spiele gefunden"));
    expect(document.querySelector(".empty-state button")?.textContent).toBe("Spiel selbst hinzufügen");
  });
});

describe("the agent card", () => {
  const state = (sessions: object[] = []) => ({ status: "Nicht verbunden", sessions, installed: true }) as unknown as AgentState;
  const words = () => [...document.querySelectorAll(".dev-card-name > strong, .dev-card-name .agent-state, .dev-card-title")].map((el) => el.textContent);
  it("speaks the interface's language without a task", async () => {
    setLanguage("en");
    await show({ codex: state() }, "agents", { agent: "codex" });
    expect(words()).toEqual(["Codex", "Not connected", "Codex is not set up"]);
    await show({ codex: { ...state(), status: "Verbunden" } }, "agents", { agent: "codex" });
    // (What Codex does elsewhere nobody knows here: development/now.ts, unseenOf.)
    expect(words()).toEqual(["Codex", "Ready", "No task in EmberDeck"]);
  });
  it("says calmly that an agent is not set up instead of „Bereit“, and its button leads to the next step", async () => {
    await show({ codex: { ...state(), status: "Nicht angemeldet", connection: { setup: "signedOut" } } }, "agents", { agent: "codex" });
    expect(words()).toEqual(["Codex", "Nicht angemeldet", "Codex ist nicht eingerichtet"]);
    expect(document.body.textContent).not.toContain("Bereit");
    const asked: unknown[] = [], listen = (event: Event) => asked.push((event as CustomEvent).detail);
    window.addEventListener("emberdeck:open-settings", listen);
    try { await click(getByRole("button", "Einrichten")); } finally { window.removeEventListener("emberdeck:open-settings", listen); }
    expect(asked).toEqual(["agents"]);
  });
  it("names its agent and keeps the whole title of the task", async () => {
    fakeDeck.reset({ profile: defaultProfile() });
    const title = "Ein langer Titel, der auf keine Karte passt, und noch ein paar Worte dazu";
    await show({ claude: state([{ id: "s", status: "running", title, cwd: "C:\\Test\\projekt", owned: true }]) }, "agents", { agent: "claude" });
    expect(words()).toEqual(["Claude", "Arbeitet", title]);
    expect(document.querySelector(".dev-card-title > button")?.getAttribute("title")).toBe(title);
  });
  it("carries the name its person gave it", async () => {
    await show({ codex: { ...state(), status: "Verbunden" } }, "agents", { agent: "codex", title: "Mein Helfer" });
    expect(words()[0]).toBe("Mein Helfer");
  });
});
