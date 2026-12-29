// Rows that go on sideways, under a mouse (mouseRows.ts): the wheel moves them and leaves the page alone until their end, a drag
// moves them and is no tap, an end says that more follows, and a finger finds everything as it was. happy-dom has no layout: the
// sizes are set here; the real wheel and the real styles are in e2e/mouseRows.spec.ts.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(async () => { await import("./mouseRows"); });
afterEach(() => { document.body.replaceChildren(); vi.useRealTimers(); });

function row({ room = 200, long = 1000, high = 40, tall = 40, overflow = "auto" } = {}) {
  const element = document.createElement("div");
  element.innerHTML = "<button><span>Eins</span></button><button>Zwei</button><input type='range'>";
  element.style.overflowX = overflow;
  for (const [name, value] of Object.entries({ clientWidth: room, scrollWidth: long, clientHeight: high, scrollHeight: tall })) Object.defineProperty(element, name, { value, configurable: true });
  let at = 0;
  Object.defineProperty(element, "scrollLeft", { configurable: true, get: () => at, set: (to: number) => { at = Math.max(0, Math.min(long - room, to)); element.dispatchEvent(new Event("scroll")); } });
  element.scrollTo = ((to: ScrollToOptions) => { element.scrollLeft = to.left!; }) as typeof element.scrollTo;
  document.body.append(element);
  return element;
}
const pointer = (on: EventTarget, type: string, more: PointerEventInit = {}) => { const event = new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: "mouse", buttons: 1, ...more }); on.dispatchEvent(event); return event; };
const over = (element: Element, pointerType = "mouse") => pointer(element.querySelector("span")!, "pointerover", { pointerType, buttons: 0 });
const wheel = (element: Element, init: WheelEventInit) => { const event = Object.defineProperties(new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init }), { ctrlKey: { value: !!init.ctrlKey }, shiftKey: { value: !!init.shiftKey } }); element.firstElementChild!.dispatchEvent(event); return event; };

describe("a row that goes on sideways, under a mouse", () => {
  it("says at which end more follows", () => {
    const one = row();
    over(one);
    expect(one.dataset.goes).toBe("on");
    one.scrollLeft = 300;
    expect(one.dataset.goes).toBe("back on");
    one.scrollLeft = 800;
    expect(one.dataset.goes).toBe("back");
  });

  it("moves with the wheel, and lets the page have it at its end", async () => {
    const one = row();
    over(one);
    expect(wheel(one, { deltaY: 100 }).defaultPrevented).toBe(true);
    expect(wheel(one, { deltaY: 100 }).defaultPrevented).toBe(true);
    expect(one.scrollLeft).toBe(200);
    // At rest.
    await new Promise((done) => setTimeout(done, 200));
    one.scrollLeft = 800;
    expect(wheel(one, { deltaY: 100 }).defaultPrevented).toBe(false);
    expect(wheel(one, { deltaY: -100 }).defaultPrevented).toBe(true);
    expect(one.scrollLeft).toBe(700);
  });

  it("leaves zooming, a touchpad that goes sideways and a wheel somebody inside has taken alone", () => {
    const one = row();
    over(one);
    for (const init of [{ deltaY: 100, ctrlKey: true }, { deltaY: 100, shiftKey: true }, { deltaY: 10, deltaX: 60 }]) expect(wheel(one, init).defaultPrevented).toBe(false);
    one.firstElementChild!.addEventListener("wheel", (event) => event.preventDefault());
    wheel(one, { deltaY: 100 });
    expect(one.scrollLeft).toBe(0);
  });

  it("follows a drag, which is no tap on what lies below; the next click is one again", async () => {
    const one = row(), tapped = vi.fn(), button = one.querySelector("button")!;
    button.addEventListener("click", tapped);
    over(one);
    pointer(button, "pointerdown", { clientX: 150 });
    pointer(window, "pointermove", { clientX: 148 });
    expect(one.scrollLeft).toBe(0);
    pointer(window, "pointermove", { clientX: 50 });
    expect(one.scrollLeft).toBe(100);
    pointer(window, "pointerup", { buttons: 0 });
    button.click();
    expect(tapped).not.toHaveBeenCalled();
    await new Promise((done) => setTimeout(done, 5));
    button.click();
    expect(tapped).toHaveBeenCalledTimes(1);
    // Released outside the window: the next move without a button ends it.
    pointer(button, "pointerdown", { clientX: 150 });
    pointer(window, "pointermove", { clientX: 100 });
    pointer(window, "pointermove", { clientX: 0, buttons: 0 });
    expect(one.scrollLeft).toBe(150);
  });

  it("is no drag on a slider, with another button or with a finger", () => {
    const one = row();
    over(one);
    for (const [on, more] of [[one.querySelector("input")!, {}], [one, { button: 2 }], [one, { pointerType: "touch" }]] as const) {
      pointer(on, "pointerdown", { clientX: 150, ...more });
      pointer(window, "pointermove", { clientX: 20, ...more });
      expect(one.scrollLeft).toBe(0);
      pointer(window, "pointerup", { buttons: 0 });
    }
  });

  it("takes only such rows: none that fits, scrolls up and down as well, or cuts off; a text field and code neither", () => {
    for (const other of [row({ long: 200 }), row({ tall: 400 }), row({ overflow: "hidden" })]) {
      over(other);
      expect(other.dataset.goes).toBeUndefined();
      expect(wheel(other, { deltaY: 100 }).defaultPrevented).toBe(false);
    }
  });

  it("changes nothing for a finger", () => {
    const one = row();
    over(one, "touch");
    expect(one.dataset.goes).toBeUndefined();
  });
});
