// The layout editor's three lines (happy-dom, fake time): what can be done, until the first press, key or the time runs out.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditHint, HINT_MS } from "./EditHint";
import { setLanguage } from "./i18n";
import { cleanup, queryByRole, render } from "./test/dom";

const hint = () => queryByRole("status");
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => { setLanguage("de"); vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); setLanguage("de"); });

describe("EditHint", () => {
  it.each([
    ["de", ["Ziehen: verschieben oder tauschen", "Ecke: Größe ändern", "Antippen: einstellen oder entfernen"]],
    ["en", ["Drag: move or swap", "Corner: resize", "Tap: settings or remove"]],
  ] as const)("says in three lines what can be done (%s)", async (language, lines) => {
    setLanguage(language);
    await render(<EditHint />);
    expect([...hint()!.querySelectorAll("span")].map((line) => line.textContent)).toEqual(lines);
    expect(hint()!.querySelectorAll("button")).toHaveLength(0);
  });

  it.each(["pointerdown", "keydown"])("goes with the first %s, whoever handles it", async (type) => {
    await render(<EditHint />);
    const busy = document.createElement("button");
    busy.addEventListener(type, (event) => event.stopPropagation());
    document.body.append(busy);
    await act(async () => { busy.dispatchEvent(new Event(type, { bubbles: true })); });
    expect(hint()!.hasAttribute("data-going")).toBe(true);
    await wait(250);
    expect(hint()).toBeNull();
    busy.remove();
  });

  it("goes by itself after the time to read it, not before", async () => {
    await render(<EditHint />);
    await wait(HINT_MS - 100);
    expect(hint()!.hasAttribute("data-going")).toBe(false);
    await wait(100);
    expect(hint()!.hasAttribute("data-going")).toBe(true);
    await wait(250);
    expect(hint()).toBeNull();
  });
});
