// News on a phone's or tablet's card (widgets/NewsDirect.tsx): how high each headline's row is, where its picture stands and
// when a summary has room (newsPlan), and what an entry shows. The widths are the tests' estimate (evenRow.ts nameWidth), a
// little wider than a real font. The widget around them: infoDirect.test.tsx. Invented data.
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nameWidth } from "./evenRow";
import { cleanup, render } from "./test/dom";
import { listFit, type FitShape } from "./widgets/direct/FitList";
import { NewsDirect, newsPlan, type NewsEntry } from "./widgets/NewsDirect";
import { Newspaper } from "lucide-react";

const em = (text: string) => nameWidth(text);
const long = "Geschwindigkeitsbegrenzung auf der Stadtautobahn: Warum der Streit wieder aufflammt", english = "Central bank holds interest rates steady as inflation cools more slowly than forecast";
const headlines = { de: [long, "Glatteis", "Neues Werkzeug macht das Dashboard für zu Hause einfacher", "Wochenmarkt kehrt auf den alten Stadtplatz zurück", "Fünf Tipps für einen leiseren und kühleren Spiele-PC", "Radweg am Fluss öffnet nächsten Monat"],
  en: [english, "Black ice", "New open-source tool makes home dashboards easier to share", "Weekend market returns to the old town square", "Five tips for a quieter, cooler gaming PC", "Cycle path along the river opens next month"] };
