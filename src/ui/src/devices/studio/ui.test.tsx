// The studio's small controls: chosen with a tap and with the keys, every choice of one rank equally wide, and a panel that
// finds its place, closes in every usual way and gives the focus back.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, useRef, useState } from "react";
import { cleanup, click, getByRole, key, queryByRole, render, type } from "../../test/dom";
import { Popover, SearchField, Segmented, spotFor } from "./ui";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const sizes = [{ id: "small", label: "Klein" }, { id: "medium", label: "Mittel" }, { id: "large", label: "Groß" }] as const;

describe("one of a few", () => {
  it("is one group of equally wide fields, chosen with a tap or the arrow keys", async () => {
    const chosen = vi.fn();
    function Sizes() {
      const [value, setValue] = useState<"small" | "medium" | "large">("medium");
      return <Segmented label="Größe" options={sizes} value={value} onChange={(id) => { chosen(id); setValue(id); }} />;
    }
    await render(<Sizes />);
    const group = getByRole("radiogroup", "Größe");
    expect(group.classList.contains("even-row")).toBe(true);
    expect(group.style.getPropertyValue("--even-n")).toBe("3");
    await click(getByRole("radio", "Groß"));
    expect(chosen).toHaveBeenLastCalledWith("large");
    // One Tab stop, the arrows move and choose, round the end.
    expect(getByRole("radio", "Groß").tabIndex).toBe(0);
    expect(getByRole("radio", "Klein").tabIndex).toBe(-1);
    getByRole("radio", "Groß").focus();
    await key(getByRole("radio", "Groß"), "ArrowRight");
    expect(chosen).toHaveBeenLastCalledWith("small");
    // The chosen one again changes nothing.
    chosen.mockClear();
    await click(getByRole("radio", "Klein"));
    expect(chosen).not.toHaveBeenCalled();
  });
});

describe("the search field", () => {
  it("has a name, and is emptied with its button and with Escape before anything behind it closes", async () => {
    const outside = vi.fn();
    function Find() {
      const [text, setText] = useState("");
      return <div onKeyDown={outside}><SearchField value={text} onChange={setText} label="Widget suchen" /></div>;
    }
    await render(<Find />);
    const field = document.querySelector("input")!;
    expect(document.querySelector(`label[for="${field.id}"]`)?.textContent).toBe("Widget suchen");
    expect(queryByRole("button", "Suche leeren")).toBeNull();
    await type(field, "uhr");
    await click(getByRole("button", "Suche leeren"));
    expect(field.value).toBe("");
    await type(field, "uhr");
    await key(field, "Escape");
    expect(field.value).toBe("");
    expect(outside).not.toHaveBeenCalled();
    await key(field, "Escape");
    expect(outside).toHaveBeenCalledTimes(1);
  });
});

describe("a panel at an element", () => {
  const screen = { width: 1280, height: 720 }, panel = { width: 200, height: 100 };
  it("stands on the wanted side, on another one where that has no room, and always inside the window", () => {
    expect(spotFor({ left: 600, top: 300, width: 80, height: 40 }, panel, "bottom", screen)).toEqual({ placement: "bottom", left: 540, top: 348 });
    expect(spotFor({ left: 600, top: 660, width: 80, height: 40 }, panel, "bottom", screen)).toEqual({ placement: "top", left: 540, top: 552 });
    expect(spotFor({ left: 0, top: 300, width: 80, height: 40 }, panel, "left", screen)).toEqual({ placement: "right", left: 88, top: 270 });
    expect(spotFor({ left: 0, top: 0, width: 44, height: 44 }, panel, "bottom", screen).left).toBe(8);
    // A menu beside a tall element starts where that one starts, and still ends inside the window.
    expect(spotFor({ left: 600, top: 300, width: 80, height: 40 }, panel, "left", screen, true)).toEqual({ placement: "left", left: 392, top: 300 });
    expect(spotFor({ left: 600, top: 660, width: 80, height: 40 }, panel, "left", screen, true).top).toBe(612);
    const tight = spotFor({ left: 10, top: 10, width: 300, height: 180 }, { width: 310, height: 190 }, "bottom", { width: 330, height: 210 });
    expect(tight.left).toBeGreaterThanOrEqual(8);
    expect(tight.top).toBeGreaterThanOrEqual(8);
  });

  it("opens at its button with the focus inside, closes with Escape or a press beside it, and gives the focus back", async () => {
    function Menu() {
      const button = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false);
      return <><button ref={button} onClick={() => setOpen(!open)}>Mehr</button><i id="beside" />
        <Popover open={open} anchor={button} label="Mehr" onClose={() => setOpen(false)}><button>Löschen</button></Popover></>;
    }
    await render(<Menu />);
    const button = getByRole("button", "Mehr");
    button.focus();
    await click(button);
    const menu = getByRole("dialog", "Mehr");
    expect(menu.contains(document.activeElement)).toBe(true);
    // Tab does not leave it.
    const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    await act(async () => { document.activeElement!.dispatchEvent(tab); });
    expect([tab.defaultPrevented, menu.contains(document.activeElement)]).toEqual([true, true]);
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(queryByRole("dialog", "Mehr")).toBeNull();
    expect(document.activeElement).toBe(button);
    await click(button);
    await act(async () => { getByRole("button", "Löschen").dispatchEvent(new Event("pointerdown", { bubbles: true })); });
    expect(queryByRole("dialog", "Mehr")).not.toBeNull();
    await act(async () => { document.getElementById("beside")!.dispatchEvent(new Event("pointerdown", { bubbles: true })); });
    expect(queryByRole("dialog", "Mehr")).toBeNull();
  });
});
