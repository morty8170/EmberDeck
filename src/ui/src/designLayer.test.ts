// Rules of the Classic and Glass layer (src/design) that keep one place in charge: the keyboard focus, the fields of the
// dialogs, what a Windows contrast theme needs, scroll bars, text floors and size thresholds. Rendered results are
// measured in e2e/focus.spec.ts; these checks keep the rules from drifting apart again.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cssRules, selectorList, type CssRule } from "./test/cssRules";
import { lazyStyleFiles, readStyle, styleFiles } from "./test/styles";

const design = readdirSync(join(__dirname, "design")).filter((file) => file.endsWith(".css")).map((file) => `../design/${file}`);
/** Everything the app can load: start stylesheets, the ones that load with their part and the design layer's own. */
const files = [...new Set([...styleFiles(), ...lazyStyleFiles, ...design])];
const rules = files.flatMap((file) => cssRules(readStyle(file), file));
const value = (rule: CssRule, prop: string) => rule.declarations.find((d) => d.prop === prop)?.value;
const forced = (rule: CssRule) => rule.context.some((c) => /@media \(forced-colors:\s*active\)/.test(c));
const name = (rule: CssRule) => `${rule.file}: ${[...rule.context, rule.selector].join(" ")}`;

describe("keyboard focus", () => {
  const ring = rules.filter((r) => value(r, "outline") === "2px solid var(--focus-ring)");
  const labelled = rules.filter((r) => value(r, "--focus-ring") === "currentColor");

  it("has one ring for the whole interface, whose colour is a token", () => {
    expect(ring.map(name)).toContain('../design/controls.css: :root[data-ultra] .app :is(a,button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"])):focus-visible');
    // A control with a ring of its own only puts it elsewhere: same line, same token, so a chosen one gets its label's colour too.
    const own = rules.filter((r) => /:focus-visible/.test(r.selector) && !forced(r) && /accent/.test(value(r, "outline") ?? "") && !/fader\.css$/.test(r.file));
    expect(own.map(name)).toEqual([]);
    // No other rule of the design layer draws its own ring in the accent: on an accent surface nobody would see it.
    // (A game's cover also gets an edge of its own; the tile around it carries the ring.)
    const others = rules.filter((r) => r.file.startsWith("../design/") && !ring.includes(r) && /:focus-visible/.test(r.selector) && !/\.game-cover$/.test(r.selector) && /accent/.test(value(r, "outline") ?? value(r, "outline-color") ?? ""));
    expect(others.map(name)).toEqual([]);
  });

  it("takes the label's colour on every filled control", () => {
    expect(labelled).toHaveLength(1);
    const known = [...labelled[0].selector.matchAll(/\.([\w-]+)/g)].map((m) => m[1]).filter((c) => c !== "app");
    expect(known).toEqual(expect.arrayContaining(["primary-button", "play-button", "active", "primary-action"]));
    const states = /\[aria-(pressed|selected|checked)=true\]/;
    // Marks and badges filled with the accent: drawn inside a control or as plain text, never focused themselves.
    const marks = /(badge|rank|order|step-number|step-mark|-state|check|tile|em|b|handle|moving|recording|picked)\W*$|\.(security-step-mark|preset-list|usage-choices|monitor-map|report-badge)/;
    const filled = rules.filter((r) => !forced(r) && /^var\(--(accent|p-accent|m-action)\)$/.test(value(r, "background") ?? value(r, "background-color") ?? "") && /ink/.test(value(r, "color") ?? ""));
    const missing = filled.flatMap((r) => selectorList(r.selector).filter((s) => !known.some((c) => new RegExp(`\\.${c}(?![\\w-])`).test(s)) && !states.test(s) && !marks.test(s)).map((s) => `${r.file}: ${s}`));
    expect(missing).toEqual([]);
  });
});