const item = (title: string, more: Partial<NewsEntry> = {}): NewsEntry => ({ id: title, feedId: "f", title, published: Date.now() - 300_000, image: "https://example.com/picture.jpg", ...more });
const summary = "Anwohner wollen mehr Ruhe, Pendler weniger Stau. Der Stadtrat entscheidet im Januar.";
/** Lines a text takes in `room` px, words whole (as the browser breaks them). */
const lines = (text: string, font: number, room: number) => {
  let count = 1, used = 0;
  for (const part of text.split(/(?<=[\s-])/)) {
    const word = em(part.trim()) * font;
    if (used && used + word > room) { count++; used = 0; }
    used += word + (part.endsWith(" ") ? .28 * font : 0);
  }
  return count;
};

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("the rows of the news (newsPlan)", () => {
  it("makes a long headline's row higher than a short one's, lower in a wider column, and never higher than six lines", () => {
    const spec = newsPlan([item(long, { image: null }), item("Glatteis", { image: null })], false, em).spec({ width: 320, height: 400 }, 1, true);
    expect(spec.look).toBe("large plain");
    expect(spec.height(200, 0)).toBeGreaterThan(spec.height(200, 1) + 30);
    expect(spec.height(320, 0)).toBeLessThan(spec.height(200, 0));
    expect(spec.height(90, 0)).toBeCloseTo(6 * 14 * 1.3 + .8 * 14 + 15.7);
    // The narrowest column holds the longest word, so none is ever cut.
    expect(spec.width).toBeGreaterThan(em("Geschwindigkeitsbegrenzung") * 14);
  });

  it.each([["de", long], ["en", english]])("leaves every headline all its lines beside its picture, which is the same in every row (%s)", (_, title) => {
    const items = [item(title), item("Radweg am Fluss öffnet nächsten Monat"), item("Glatteis", { image: null }), item(title.split(" ").reverse().join(" "))], plan = newsPlan(items, true, em);
    let pictures = 0;
    for (let width = 190; width < 700; width += 23) for (let height = 60; height < 700; height += 37) {
      const spec = plan.spec({ width, height }, 1, true), font = spec.look!.startsWith("small") ? 13 : 14, fit = listFit({ width, height }, 4, spec, 1, true), heights = fit.heights ?? Array.from({ length: fit.rows }, () => fit.height);
      if (fit.shown < 2) continue;
      const beside = items.slice(0, fit.shown).flatMap((own, i) => {
        const high = heights[Math.floor(i / fit.cols)], { picture, over } = plan.shape(own, { width: fit.width, height: high, lowest: Math.min(...heights), look: spec.look });
        const room = fit.width - 12 - (picture ? 10 + picture : 12), need = lines(own.title, font, room) * font * 1.3 + .8 * font;
        // (Up to the six lines a row makes room for.)
        if (lines(own.title, font, room) <= 6) expect(need, `${width} x ${height}: ${own.title}`).toBeLessThanOrEqual((over ? .66 * high : high) + .5);
        return own.image && !over ? [picture] : [];
      });
      expect(new Set(beside).size, `${width} x ${height}`).toBeLessThanOrEqual(1);
      pictures += beside.filter((picture) => picture > 0).length;
    }
    expect(pictures).toBeGreaterThan(20);
  });

  /** The list's room in a card, and its text size (design/cardText.css, direct/fitList.css). */
  const room = (width: number, height: number, text: number, status: boolean) => {
    const flat = height <= 124, title = flat ? 0 : height < 175 ? 33 : height < 230 ? 40 : 44, side = flat || width < 260 ? 10 : 16;
    const scale = width < 190 || height < 130 ? Math.min(text, 1.08) : width < 260 || height < 180 ? Math.min(text, 1.2) : text;
    return { box: { width: width - 2 * side, height: height - title - (height < 91 ? 12 : flat ? 16 : height < 175 ? 8 : 16) - (status ? 18 * scale : 0) }, scale, title: !flat };
  };
  // The page's cells of a phone and a tablet, upright and turned.
  const pages: [string, number, number, number, number][] = [["phone upright", 58, 56.1, 6, 12], ["large phone turned", 73, 60, 12, 6], ["phone turned", 52.3, 38.2, 12, 6], ["tablet upright", 131, 94.2, 6, 12], ["tablet turned", 105.7, 104.2, 12, 6]];
  const fitted = (count: number, language: "de" | "en", pictures = true) => {
    const items = Array.from({ length: count }, (_, i) => item(headlines[language][i % 6], { id: `${i}`, image: i % 3 === 1 ? null : "x" })), plan = newsPlan(items, pictures, em);
    return (width: number, height: number, text = 1, status = false): FitShape & { look: string } => {
      const { box, scale, title } = room(width, height, text, status), spec = plan.spec(box, scale, title);
      return { ...listFit(box, count, spec, scale, title), look: spec.look! };
    };
  };
  it.each(["de", "en"] as const)("never shows fewer headlines on a larger card, with pictures and larger letters or without (%s)", (language) => {
    for (const count of [2, 3, 6, 40]) {
      const of = fitted(count, language);
      for (const [page, x, y, wide, high] of pages) for (const text of [1, 1.111]) for (const status of [false, true]) for (let h = 2; h <= high; h++) for (let w = 3; w <= wide; w++) {
        const now = of(w * x - 12, h * y - 12, text, status).shown, say = `${count} on ${page}, ${w}x${h}, text ${text}${status ? ", outage" : ""}`;
        expect(now, say).toBeGreaterThan(0);
        if (w < wide) expect(of((w + 1) * x - 12, h * y - 12, text, status).shown, `${say}, wider`).toBeGreaterThanOrEqual(now);
        if (h < high) expect(of(w * x - 12, (h + 1) * y - 12, text, status).shown, `${say}, higher`).toBeGreaterThanOrEqual(now);
      }
    }
  });
  it("shows as many headlines as it can on a small card, pictures and larger letters where they cost none", () => {
    const some = fitted(2, "de"), many = fitted(40, "de");
    expect(some(336, 662).look).toBe("large");
    expect(many(336, 662).look).toBe("large");
    // A narrow card has no room for a picture beside the words, a low one none for larger letters.
    expect(many(220, 662).look).toBe("small plain");
    expect(many(600, 102).look).toMatch(/^small/);
    expect(fitted(40, "de", false)(336, 662).look).toBe("large plain");
  });

  it("gives \"+N\" one place on a narrow card that hides its title, not two", () => {
    // Half of a phone wide: "Glatteis" needs 44 px, 6 px are between two rows.
    const plan = newsPlan(Array.from({ length: 40 }, (_, i) => item("Glatteis", { id: `${i}` })), true, em);
    const at = (height: number) => listFit({ width: 140, height }, 40, plan.spec({ width: 140, height }, 1, false));
    for (const [height, shown] of [[144, 2], [250, 4], [300, 5]]) expect(at(height), `${height} px`).toMatchObject({ rows: shown + 1, shown, hidden: 40 - shown, more: "cell" });
    // Room for two: one headline has the whole card and says how many more there are.
    expect(at(94)).toMatchObject({ rows: 1, shown: 1, hidden: 39, more: "card" });
  });

  const alone = (own: NewsEntry, width: number, height: number) => {
    const plan = newsPlan([own], true, em);
    return plan.shape(own, { width, height, alone: true, look: plan.spec({ width, height }, 1, height > 124).look });
  };
  it("puts the picture above the text of a tall card, beside it on a wide one, and leaves it out where the headline needs the room", () => {
    const own = item("Radweg am Fluss öffnet nächsten Monat");
    expect(alone(own, 250, 230)).toMatchObject({ over: true, picture: 0 });
    expect(alone(own, 310, 90)).toMatchObject({ over: false });
    expect(alone(own, 310, 90).picture).toBeGreaterThan(90);
    expect(alone(own, 130, 85)).toEqual({ over: false, picture: 0, summary: false });
    expect(alone({ ...own, image: null }, 250, 230)).toMatchObject({ over: false, picture: 0 });
  });
  it("shows a summary in lines that are left, never at the price of a picture above the text", () => {
    const own = item("Radweg am Fluss öffnet nächsten Monat", { summary });
    expect(alone({ ...own, image: null }, 250, 110).summary).toBe(true);
    expect(alone({ ...own, image: null }, 250, 60).summary).toBe(false);
    expect(alone({ ...own, image: null, summary: null }, 250, 110).summary).toBe(false);
    // Under half the picture's width in height it would be a strip.
    expect(alone(own, 300, 230)).toMatchObject({ over: true, summary: false });
    expect(alone(own, 300, 340)).toMatchObject({ over: true, summary: true });
  });
});

