// The safe area of the device center's preview: the panel draws a phone or tablet around the page and tells it the
// insets of the drawn cut-out and bars; the page takes them for its safe area only in the preview. A phone or tablet
// keeps env(safe-area-inset-*) unchanged.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { applyPreviewInsets, parseInsets } from "./previewInsets";

function fakeRoot() {
  const props: Record<string, string> = {}, attrs: Record<string, string> = {};
  return { props, attrs, style: { setProperty: (name: string, value: string) => { props[name] = value; } }, setAttribute: (name: string, value: string) => { attrs[name] = value; }, removeAttribute: (name: string) => { delete attrs[name]; } };
}

describe("preview safe area on the phone page", () => {
  it("reads four sides of 0 to 200 CSS pixels and nothing else", () => {
    expect(parseInsets({ top: 59, right: 0, bottom: 34, left: 0 })).toEqual({ top: 59, right: 0, bottom: 34, left: 0 });
    expect(parseInsets({ top: 24.5, right: 0, bottom: 20, left: 0, extra: "x" })).toEqual({ top: 24.5, right: 0, bottom: 20, left: 0 });
    for (const bad of [null, undefined, 59, "59px", [], {}, { top: 59 }, { top: -1, right: 0, bottom: 0, left: 0 }, { top: 201, right: 0, bottom: 0, left: 0 },
      { top: Number.NaN, right: 0, bottom: 0, left: 0 }, { top: "59", right: 0, bottom: 0, left: 0 }, { top: Infinity, right: 0, bottom: 0, left: 0 }])
      expect(parseInsets(bad)).toBeNull();
  });

  it("sets them as --preview-safe-* on the root and marks it, and leaves the root alone for anything else", () => {
    const root = fakeRoot();
    expect(applyPreviewInsets(root, { top: 0, right: 59, bottom: 21, left: 59 })).toBe(true);
    expect(root.props).toEqual({ "--preview-safe-top": "0px", "--preview-safe-right": "59px", "--preview-safe-bottom": "21px", "--preview-safe-left": "59px" });
    expect(root.attrs).toEqual({ "data-preview-safe": "" });
    const untouched = fakeRoot();
    expect(applyPreviewInsets(untouched, { top: "calc(100vh)", right: 0, bottom: 0, left: 0 })).toBe(false);
    expect(applyPreviewInsets(null, { top: 0, right: 0, bottom: 0, left: 0 })).toBe(false);
    expect([untouched.props, untouched.attrs]).toEqual([{}, {}]);
  });

  it("draws an iPhone's Home Screen app by that app's own rules, and nothing else: its edges tell it", () => {
    const root = fakeRoot(), marked = (top: number, right: number, bottom: number, left: number) => { applyPreviewInsets(root, { top, right, bottom, left }); return root.attrs["data-home-app"]; };
    // With the island (59, 62) or the notch (47), upright; then turned, in a browser, Android phone and tablets.
    expect([marked(59, 0, 34, 0), marked(62, 0, 34, 0), marked(47, 0, 34, 0)]).toEqual(["iphone", "iphone", "iphone"]);
    expect([marked(0, 59, 21, 59), marked(59, 0, 34, 0), marked(0, 0, 0, 0), marked(32, 0, 24, 0), marked(24, 0, 20, 0)]).toEqual([undefined, "iphone", undefined, undefined, undefined]);
  });

  it("uses them for the safe area only in the preview; a device keeps env()", () => {
    const css = readFileSync(join(__dirname, "remote.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = (selector: string) => new RegExp(`(?:^|})\\s*${selector.replace(/[[\]]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
    const plain = rule(":root");
    for (const side of ["top", "right", "bottom", "left"]) {
      expect(plain).toContain(`--safe-${side}: env(safe-area-inset-${side}, 0px);`);
      expect(rule(":root[data-preview-safe]")).toContain(`--safe-${side}: var(--preview-safe-${side}, env(safe-area-inset-${side}, 0px));`);
    }
    // The preview's variables appear nowhere else.
    expect(css.match(/--preview-safe-/g)).toHaveLength(4);
  });
});