describe("dialogs", () => {
  it("look the same whether or not the settings were open: their late stylesheets are bound to their window", () => {
    const bound: Record<string, RegExp> = {
      "../design/settings.css": /\.u-prefs|\.u-compact-prefs/, "../design/preferences.css": /\.u-prefs|\.u-compact-prefs/,
      "../design/remoteSettings.css": /\.settings-pane/, "../design/catalog.css": /\.library-dialog|\.library-stage/,
    };
    for (const [file, scope] of Object.entries(bound)) {
      const own = rules.filter((r) => r.file === file);
      expect(own.length, file).toBeGreaterThan(20);
      expect(own.flatMap((r) => selectorList(r.selector)).filter((s) => !scope.test(s)), file).toEqual([]);
    }
  });

  it("draw their fields with two tokens and without !important, so a refused value shows", () => {
    const field = /(?:^|[\s(,>])(input|textarea|select)\b(?!.*[\s>])/;
    const loud = rules.filter((r) => !forced(r) && /\.dialog/.test(r.selector) && field.test(r.selector) && !/::|role=switch|type=checkbox\](?!,)/.test(r.selector)
      && r.declarations.some((d) => d.important && /^(background|border)/.test(d.prop)));
    // The library of games keeps its own search field (design/views.css).
    expect(loud.map(name).filter((n) => !n.includes(".r2-games"))).toEqual([]);
    const refused = rules.filter((r) => !forced(r) && value(r, "--field-edge") === "var(--danger)");
    expect(refused.map((r) => r.selector)).toEqual([":root[data-ultra] .app .dialog :is(input,textarea,select)[aria-invalid]:not([aria-invalid=false])"]);
    // The colour exists in both schemes (an unknown variable would leave the edge as it is).
    const danger = rules.filter((r) => r.declarations.some((d) => d.prop === "--danger"));
    expect(danger.some((r) => /data-scheme=light/.test(r.selector)) && danger.some((r) => !/data-scheme/.test(r.selector))).toBe(true);
  });

  it("keep the drawn scroll bar: scrollbar-color or -width beside it brings back the system's grey bar with arrows in WebView2", () => {
    // Every stylesheet there is, also those of parts that load later (the server list of the Discord page had one). "none" hides a bar on purpose.
    const sheets = (readdirSync(__dirname, { recursive: true }) as string[]).filter((file) => file.endsWith(".css")).map((file) => file.replaceAll("\\", "/"));
    expect(sheets.length).toBeGreaterThan(100);
    const own = sheets.flatMap((file) => [...readFileSync(join(__dirname, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/scrollbar-(?:color|width)\s*:\s*([^;}]+)/g)].filter(([, value]) => value.trim() !== "none").map(([rule]) => `${file}: ${rule}`));
    expect(own).toEqual(["design/controls.css: scrollbar-color:var(--scroll-ink) transparent", "design/controls.css: scrollbar-width:thin", "design/controls.css: scrollbar-color:auto"]);
  });
});

