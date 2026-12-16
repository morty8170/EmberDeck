// The shared "+N" of the direct controls (lane L9a fix round 2): useFitCount measures how many entries of a size fit
// the CONTENT box of their container (padding left out) and keeps the last place for "+N"; PlusChip is that "+N", a
// finger-sized button named „{n} weitere anzeigen“ that opens the sheet with everything (WidgetSheet).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cssRules } from "../../test/cssRules";
import { cleanup, click, getByRole, queryByRole, render } from "../../test/dom";
import { WidgetSheet } from "../sheet/WidgetSheet";
import { fitCount, PlusChip, useFitCount } from "./PlusChip";

describe("fitCount (pure)", () => {
  it("shows everything that fits, else keeps the last place for +N", () => {
    // 280 × 80 of content, entries 60 × 60 with 8 px gaps: 4 across, 1 row.
    expect(fitCount({ width: 280, height: 80 }, { width: 60, height: 60 }, 8, 4)).toEqual({ shown: 4, hidden: 0, capacity: 4 });
    expect(fitCount({ width: 280, height: 80 }, { width: 60, height: 60 }, 8, 7)).toEqual({ shown: 3, hidden: 4, capacity: 4 });
    // Two rows.
    expect(fitCount({ width: 280, height: 140 }, { width: 60, height: 60 }, 8, 12)).toEqual({ shown: 7, hidden: 5, capacity: 8 });
    // Not even one place: everything behind "+N" (the widget decides where the chip goes).
    expect(fitCount({ width: 40, height: 40 }, { width: 60, height: 60 }, 8, 3)).toEqual({ shown: 0, hidden: 3, capacity: 0 });
    // Not laid out yet: everything (no empty first frame).
    expect(fitCount({ width: 0, height: 0 }, { width: 60, height: 60 }, 8, 5)).toEqual({ shown: 5, hidden: 0, capacity: 0 });
    expect(fitCount({ width: 280, height: 80 }, { width: 60, height: 60 }, 8, 0)).toEqual({ shown: 0, hidden: 0, capacity: 4 });
  });

  it("places one column of shrunk entries in a container narrower than one entry (an iPhone card at 3 columns)", () => {
    // About 90 px of content, entries 120 × 44 with 4 px gaps: one column (the entry shrinks to the width), one row – the
    // one entry shows and "+N" shares its place (the widget puts the chip beside it).
    expect(fitCount({ width: 90, height: 60 }, { width: 120, height: 44 }, 4, 8)).toEqual({ shown: 1, hidden: 7, capacity: 1 });
    // Four rows: three entries and the last place for "+N".
    expect(fitCount({ width: 90, height: 200 }, { width: 120, height: 44 }, 4, 8)).toEqual({ shown: 3, hidden: 5, capacity: 4 });
    expect(fitCount({ width: 90, height: 60 }, { width: 120, height: 44 }, 4, 1)).toEqual({ shown: 1, hidden: 0, capacity: 1 });
  });
});

/** ResizeObserver under control. */
class FakeResizeObserver {
  static all: FakeResizeObserver[] = [];
  targets = new Set<Element>();
  constructor(private callback: () => void) { FakeResizeObserver.all.push(this); }
  observe(el: Element) { this.targets.add(el); }
  unobserve(el: Element) { this.targets.delete(el); }
  disconnect() { this.targets.clear(); }
  static fire(el: Element) { for (const o of FakeResizeObserver.all) if (o.targets.has(el)) o.callback(); }
}

const people = ["Alex", "Bea", "Cem", "Dana", "Eli", "Finn", "Gina"];
let box = { width: 300, height: 100 };
function Room() {
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const { shown, hidden } = useFitCount(list, { width: 60, height: 60 }, 8, people.length);
  return <>
    <ul ref={list} className="room" style={{ padding: 10 }}>
      {people.slice(0, shown).map((name) => <li key={name}>{name}</li>)}
      {hidden > 0 && <li><PlusChip ref={more} count={hidden} onOpen={() => setOpen(true)} /></li>}
    </ul>
    {open && <WidgetSheet title="Alle" returnFocus={more} onClose={() => setOpen(false)}><ul>{people.map((name) => <li key={name}>{name}</li>)}</ul></WidgetSheet>}
  </>;
}

describe("useFitCount and PlusChip", () => {
  beforeEach(() => {
    FakeResizeObserver.all = [];
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    box = { width: 300, height: 100 };
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => box.width);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => box.height);
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("measures the content box (padding left out) and turns the rest into +N, which opens the sheet with everyone", async () => {
    await render(<Room />);
    // 300 × 100 minus 10 px padding = 280 × 80: 4 places, 3 people and "+4".
    expect([...document.querySelectorAll(".room > li")].map((li) => li.textContent)).toEqual(["Alex", "Bea", "Cem", "+4"]);
    const chip = getByRole("button", "4 weitere anzeigen");
    await click(chip);
    expect(queryByRole("dialog", "Alle")?.querySelectorAll("li")).toHaveLength(7);
  });

  it("measures again when the card changes size (turned, resized)", async () => {
    await render(<Room />);
    box = { width: 600, height: 100 };
    await act(async () => { FakeResizeObserver.fire(document.querySelector(".room")!); });
    expect([...document.querySelectorAll(".room > li")].map((li) => li.textContent)).toEqual(people);
    expect(queryByRole("button", /weitere anzeigen/)).toBeNull();
  });

  it("counts in screen pixels on a smaller level of a device card's body, so every level shows the same count (fit fix FF4)", async () => {
    // remote.css draws a body level z70 at zoom .7: the list's own CSS px are larger than the screen's (420 × 160 CSS px
    // are 294 × 112 on the screen). Counted in CSS px, z70 had room for everyone and stayed the level (the phone fit
    // bench: Home-Schalter, mixer and PC actions "fit only at zoom .7"); counted on the screen it is the full level's count.
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(() => box.width);
    const rect = (scale: number) => vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() =>
      ({ x: 0, y: 0, left: 0, top: 0, width: box.width * scale, height: box.height * scale, right: box.width * scale, bottom: box.height * scale, toJSON: () => ({}) }) as DOMRect);
    box = { width: 420, height: 160 };
    rect(0.7);
    await render(<div className="widget-body" data-fit="z70"><Room /></div>);
    // (420 − 20) × (160 − 20) CSS px = 280 × 98 on the screen: 4 places, 3 people and "+4" – as at the full level.
    expect([...document.querySelectorAll(".room > li")].map((li) => li.textContent)).toEqual(["Alex", "Bea", "Cem", "+4"]);
    cleanup();
    // At the full level (and outside a device body) a scaled box (a transform, an animation) changes nothing.
    rect(0.5);
    await render(<div className="widget-body" data-fit="full"><Room /></div>);
    expect([...document.querySelectorAll(".room > li")].map((li) => li.textContent)).toEqual(people);
  });

  it("is a finger-sized button (44 px)", () => {
    const rules = cssRules(readFileSync(join(__dirname, "plusChip.css"), "utf8"));
    const own = rules.find((r) => r.selector === ".plus-chip")!.declarations;
    expect(own).toEqual(expect.arrayContaining([{ prop: "min-width", value: "44px", important: false }, { prop: "min-height", value: "44px", important: false }]));
  });
});
