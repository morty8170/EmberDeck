// The phone page's stylesheets inside a still picture: what asks the page or the screen gets the answer of the screen the
// picture was taken on, and nothing else changes.
import { describe, expect, it } from "vitest";
import { stillCss } from "./stillStyles";

const phone = { width: 390, height: 844 };
const change = (css: string, matches: (query: string) => boolean = () => false) => stillCss(css, phone, matches);

describe("the styles of a still picture", () => {
  it("answers media queries for the screen, once and for all", () => {
    const css = change("@media (max-width:600px){.a{color:red}}@media (min-width:900px) and (hover:hover){.b{color:red}}", (query) => query === "(max-width:600px)");
    expect(css).toBe("@media all{.a{color:red}}@media not all{.b{color:red}}");
  });
  it("turns lengths of the screen into px, in calculations too, and leaves everything else", () => {
    expect(change(".a{width:50vw;height:calc(100dvh - 12px);inset:-10vh 5svw;font-size:clamp(12px,2.5vmin,3vmax)}"))
      .toBe(".a{width:195px;height:calc(844px - 12px);inset:-84.4px 19.5px;font-size:clamp(12px,9.75px,25.32px)}");
    expect(change(".vw,.x10vw{margin:4px;--a:#10vh;width:50%}")).toBe(".vw,.x10vw{margin:4px;--a:#10vh;width:50%}");
  });
  it("finds <html>, <body> and :root in the picture's own elements, only where a selector stands", () => {
    expect(change(":root[data-ultra] .app{--a:1}:root{--b:2}")).toBe("[data-still-root][data-ultra] .app{--a:1}[data-still-root]{--b:2}");
    expect(change("html,body{margin:0}html[data-scheme=light] body>.app{color:red}:is(html, body) .x{top:0}"))
      .toBe("still-html,still-body{margin:0}still-html[data-scheme=light] still-body>.app{color:red}:is(still-html, still-body) .x{top:0}");
    // A grid area, a class and a value keep the word.
    const area = ".a{grid-area: body ;grid-template-areas:\"head\" \"body\"}.body .html{top:0}";
    expect(change(area)).toBe(area);
  });
});
