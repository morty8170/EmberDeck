// The stylesheets that belong to a piece copied from a phone page (stillCopy.ts): those its page has at the moment of the
// copy. A widget brings its own along when it is first shown, so a list from a moment before may lack them; that is why the
// copy itself asks here. Each one is read once for every screen (stillStyles.ts) and fills as soon as its text is there.
import { stillCss, stillRules } from "./stillStyles";

/** By screen and address. */
const known = new Map<string, CSSStyleSheet>();
const reading = new WeakMap<CSSStyleSheet, Promise<boolean>>();
let rules: CSSStyleSheet | null = null;

export function sheetsOf(page: Document): CSSStyleSheet[] {
  const view = page.defaultView;
  // The page is gone.
  if (!view) return [];
  const width = view.innerWidth, height = view.innerHeight;
  const found = [...page.querySelectorAll<HTMLLinkElement | HTMLStyleElement>('link[rel~="stylesheet"],style')].map((node) => {
    const address = "href" in node ? node.href : "", own = node.textContent ?? "", key = `${width}x${height} ${address || own}`, before = known.get(key);
    if (before) return before;
    const sheet = new CSSStyleSheet(), fill = (css: string) => { sheet.replaceSync(stillCss(css, { width, height }, (query) => view.matchMedia(query).matches)); };
    known.set(key, sheet);
    if (!address) { fill(own); return sheet; }
    reading.set(sheet, fetch(address).then(async (answer) => {
      const css = await answer.text();
      // Turned or closed meanwhile, the page would answer the media queries for another screen.
      const same = answer.ok && view.innerWidth === width && view.innerHeight === height;
      if (same) fill(css);
      return same;
    }).catch(() => false).then((read) => { if (!read) known.delete(key); return read; }));
    return sheet;
  });
  if (!rules) { rules = new CSSStyleSheet(); rules.replaceSync(stillRules); }
  return [...found, rules];
}
/** Once all of these are read; false: one could not be, and the next copy asks for it again. */
export const sheetsRead = async (sheets: readonly CSSStyleSheet[]): Promise<boolean> =>
  (await Promise.all(sheets.map((sheet) => reading.get(sheet)))).every((read) => read !== false);
export const forgetSheets = () => known.clear();
