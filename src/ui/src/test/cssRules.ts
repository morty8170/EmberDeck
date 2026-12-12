// A small CSS reader for rule tests: style rules with their at-rule context (@media, @container …) and declarations.
// Keyframes, font faces and @property blocks are skipped. Enough for the app's own stylesheets, not a full parser.

export interface CssDeclaration { prop: string; value: string; important: boolean }
export interface CssRule { file: string; context: string[]; selector: string; declarations: CssDeclaration[] }

const squash = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").replace(/\s*,\s*/g, ",").replace(/\s*([>+~])\s*/g, " $1 ").trim();

export function cssRules(text: string, file = ""): CssRule[] {
  const rules: CssRule[] = [];
  let i = 0;
  const n = text.length;
  const skipComment = () => { const end = text.indexOf("*/", i + 2); i = end < 0 ? n : end + 2; };
  const skipString = (quote: string) => { i++; while (i < n && text[i] !== quote) { if (text[i] === "\\") i++; i++; } i++; };
  /** Text up to the next unnested character of `stops` (outside comments, strings and brackets). */
  const readUntil = (stops: string) => {
    const start = i;
    let depth = 0;
    while (i < n) {
      const c = text[i];
      if (c === "/" && text[i + 1] === "*") { skipComment(); continue; }
      if (c === '"' || c === "'") { skipString(c); continue; }
      if (c === "(" || c === "[") depth++;
      else if (c === ")" || c === "]") depth--;
      else if (depth === 0 && stops.includes(c)) break;
      i++;
    }
    return text.slice(start, i);
  };
  const skipBlock = () => {
    for (let depth = 1; i < n && depth;) {
      const c = text[i];
      if (c === "/" && text[i + 1] === "*") { skipComment(); continue; }
      if (c === '"' || c === "'") { skipString(c); continue; }
      if (c === "{") depth++; else if (c === "}") depth--;
      i++;
    }
  };
  const block = (context: string[]) => {
    while (i < n) {
      const prelude = squash(readUntil("{;}"));
      if (i >= n) return;
      if (text[i] === ";") { i++; continue; }
      if (text[i] === "}") { i++; return; }
      i++;
      if (prelude.startsWith("@")) {
        if (/^@(-webkit-)?keyframes|^@font-face|^@property/.test(prelude)) skipBlock();
        else block([...context, prelude]);
        continue;
      }
      const declarations: CssDeclaration[] = [];
      while (i < n) {
        const raw = readUntil(";}");
        const m = /^\s*([\w-]+)\s*:([\s\S]*)$/.exec(raw.replace(/\/\*[\s\S]*?\*\//g, ""));
        if (m) {
          const important = /!\s*important\s*$/i.test(m[2]);
          declarations.push({ prop: m[1].toLowerCase(), value: m[2].replace(/!\s*important\s*$/i, "").trim(), important });
        }
        if (text[i] === "}") { i++; break; }
        i++;
      }
      rules.push({ file, context, selector: prelude, declarations });
    }
  };
  block([]);
  return rules;
}

/** Longhands a shorthand resets (the ones used in the app's stylesheets). */
const longhands: Record<string, string[]> = {
  padding: ["padding-top", "padding-right", "padding-bottom", "padding-left", "padding-inline", "padding-block"],
  margin: ["margin-top", "margin-right", "margin-bottom", "margin-left", "margin-inline", "margin-block"],
  inset: ["top", "right", "bottom", "left"],
  border: ["border-width", "border-style", "border-color", "border-top", "border-right", "border-bottom", "border-left", "border-top-color", "border-bottom-color"],
  background: ["background-color", "background-image", "background-size", "background-position", "background-repeat"],
  font: ["font-size", "font-weight", "font-family", "font-style", "line-height"],
  gap: ["row-gap", "column-gap"],
  overflow: ["overflow-x", "overflow-y"],
  flex: ["flex-grow", "flex-shrink", "flex-basis"],
  "grid-template": ["grid-template-columns", "grid-template-rows", "grid-template-areas"],
  transition: ["transition-property", "transition-duration", "transition-timing-function", "transition-delay"],
  animation: ["animation-name", "animation-duration", "animation-delay", "animation-play-state"],
  "place-items": ["align-items", "justify-items"],
};
/** True when `later` replaces all of `earlier` (the same property or a shorthand covering it). */
export const replaces = (later: string, earlier: string) => later === earlier || (longhands[later]?.includes(earlier) ?? false);

/** Declarations that can never take effect: another rule with exactly the same selector, whose context is the same or
 *  a prefix of this rule's (so it applies whenever this one does), always wins for that property. */
export function deadDeclarations(rules: CssRule[]): string[] {
  const bySelector = new Map<string, { rule: CssRule; order: number }[]>();
  rules.forEach((rule, order) => { const list = bySelector.get(rule.selector) ?? []; list.push({ rule, order }); bySelector.set(rule.selector, list); });
  const found: string[] = [];
  for (const list of bySelector.values()) {
    if (list.length < 2) continue;
    for (const a of list) for (const d of a.rule.declarations) {
      const winner = list.find((b) => b !== a && b.rule.context.length <= a.rule.context.length && b.rule.context.every((c, k) => a.rule.context[k] === c)
        && b.rule.declarations.some((e) => replaces(e.prop, d.prop) && (b.order > a.order ? e.important || !d.important : e.important && !d.important)));
      if (winner) found.push(`${a.rule.file}: ${[...a.rule.context, a.rule.selector].join(" ")} { ${d.prop} } <- ${winner.rule.file}`);
    }
  }
  return found;
}
