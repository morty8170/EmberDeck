// The phone page's stylesheets, changed so that they count for a copy of its cards in the PC window (stillCopy.ts). The copy
// stands in a shadow root, so the styles of the two pages never meet. In there is no <html>, no <body> and no viewport of
// its own: what the stylesheets ask of them is answered here, for the screen the picture was taken on.

/** The elements that stand for <html> and <body> in a copy: names of their own, so a rule for `html` weighs what it weighed. */
export const stillRoot = "still-html", stillBody = "still-body";
/** Marks the copy of <html> (`:root`, which weighs as much as an attribute). */
export const stillRootMark = "data-still-root";

export interface Viewport { width: number; height: number }

const units = /(?<![\w.#-])(-?\d*\.?\d+)(dvw|svw|lvw|dvh|svh|lvh|vmin|vmax|vw|vh)\b/g;
/** `html` and `body` where a selector stands: after a combinator or at its start, with the block's brace before the next `;`. */
const pageElements = /(^|[\s,{};>+~(])(html|body)(?=[^{};\w-][^{};]*\{|\{)/g;

/** `matches`: whether a media query is true on that screen (the page's own matchMedia). */
export function stillCss(css: string, { width, height }: Viewport, matches: (query: string) => boolean): string {
  const length = (unit: string) => unit === "vmin" ? Math.min(width, height) : unit === "vmax" ? Math.max(width, height) : unit.endsWith("w") ? width : height;
  return css
    .replace(/@media\s*([^{]+)\{/g, (_, query: string) => `@media ${matches(query.trim()) ? "all" : "not all"}{`)
    .replace(units, (_, count: string, unit: string) => `${+(Number(count) * length(unit) / 100).toFixed(3)}px`)
    .replace(/:root(?![\w-])/g, `[${stillRootMark}]`)
    .replace(pageElements, (_, before: string, name: string) => `${before}${name === "html" ? stillRoot : stillBody}`);
}

/** A picture stands still, whatever the page would let move. What shines through glass is not in it: the surface it lies on
 * is behind it, and a blur of that would be reckoned anew with every movement.
 * Switches and shortcuts are cards of their own in Classic, on the device in front of its background. In a light theme they
 * have nearly the tone of the surface a picture lies on: a fine line keeps their shape. */
export const stillRules = "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;backdrop-filter:none!important}"
  + "[data-ultra=classic] .app[data-scheme=light] :is([data-widget-kind=controls],[data-widget-kind=shortcuts]) .even-tiles>*{outline:1.5px solid color-mix(in srgb,var(--u-ink) 14%,transparent);outline-offset:-1.5px}";
