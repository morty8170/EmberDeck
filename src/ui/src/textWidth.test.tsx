// Text widths in the font a device really uses (textWidth.ts).
import { afterEach, describe, expect, it, vi } from "vitest";
import { nameWidth } from "./evenRow";
import { emWidth, textWidth } from "./textWidth";

afterEach(() => { document.body.innerHTML = ""; vi.restoreAllMocks(); });

describe("the width of a text", () => {
  it("is measured once in the interface's own letters, whatever font the person chose", () => {
    document.body.innerHTML = `<div class="app" style="font-family: Demoschrift"></div>`;
    const fonts: string[] = [], context = { font: "", measureText(text: string) { fonts.push(this.font); return { width: text.length * 9 }; } };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const em = emWidth(650, 18);
    expect([em("98.765 €"), em("98.765 €")]).toEqual([4, 4]);
    expect(fonts).toEqual(["650 18px Demoschrift"]);
    expect(textWidth("abc", "400 14px Demoschrift")).toBe(27);
  });
  it("is estimated for one line where nothing can be drawn", () => {
    expect(textWidth("abc", "400 14px Demoschrift")).toBe(0);
    expect(emWidth(620, 14)("vor 5 Min.")).toBe(nameWidth("vor\u00a05\u00a0Min."));
  });
});
