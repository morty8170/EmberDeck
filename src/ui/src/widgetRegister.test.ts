// Structure of the widget code: widgets.tsx is only the register (which component draws each widget kind, and its
// symbol); the widgets themselves live by topic in widgets/ or in the older files beside the register.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (...parts: string[]) => readFileSync(join(__dirname, ...parts), "utf8");

describe("widget register", () => {
  it("declares no widget of its own, only the symbols and the kind-to-component switch", () => {
    const declared = [...read("widgets.tsx").matchAll(/^(?:export )?(?:async )?(?:function|const|let|var|class) (\w+)/gm)].map((m) => m[1]);
    expect(declared).toEqual(["icons", "WidgetIcon", "WidgetContent"]);
  });

  it("is not imported by the widgets in widgets/, so no import cycle runs through it", () => {
    // A test may draw its card through the register, as the pages do; the product's own files may not.
    const files = readdirSync(join(__dirname, "widgets")).filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name));
    expect(files.length).toBeGreaterThan(0);
    const viaRegister = files.filter((name) => /from ["']\.\.\/widgets["']/.test(read("widgets", name)));
    expect(viaRegister).toEqual([]);
  });
});
