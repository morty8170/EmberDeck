// A small CSS reader for rule tests: style rules with their at-rule context (@media, @container …) and declarations.
// Nested rules (design/*.css) are written out with their parent, as the browser resolves them. Keyframes, font faces and
// @property blocks are skipped. Enough for the app's own stylesheets, not a full parser.

export interface CssDeclaration { prop: string; value: string; important: boolean }
export interface CssRule { file: string; context: string[]; selector: string; declarations: CssDeclaration[] }

const squash = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").replace(/\s*,\s*/g, ",").replace(/\s*([>+~])\s*/g, " $1 ").trim();

/** The parts of a selector list (commas inside :is(), :not() and attribute values do not count). */
export function selectorList(selector: string): string[] {
  const parts: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === "," && depth === 0) { parts.push(selector.slice(start, i)); start = i + 1; }
  }
  return [...parts, selector.slice(start)].map((s) => s.trim());
}
/** A nested selector written out: "&" is the parent, without "&" the parent comes first. */
function nested(parent: string, selector: string): string {
  const own = selectorList(parent).length > 1 ? `:is(${parent})` : parent;
  return selectorList(selector).map((s) => (s.includes("&") ? s.replaceAll("&", own) : `${own} ${s}`)).join(",");
}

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
  /** One block: the file itself, an at-rule or a style rule (`parent`, whose own declarations stand between nested rules). */
  const block = (context: string[], parent = "") => {
    let declarations: CssDeclaration[] = [];
    const flush = () => { if (parent && declarations.length) rules.push({ file, context, selector: parent, declarations }); declarations = []; };
    while (i < n) {
      const raw = readUntil("{;}");
      if (i >= n) break;
      if (text[i] !== "{") {
        const m = /^\s*([\w-]+)\s*:([\s\S]*)$/.exec(raw.replace(/\/\*[\s\S]*?\*\//g, ""));
        if (m && parent) {
          const important = /!\s*important\s*$/i.test(m[2]);
          declarations.push({ prop: m[1].toLowerCase(), value: m[2].replace(/!\s*important\s*$/i, "").trim(), important });
        }
        if (text[i++] === "}") break;
        continue;
      }
      i++;
      flush();
      const prelude = squash(raw);
      if (/^@(-webkit-)?keyframes|^@font-face|^@property/.test(prelude)) skipBlock();
      else if (prelude.startsWith("@")) block([...context, prelude], parent);
      else {
        const before = rules.length, selector = parent ? nested(parent, prelude) : prelude;
        block(context, selector);
        // A rule without a declaration of its own or nested ones still counts as read.
        if (rules.length === before) rules.push({ file, context, selector, declarations: [] });
      }
    }
    flush();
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
