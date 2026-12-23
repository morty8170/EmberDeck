// The shared "+N" of the direct controls: a finger-sized button named „{n} weitere anzeigen“ that opens the sheet with
// everything (WidgetSheet), and the room inside an element as the lists count it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cssRules } from "../../test/cssRules";
import { cleanup, click, getByRole, queryByRole, render } from "../../test/dom";
import { WidgetSheet } from "../sheet/WidgetSheet";
import { contentBox, PlusChip } from "./PlusChip";

const people = ["Alex", "Bea", "Cem", "Dana", "Eli", "Finn", "Gina"];
function Room() {
  const [open, setOpen] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  return <>
    <ul>{people.slice(0, 3).map((name) => <li key={name}>{name}</li>)}</ul>
    <PlusChip ref={more} count={people.length - 3} onOpen={() => setOpen(true)} />
    {open && <WidgetSheet title="Alle" returnFocus={more} onClose={() => setOpen(false)}><ul>{people.map((name) => <li key={name}>{name}</li>)}</ul></WidgetSheet>}
  </>;
}

describe("PlusChip", () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it("opens the sheet with everyone", async () => {
    await render(<Room />);
    const chip = getByRole("button", "4 weitere anzeigen");
    expect(chip.textContent).toBe("+4");
    await click(chip);
    expect(queryByRole("dialog", "Alle")?.querySelectorAll("li")).toHaveLength(7);
  });

  it("identifies the list and keeps its open action when only the count fits", async () => {
    const open = vi.fn();
    await render(<PlusChip count={3} context={{ title: "Termine", icon: <svg /> }} onOpen={open} />);
    const chip = getByRole("button", "Termine · 3 weitere anzeigen");
    expect(chip.querySelector("svg")).not.toBeNull();
    expect(chip.textContent).toBe("+3");
    await click(chip);
    expect(open).toHaveBeenCalledOnce();
  });

  it("gives the room of a smaller level of a card in screen pixels, so every level counts the same", async () => {
    // remote.css draws a body level z70 at zoom .7: the element's own CSS px are larger than the screen's.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(420);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(160);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(420);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 294, height: 112 } as DOMRect);
    const room = async (level: string) => {
      await render(<div className="widget-body" data-fit={level}><ul style={{ padding: 10 }} /></div>);
      const size = contentBox(document.querySelector("ul")!); cleanup();
      return [Math.round(size.width), Math.round(size.height)];
    };
    expect(await room("z70")).toEqual([280, 98]);
    // At the full level a scaled box (a transform, an animation) changes nothing.
    expect(await room("full")).toEqual([400, 140]);
  });

  it("is a finger-sized button (44 px)", () => {
    const rules = cssRules(readFileSync(join(__dirname, "plusChip.css"), "utf8"));
    const own = rules.find((r) => r.selector === ".plus-chip")!.declarations;
    expect(own).toEqual(expect.arrayContaining([{ prop: "min-width", value: "44px", important: false }, { prop: "min-height", value: "44px", important: false }]));
  });
});
