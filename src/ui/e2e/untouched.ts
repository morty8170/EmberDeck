import type { Page } from "@playwright/test";

// What a tap may leave behind, measured in the page: the outline, shadow, border, fill, brightness, size and opacity of every
// element inside a part of the page, its ::before and ::after too. `keepLooks` remembers them, `changedLooks` names what
// looks different now (elements that came or went since do not count).

type Kept = Window & { __looks?: Record<string, Map<Element, string[]>> };

/** Remembers how everything inside `within` looks now, under a name. */
export const keepLooks = (page: Page, within: string, name: string) => page.evaluate(([within, name]) => {
  const w = window as Kept;
  (w.__looks ??= {})[name] = new Map([...document.querySelectorAll(`${within}, ${within} *`)].map((element) => [element, [null, "::before", "::after"].map((pseudo) => {
    const s = getComputedStyle(element, pseudo);
    const outline = s.outlineStyle === "none" ? "none" : `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`;
    const border = parseFloat(s.borderTopWidth) ? `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}` : "none";
    return JSON.stringify({ outline, shadow: s.boxShadow, border, fill: s.backgroundColor, light: s.filter, scale: s.scale, opacity: s.opacity });
  })]));
}, [within, name]);

/** What looks different between two remembered moments: "button.deck-tile: shadow none -> …". */
export const changedLooks = (page: Page, before: string, after: string) => page.evaluate(([before, after]) => {
  const looks = (window as Kept).__looks!, was = looks[before], found: string[] = [];
  for (const [element, now] of looks[after]) {
    const old = was.get(element);
    if (!old || !element.isConnected) continue;
    now.forEach((look, i) => {
      if (look === old[i]) return;
      const from = JSON.parse(old[i]) as Record<string, string>, to = JSON.parse(look) as Record<string, string>;
      const what = Object.keys(to).filter((key) => from[key] !== to[key]).map((key) => `${key} ${from[key]} -> ${to[key]}`).join(", ");
      found.push(`${element.tagName.toLowerCase()}.${(element.getAttribute("class") ?? "").trim().replace(/\s+/g, ".")}${["", "::before", "::after"][i]}: ${what}`);
    });
  }
  return found;
}, [before, after]);

/** The outline of the focused element, or of what draws its ring for it; "" while nothing shows one. */
export const shownRing = (page: Page) => page.evaluate(() => {
  const focused = document.activeElement;
  if (!focused || focused === document.body) return "";
  const parts = [focused, ...focused.querySelectorAll("*")].flatMap((element) => [null, "::before", "::after"].map((pseudo) => getComputedStyle(element, pseudo)));
  const drawn = parts.find((s) => s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2);
  return drawn ? `${drawn.outlineStyle} ${drawn.outlineWidth}` : "";
});
