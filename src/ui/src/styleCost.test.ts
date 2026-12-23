// What the browser has to style anew when something is written many times a second: the place of the light under the pointer,
// the levels and styles a card's texts are measured with. A value handed down to everything inside a surface, or a rule that
// looks inside other elements (:has) for exactly that, costs far more than the element it is written on.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cssRules } from "./test/cssRules";

const read = (file: string) => readFileSync(join(__dirname, file), "utf8");
const files = readdirSync(__dirname, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".css")).map((file) => file.replaceAll("\\", "/"));
/** What stands in the brackets of every `:has(…)` of a selector. */
function asked(selector: string): string[] {
  return [...selector.matchAll(/:has\(/g)].map(({ index }) => {
    let end = index + 5;
    for (let depth = 1; end < selector.length && depth; end++) depth += selector[end] === "(" ? 1 : selector[end] === ")" ? -1 : 0;
    return selector.slice(index + 5, end - 1);
  });
}

describe("written many times a second", () => {
  it("the light under the pointer reaches the two layers that draw it and nothing inside the surface", () => {
    const written = [...new Set([...read("GlassSurface.tsx").matchAll(/setProperty\("(--light-[\w-]+)"/g)].map((m) => m[1]))].sort(), css = read("styles/glass.css");
    expect(written.length).toBeGreaterThan(1);
    expect([...css.matchAll(/@property (--[\w-]+) \{ syntax: "\*"; inherits: false; \}/g)].map((m) => m[1]).sort()).toEqual(written);
    const layers = cssRules(css).filter((rule) => rule.selector === ".glass-surface::before,.glass-surface::after");
    expect(layers.flatMap((rule) => rule.declarations).filter((d) => d.prop.startsWith("--light")).map((d) => `${d.prop}: ${d.value}`).sort()).toEqual(written.map((name) => `${name}: inherit`));
  });

  it("no rule looks inside other elements for it", () => {
    const often = /\[(style|data-fit)\b/;
    const found = files.flatMap((file) => cssRules(read(file), file)).filter((rule) => asked(rule.selector).some((inside) => often.test(inside)));
    expect(files.length).toBeGreaterThan(80);
    expect(found.map((rule) => `${rule.file}: ${rule.selector}`)).toEqual([]);
  });
});
