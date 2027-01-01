// Selectors the browser throws away without a word: `:is()`, `:where()`, `:not()`, `:has()` and the `&` of a nested rule stand for
// elements only. A pseudo-element in them (`:is(.a, .b::after)`) is dropped and the rest goes on working, so the rule looks right,
// reads right in a test that compares its text, and does half of its work: the line of every volume fader slid after its area.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cssRules } from "./test/cssRules";

/** What stands in the brackets of every `:is(…)`, `:where(…)`, `:not(…)` and `:has(…)` of a selector, also inside each other. */
function bracketed(selector: string): string[] {
  return [...selector.matchAll(/:(?:is|where|not|has)\(/g)].map(({ 0: head, index }) => {
    const start = index + head.length;
    let end = start;
    for (let depth = 1; end < selector.length && depth; end++) depth += selector[end] === "(" ? 1 : selector[end] === ")" ? -1 : 0;
    return selector.slice(start, end - 1);
  });
}
const element = /::[a-z-]|:(?:before|after|first-line|first-letter)\b/;
/** The rules of a stylesheet with a pseudo-element where none can be, or with a rule nested in one's own. */
const dropped = (css: string, file = "") => cssRules(css, file)
  .filter(({ selector }) => bracketed(selector).some((inside) => element.test(inside)) || /::(?:before|after)(?![\s]*(?:,|\)|$))/.test(selector))
  .map((rule) => `${rule.file}: ${rule.selector}`);

describe("selectors", () => {
  it("are found when a part of them is dropped", () => {
    for (const css of [".a :is(.b,.c::after){gap:0}", ".a:not(.b::before){gap:0}", ":where(*,*::before){gap:0}", ".a,.a::after{&:hover{gap:0}}", ".a::after{&.b{gap:0}}", ".a :is(.b,:is(.c:after)){gap:0}"])
      expect(dropped(css), css).toHaveLength(1);
    for (const css of [".a :is(.b,.c)::after{gap:0}", ".a{&::after{gap:0}}", ".a::before,.a::after{gap:0}", ".a::after{@media (x){gap:0}}"]) expect(dropped(css), css).toEqual([]);
  });

  it("of the own stylesheets have no pseudo-element inside :is(), :where(), :not(), :has() or a nested rule", () => {
    const files = readdirSync(__dirname, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".css"));
    expect(files.length).toBeGreaterThan(80);
    expect(files.flatMap((file) => dropped(readFileSync(join(__dirname, file), "utf8"), file.replaceAll("\\", "/")))).toEqual([]);
  });
});
