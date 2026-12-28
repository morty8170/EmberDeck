// The build ties every :hover and :focus-visible of the own stylesheets to the last input (inputStates.ts, vite.config.ts), so
// one place decides for all of them and a new rule cannot forget it.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { inputStates } from "./inputStates";

describe("hover and focus rules", () => {
  it("apply only while a mouse is over the page or the keyboard's frame may show", () => {
    expect(inputStates(".a:hover>b{}")).toBe(".a:hover:where([data-hover] *)>b{}");
    expect(inputStates("& .a:focus-visible::after{}")).toBe("& .a:focus-visible:where([data-ring] *)::after{}");
    expect(inputStates(".a:not(:hover, :has(:focus-visible)){}")).toBe(".a:not(:hover:where([data-hover] *), :has(:focus-visible:where([data-ring] *))){}");
  });

  it("leaves media queries, scroll bars and other states as they are", () => {
    for (const css of ["@media (hover:hover) and (pointer:fine){}", "@media (hover: hover){}", "@media (any-hover:hover){}", ".app ::-webkit-scrollbar-thumb:hover{}", ".a:focus,.a:active,.a:focus-within{}"])
      expect(inputStates(css)).toBe(css);
  });

  it("no stylesheet draws a frame around a part because a tapped button in it has the focus", () => {
    const files = readdirSync(__dirname, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".css"));
    expect(files.length).toBeGreaterThan(80);
    const drawn = files.flatMap((file) => [...readFileSync(join(__dirname, file), "utf8").matchAll(/[^{};]*:focus-within[^{]*\{[^}]*\}/g)].map(([rule]) => rule.trim())).filter((rule) => /outline|box-shadow|border(-color)?:/.test(rule));
    expect(drawn).toEqual([]);
  });
});