describe("Windows contrast themes", () => {
  /** Files whose rules apply in a contrast theme as well; Windows replaces the colours itself. */
  const open = ["controls", "dashboard", "panels", "firewall", "settings", "preferences", "catalog", "mobile", "remoteSettings", "choice", "gridEdit", "views", "widgets", "widgetFit", "widgetLayout", "collectionFit", "controlCards", "panelCards"].map((file) => `../design/${file}.css`);

  it("keep sizes and layout: only the scroll bars wait for the normal colours", () => {
    const guarded = rules.filter((r) => open.includes(r.file) && r.context.some((c) => c.startsWith("@media not (forced-colors")));
    expect(guarded.filter((r) => !/scrollbar/.test(r.selector) && !r.declarations.every((d) => /^(scrollbar|--scroll)/.test(d.prop))).map(name)).toEqual([]);
  });

  it("lose only the glass itself: no size, spacing or type waits for the normal colours", () => {
    const layout = /^(font|line-height|letter-spacing|width|height|min-|max-|grid|gap|display|flex|margin|white-space|text-align|--digital)/;
    const guarded = rules.filter((r) => r.context.some((c) => c.startsWith("@media not (forced-colors")) && r.file !== "../design/controls.css");
    expect(guarded.length).toBeGreaterThan(0);
    expect(guarded.filter((r) => !/::(before|after)$/.test(r.selector) && r.declarations.some((d) => layout.test(d.prop))).map(name)).toEqual([]);
  });

  it("restore edges, the selected state and the missing firewall rule in one place, with system colours only", () => {
    const contrast = rules.filter((r) => r.file === "../design/contrast.css");
    expect(contrast.every(forced)).toBe(true);
    const literal = contrast.flatMap((r) => r.declarations.filter((d) => /#[\da-f]{3,8}\b|rgb\(|oklch\(|color-mix\(|var\(--(accent|p-|u-)/i.test(d.value)).map((d) => `${r.selector} { ${d.prop}: ${d.value} }`));
    expect(literal).toEqual([]);
    const selected = contrast.find((r) => value(r, "border") === "2px solid Highlight" && r.selector.includes("[aria-pressed=true]"))!;
    for (const state of [".active", ".selected", "[aria-pressed=true]", "[aria-checked=true]", "[aria-selected=true]", "[aria-current]"]) expect(selected.selector).toContain(state);
    expect(contrast.some((r) => r.selector.includes("[data-firewall-missing]") && value(r, "border-inline-start"))).toBe(true);
  });
});

describe("rows and choices", () => {
  const at = (file: string, selector: string) => rules.filter((r) => r.file === file && r.selector === selector);

  it("keep the key fields below each other: the place of the × is a column of its own, with or without one", () => {
    const row = at("settings-window.css", ".hotkey-row")[0];
    expect(value(row, "grid-template-columns")).toBe("minmax(0, 1fr) calc(256px * var(--font-scale)) 46px");
    expect(value(at("settings-window.css", ".hotkey-combo")[0], "grid-column")).toBe("2");
    expect(value(at("settings-window.css", ".hotkey-row > .icon-button")[0], "grid-column")).toBe("3");
  });

  it("show a choice's name whole, in as many lines as it needs", () => {
    expect(value(at("panels.css", ".choice-list strong")[0], "white-space")).toBeUndefined();
  });

  /** The compounds of a selector (spaces and combinators inside brackets do not count). */
  function compounds(selector: string): string[] {
    const parts = [""];
    let depth = 0;
    for (const c of selector) {
      if (c === "(" || c === "[") depth++;
      else if (c === ")" || c === "]") depth--;
      if (depth === 0 && /[\s>+~]/.test(c)) { if (parts.at(-1)) parts.push(""); } else parts[parts.length - 1] += c;
    }
    return parts;
  }

  it("never make the last of several equal buttons wider: no full row for it, no growing in a row that wraps", () => {
    const full = rules.filter((r) => /^(1\/-1|span)/.test((value(r, "grid-column") ?? "").replace(/\s+/g, "")))
      .flatMap((r) => selectorList(r.selector).filter((s) => /:(last-|nth-)/.test(compounds(s).at(-1)!)).map((s) => `${r.file}: ${s}`));
    // Cards of the setup's integrations and agents and of the phone's hardware page, no choices.
    expect(full.filter((s) => !/\.(integration-card|agent-connect):|:nth-child\(-n \+ 3\)$/.test(s))).toEqual([]);

    const wraps = new Set(rules.filter((r) => value(r, "flex-wrap") === "wrap").flatMap((r) => selectorList(r.selector).flatMap((s) => compounds(s).at(-1)!.match(/\.[\w-]+/g) ?? [])));
    const grows = rules.filter((r) => /^(auto|[1-9])/.test(value(r, "flex") ?? "")).flatMap((r) => selectorList(r.selector).map(compounds)
      .filter((c) => c.length > 1 && /^button/.test(c.at(-1)!) && (c.at(-2)!.match(/\.[\w-]+/g) ?? []).some((k) => wraps.has(k))).map((c) => `${r.file}: ${c.join(" ")}`));
    // Two buttons: side by side or below each other, equal either way.
    expect(grows.filter((s) => !/\.discord-page-actions button$/.test(s))).toEqual([]);
  });

  it("stand in one row, in even rows or all below each other wherever choices are drawn (evenRow.ts)", () => {
    const row = at("panels.css", ".app .even-row")[0];
    expect(value(row, "display")).toBe("grid");
    expect(value(row, "grid-template-columns")).toContain("var(--even-second)");
    // Tiles and single letters keep their own raster of equal cells.
    const sources = readdirSync(__dirname, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx") && !/\.test\.tsx$/.test(f));
    const loose = sources.flatMap((f) => [...readFileSync(join(__dirname, f), "utf8").matchAll(/className="([^"]*\b(?:choice-chips|library-sizes|live-preview-pages|device-jump|remote-sheet-choices|media-sources)\b[^"]*)"/g)]
      .filter((m) => !/even-row|tile-chips|hotkey-chips/.test(m[1])).map((m) => `${f}: ${m[1]}`));
    expect(loose).toEqual([]);
    // A rule with columns or a row of its own would undo it for that place.
    const own = rules.filter((r) => /\.(choice-chips|setup-seg > div|library-sizes|live-preview-pages|device-jump|remote-sheet-choices|media-sources)$/.test(r.selector)
      && r.declarations.some((d) => /^(display|flex-wrap|grid-template-columns)$/.test(d.prop)));
    expect(own.map(name)).toEqual(["panels.css: .choice-chips"]);
  });
});

describe("text and thresholds", () => {
  /** Stylesheets whose scaled texts all carry a floor. */
  const floored = files.filter((file) => !file.startsWith("../design/") || /\/(controls|dashboard|panels|catalog|mobile|preferences|settings|choice|remoteSettings)\.css$/.test(file));

  /** The smallest size an expression can take: at this text scale (0.7: the smallest on a device), container and window at 0. */
  function smallest(expression: string, scale = .7): number {
    const s = expression.replace(/\s+/g, " ").trim();
    let i = 0;
    const space = () => { while (s[i] === " ") i++; };
    const operand = (): number => {
      space();
      const rest = s.slice(i);
      const call = /^(min|max|clamp|calc)?\(/.exec(rest);
      if (call) {
        i += call[0].length;
        const args = [sum()];
        for (space(); s[i] === ","; space()) { i++; args.push(sum()); }
        if (s[i++] !== ")") throw new Error(expression);
        return call[1] === "min" ? Math.min(...args) : call[1] === "max" ? Math.max(...args) : call[1] === "clamp" ? Math.max(args[0], Math.min(args[1], args[2])) : args[0];
      }
      const variable = /^var\(--[\w-]+(?:,\s*([\d.]+)(?:px)?)?\)/.exec(rest);
      if (variable) { i += variable[0].length; return /--(font-scale|card-text)\b/.test(variable[0]) ? scale : Number(variable[1] ?? 0); }
      const n = /^(-?[\d.]+)([a-z%]*)/.exec(rest);
      if (!n) throw new Error(expression);
      i += n[0].length;
      return n[2] === "" || n[2] === "px" ? Number(n[1]) : 0;
    };
    const product = (): number => {
      let v = operand();
      for (space(); s[i] === "*" || s[i] === "/"; space()) v = s[i++] === "*" ? v * operand() : v / operand();
      return v;
    };
    const sum = (): number => {
      let v = product();
      for (space(); s[i] === "+" || s[i] === "-"; space()) v = s[i++] === "+" ? v + product() : v - product();
      return v;
    };
    return sum();
  }

  it("reads a size expression down to its floor", () => {
    expect(smallest("max(12px, calc(10px * var(--font-scale)))")).toBe(12);
    expect(smallest("calc(clamp(11px, 4cqw, 20px) * var(--font-scale))")).toBeCloseTo(7.7);
    expect(smallest("clamp(13px,min(7.6cqw,14cqh),20px)")).toBe(13);
  });

  it("never scales a text below 12 px, a title not below 13 px", () => {
    const small = rules.filter((r) => floored.includes(r.file)).flatMap((r) => r.declarations.filter((d) => d.prop === "font-size" && d.value.includes("--font-scale")).map((d) => ({ r, d })))
      .filter(({ r, d }) => smallest(d.value) < (/(^|[\s>(,])(strong|h[1-6])\)?$/.test(r.selector) ? 13 : 12));
    expect(small.map(({ r, d }) => `${name(r)} { ${d.value} }`)).toEqual([]);
  });

  // (A size worked out in code, var(--price) for example, has its floor there.)
  it("draws no small text of any part below 12 px at the text size a new phone starts with (90 %)", () => {
    const sheets = readdirSync(__dirname, { recursive: true }).map(String).filter((file) => file.endsWith(".css"));
    const small = sheets.flatMap((file) => cssRules(readFileSync(join(__dirname, file), "utf8"), file)).flatMap((r) => r.declarations
      .filter((d) => d.prop === "font-size" && /^calc\(\s*(?:clamp\(\s*)?\d/.test(d.value) && /--(font-scale|card-text)/.test(d.value) && !/var\(--(?!font-scale|card-text)[\w-]+\)/.test(d.value) && smallest(d.value, .9) < 12)
      .map((d) => `${name(r)} { ${d.value} }`));
    expect(small).toEqual([]);
  });

  it("leaves no gap between two size ranges: cards and windows have fractional sizes (204.5 px)", () => {
    const own = files.filter((file) => floored.includes(file));
    const gaps = own.flatMap((file) => (["width", "height"] as const).flatMap((axis) => {
      const css = readStyle(file).replace(/\/\*[\s\S]*?\*\//g, "");
      const limits = (side: string) => [...css.matchAll(/@(?:container|media)[^{]*/g)].flatMap((m) => [...m[0].matchAll(new RegExp(`${side}-${axis}:\\s*([\\d.]+)px`, "g"))].map((n) => Number(n[1])));
      const min = limits("min");
      return [...new Set(limits("max"))].filter((max) => min.some((m) => m - max > .05 && m - max <= 1)).map((max) => `${file}: max-${axis} ${max}`);
    }));
    expect(gaps).toEqual([]);
  });

  it("lets a phone type in letters of 16 px or more: Safari enlarges the whole page for smaller ones", () => {
    // Named from the page's root, so it beats the rule for every field (styles/glass.css, from 15 px), which in turn beats
    // what a component's own stylesheet says.
    const field = cssRules(readFileSync(join(__dirname, "design", "mobile.css"), "utf8")).filter((r) => /:is\(input:not\([^)]*\),textarea,select\)$/.test(r.selector));
    expect(field.map((r) => [r.selector.startsWith(":root[data-device][data-ultra] "), value(r, "font-size")])).toEqual([[true, "max(16px,calc(16px * var(--font-scale)))"]]);
  });
});
