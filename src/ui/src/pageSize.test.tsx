// The size that decides whether a page stands upright: some browsers shorten the page for the on-screen keyboard, and an
// upright phone would look turned while somebody types.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pageSize } from "./pageSize";
import { asRole } from "./test/roles";

const size = (width: number, height: number) => { Object.defineProperty(window, "innerWidth", { configurable: true, value: width }); Object.defineProperty(window, "innerHeight", { configurable: true, value: height }); };
const field = () => { const input = document.createElement("input"); document.body.append(input); input.focus(); return input; };

describe("the page's size while somebody types", () => {
  const before = [window.innerWidth, window.innerHeight];
  beforeEach(() => { asRole("remote"); size(360, 640); pageSize(); });
  afterEach(() => { document.body.replaceChildren(); size(before[0], before[1]); asRole("panel"); });

  it("stays the size without the keyboard on a phone or tablet", () => {
    const input = field();
    size(360, 330);
    expect(pageSize()).toEqual({ width: 360, height: 640 });
    // The keyboard closes, or the field is left: the window's own size counts again.
    size(360, 640);
    expect(pageSize()).toEqual({ width: 360, height: 640 });
    size(360, 330);
    input.blur();
    expect(pageSize()).toEqual({ width: 360, height: 330 });
  });

  it("follows a phone that is turned while somebody types, and a window that gets smaller otherwise", () => {
    field();
    size(640, 200);
    expect(pageSize()).toEqual({ width: 640, height: 200 });
    document.body.replaceChildren();
    size(640, 150);
    expect(pageSize()).toEqual({ width: 640, height: 150 });
  });

  it("follows the PC's window always", () => {
    asRole("panel");
    size(1280, 720);
    pageSize();
    field();
    size(1280, 500);
    expect(pageSize()).toEqual({ width: 1280, height: 500 });
  });
});