describe("the news on a card", () => {
  const show = async (items: NewsEntry[], width: number, height: number) => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
    await render(<div className="app"><div className="grid-stack-item-content"><div className="widget-body"><NewsDirect items={items} feedName={() => "Demo-News"} read={new Set(["Gelesen"])} when={() => "vor 5 Min."}
      onRead={() => undefined} onOpenLink={() => undefined} failed={[]} empty={{ title: "Keine Schlagzeilen.", icon: Newspaper }} pictures /></div></div></div>);
    return [...document.querySelectorAll<HTMLElement>(".fit-cell")];
  };
  it("marks what is not read yet with a dot and in the button's name; time and source stand under the headline", async () => {
    const [unread, read] = await show([item("Neu", { image: null }), item("Gelesen", { image: null })], 300, 160);
    expect(unread.getAttribute("aria-label")).toBe("Neu. vor 5 Min., Demo-News, ungelesen");
    expect(unread.querySelector(".news-dot")).not.toBeNull();
    expect([...unread.querySelectorAll(".fit-meta > span")].map((part) => part.textContent)).toEqual(["vor 5 Min.", "Demo-News"]);
    expect(read.getAttribute("aria-label")).toBe("Gelesen. vor 5 Min., Demo-News");
    expect(read.className).toContain("read");
    expect(read.querySelector(".news-dot")).toBeNull();
  });
  it("takes a picture away that cannot be loaded, so no broken frame stands beside the headline", async () => {
    const [cell] = await show([item("Mit Bild")], 310, 90), picture = cell.querySelector<HTMLElement>(".news-picture")!;
    expect(picture.hidden).toBe(false);
    await act(async () => { picture.querySelector("img")!.dispatchEvent(new Event("error")); });
    expect(picture.hidden).toBe(true);
  });
});
