// What a person would call broken in a window, sheet, message or settings page, whatever its size (everywhere.showcase.ts, the matrix):
// something cut off, parts on each other, a target too small for a finger, a page that scrolls or a window past the edge of the screen.
// The cards have checks of their own (panelChecks.ts), text colours too (shellChecks.ts).
// Runs inside the page through page.evaluate: the function must stay self-contained (no imports, no outer variables).

export interface PlaceIssue { problem: "gone" | "page scrolls" | "outside the window" | "text cut" | "word broken" | "parts overlap" | "scrolls sideways" | "small target" | "part failed"; detail: string }

/** Looks at the last visible part matching \`scope\`. A finger needs \`least\` px, half a pixel is rounding. */
export function lookAtPlace({ scope, least }: { scope: string; least: number }): PlaceIssue[] {
  type Box = { l: number; t: number; r: number; b: number };
  const box = (r: DOMRect): Box => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  const cut = (a: Box, b: Box): Box => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) });
  const wide = (b: Box) => Math.max(0, b.r - b.l), tall = (b: Box) => Math.max(0, b.b - b.t);
  const visible = (e: Element) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
  const name = (e: Element) => (e.getAttribute("class") ? `.${e.getAttribute("class")!.trim().split(/\s+/).slice(0, 2).join(".")}` : e.tagName.toLowerCase());
  const says = (e: Element) => (e.getAttribute("aria-label") ?? e.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 32) || name(e);
  const issues: PlaceIssue[] = [], problem = (what: PlaceIssue["problem"], detail: string) => { if (!issues.some((i) => i.problem === what && i.detail === detail)) issues.push({ problem: what, detail }); };

  const page = document.scrollingElement!;
  if (page.scrollHeight > innerHeight + 1 || page.scrollWidth > innerWidth + 1) problem("page scrolls", `${page.scrollWidth}x${page.scrollHeight} in ${innerWidth}x${innerHeight}`);
  const root = [...document.querySelectorAll<HTMLElement>(scope)].filter((e) => visible(e) && e.getBoundingClientRect().height > 0).at(-1);
  if (!root) return [...issues, { problem: "gone", detail: scope }];
  // A part that broke while it was drawn stands for itself, whatever its size (ErrorBoundary.tsx, lazyPart.tsx).
  for (const failed of document.querySelectorAll(".widget-error")) if (visible(failed)) problem("part failed", `${name(failed.closest("[data-widget-kind], .dialog, .widget-sheet") ?? failed)}: "${says(failed)}"`);
  const frame = box(root.getBoundingClientRect()), screen: Box = { l: 0, t: 0, r: innerWidth, b: innerHeight };
  if (frame.l < -1 || frame.t < -1 || frame.r > innerWidth + 1 || frame.b > innerHeight + 1) problem("outside the window", `${name(root)} ${[frame.l, frame.t, frame.r, frame.b].map(Math.round).join(",")} in ${innerWidth}x${innerHeight}`);

  // Pictures of a dashboard (previews) show it small and cannot be tapped; what cannot be seen or reached is not judged.
  const skip = ".grid-stack-item, .standby-page, .widget-preview, .setup-preview, .live-preview, .theme-preview, .style-preview, .bezel-screen, .clock-thumb, [inert], .sr-only, option, .mode-card, [data-picture]";
  /** What of it can be seen, and whether a box around it scrolls to the rest of it. Hidden by its own clip: null. */
  const room = (el: Element) => {
    let clip = screen, across = false, down = false, dots = false;
    for (let p: Element | null = el; p; p = p.parentElement) {
      const s = getComputedStyle(p), r = p.getBoundingClientRect();
      if (s.clipPath.startsWith("inset(50%")) return null;
      if (/auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) across = true;
      if (/auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) down = true;
      if (s.overflowX !== "visible") { clip = cut(clip, { l: r.left, t: -1e6, r: r.right, b: 1e6 }); dots ||= s.textOverflow === "ellipsis" || s.maskImage !== "none"; }
      if (s.overflowY !== "visible") { clip = cut(clip, { l: -1e6, t: r.top, r: 1e6, b: r.bottom }); dots ||= Number(s.webkitLineClamp) > 0; }
      if (s.position === "fixed") break;
    }
    return { clip, across, down, dots };
  };

  // ---- Texts: cut in a word, or broken in the middle of one ----
  // (.fader-mute: "Stumm" is there whole or not at all, by a width of its own; symbol and stripes say it as well.)
  const lines: { el: Element; text: string; seen: Box }[] = [], texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const el = node.parentElement, words = (node as Text).data;
    if (!el || !words.trim() || el.closest(skip) || el.closest("svg, textarea, pre, code, .mono, .fader-mute") || !visible(el)) continue;
    const at = room(el);
    if (!at) continue;
    const { clip, across, down, dots } = at, css = getComputedStyle(el), range = document.createRange();
    if (parseFloat(css.fontSize) < 1) continue;
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) { const seen = cut(box(r), clip); if (wide(seen) > 2 && tall(seen) > 4) lines.push({ el, text: words.trim(), seen: { ...seen, t: Math.max(seen.t, r.top + r.height * .22), b: Math.min(seen.b, r.top + r.height * .82) } }); }
    for (const word of words.matchAll(/\S+/g)) {
      range.setStart(node, word.index); range.setEnd(node, word.index + word[0].length);
      const rects = [...range.getClientRects()].filter((r) => r.width > .5);
      if (!dots) for (const r of rects) {
        if (!across && (r.right > clip.r + 2 || r.left < clip.l - 2) && r.bottom > clip.t && r.top < clip.b) problem("text cut", `"${word[0].slice(0, 28)}" ${name(el)} at the side`);
        if (!down && (r.top + r.height * .8 > clip.b + 2 || r.top + r.height * .28 < clip.t - 2) && r.right > clip.l && r.left < clip.r) problem("text cut", `"${word[0].slice(0, 28)}" ${name(el)} above or below`);
      }
      // A word that goes on in the next line without a hyphen, slash or point before the break (addresses and folders may).
      const last = rects.at(-1);
      if (word[0].length < 4 || rects.length < 2 || css.hyphens === "auto" || /[-‐–—/\\_.,:;@&+|()\u00ad\u200b]/.test(word[0].slice(1, -1)) || last!.top - rects[0].top < rects[0].height * .5) continue;
      problem("word broken", `"${word[0].slice(0, 28)}" ${name(el)}`);
    }
  }

  // ---- Controls: reachable with a finger, and not on each other or on words ----
  const controls = [...root.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, summary, [role=button], [role=slider], [role=switch], [role=tab], [role=radio], [role=checkbox]")]
    .filter((el) => visible(el) && !el.closest(skip) && !(el as HTMLInputElement).disabled).flatMap((el) => { const at = room(el), r = box(el.getBoundingClientRect()); return at && wide(r) > 1 && tall(r) > 1 ? [{ el, whole: r, seen: cut(r, at.clip), at }] : []; });
  for (const { el, whole, seen, at } of controls) {
    // A box or switch belongs to its named row; a text link stands in a sentence.
    const row = el.matches("input[type=checkbox], input[type=radio], [role=switch], input[type=color], input[type=file]") ? el.closest("label, .toggle-row, .check-row") : null, all = row ? box(row.getBoundingClientRect()) : whole;
    const inText = el.matches("a[href], .link-button") && getComputedStyle(el).display === "inline";
    if (!inText && (el as HTMLInputElement).type !== "range" && Math.min(wide(all), tall(all)) < least - .5) {
      // A larger touch area than what is drawn counts (a ::before): measured from the middle outwards.
      const cx = (whole.l + whole.r) / 2, cy = (whole.t + whole.b) / 2, hits = (x: number, y: number) => { const hit = document.elementFromPoint(x, y); return !!hit && (hit === el || el.contains(hit)); };
      const reach = (dx: number, dy: number) => { let d = 0; while (d < 40 && hits(cx + dx * (d + 1), cy + dy * (d + 1))) d++; return d; };
      if (hits(cx, cy) && Math.min(reach(-1, 0) + reach(1, 0) + 1, reach(0, -1) + reach(0, 1) + 1) < least - 1) problem("small target", `"${says(el)}" ${name(el)} ${Math.round(wide(whole))}x${Math.round(tall(whole))}`);
    }
    // (A text link has room around it that nobody sees.)
    const drawn = getComputedStyle(el); if (/^(transparent|rgba\(0, 0, 0, 0\))$/.test(drawn.backgroundColor) && drawn.backgroundImage === "none" && (!parseFloat(drawn.borderTopWidth) || /rgba\(.*, 0\)|transparent/.test(drawn.borderTopColor))) continue;
    if (!at.across && wide(seen) > 0 && (whole.r > seen.r + 2 || whole.l < seen.l - 2)) problem("text cut", `button "${says(el)}" ${name(el)} at the side`);
    if (!at.down && tall(seen) > 0 && (whole.b > seen.b + 2 || whole.t < seen.t - 2)) problem("text cut", `button "${says(el)}" ${name(el)} above or below`);
  }
  // A box that ends its text after some lines, and a word in it that is wider than the box: cut in the middle, without a "…".
  for (const el of root.querySelectorAll<HTMLElement>("*")) {
    if (!(el instanceof HTMLElement) || el.scrollWidth <= el.clientWidth + 1.5 || !el.textContent?.trim() || !visible(el) || el.closest(skip.replace(".grid-stack-item, ", "").replace(".mode-card, ", ""))) continue;
    const css = getComputedStyle(el);
    if (!/^(none|)$/.test(css.webkitLineClamp) && css.overflowX !== "visible" && css.textOverflow !== "ellipsis") problem("text cut", `"${el.textContent.trim().slice(0, 28)}" is ${el.scrollWidth} px wide in ${el.clientWidth} px, ${name(el)}`);
  }
  // Words that run over the edge of their button.
  for (const { el, text, seen } of lines) {
    const button = el.closest("button, [role=button], [role=tab], [role=radio]"), r = button && root.contains(button) && box(button.getBoundingClientRect());
    if (r && (seen.l < r.l - 1.5 || seen.r > r.r + 1.5 || seen.t < r.t - 1.5 || seen.b > r.b + 1.5)) problem("text cut", `"${text.slice(0, 28)}" runs over ${name(button!)}`);
  }
  const apart = (a: Element, b: Element) => !a.contains(b) && !b.contains(a) && a.closest("label") !== b.closest("label") || (!a.contains(b) && !b.contains(a) && !a.closest("label"));
  /** What lies on top on purpose (a head or foot that stays, a menu) covers what scrolls below it. */
  const floats = (el: Element) => { for (let p: Element | null = el; p && p !== root; p = p.parentElement) { const s = getComputedStyle(p); if (/sticky|fixed|absolute/.test(s.position)) return p; } return null; };
  controls.forEach((a, i) => { for (const b of controls.slice(i + 1)) {
    const both = cut(a.seen, b.seen);
    if (wide(both) > 3 && tall(both) > 3 && apart(a.el, b.el) && floats(a.el) === floats(b.el) && !(a.el as HTMLInputElement).matches("[type=color], [type=file]") && !b.el.matches("[type=color], [type=file]")) problem("parts overlap", `"${says(a.el)}" and "${says(b.el)}" by ${Math.round(wide(both))}x${Math.round(tall(both))}`);
  } });
  lines.forEach((a, i) => { for (const b of lines.slice(i + 1)) {
    if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
    const both = cut(a.seen, b.seen);
    if (wide(both) > 3 && tall(both) > 3 && floats(a.el) === floats(b.el)) problem("parts overlap", `"${a.text.slice(0, 24)}" and "${b.text.slice(0, 24)}" by ${Math.round(wide(both))}x${Math.round(tall(both))}`);
  } });

  // ---- Nothing goes sideways, except a row of tabs or pictures that is meant to ----
  for (const el of [root, ...root.querySelectorAll<HTMLElement>("*")]) {
    if (el.scrollWidth <= el.clientWidth + 1 || !el.clientWidth || !/auto|scroll/.test(getComputedStyle(el).overflowX) || el.closest(skip)) continue;
    if (el.matches("[role=tablist], [role=group], [role=radiogroup], [data-sideways], pre, code, textarea, input, .settings-strip, .st-devices-row") || el.querySelector(":scope > [role=tab], :scope > [role=radio]")) continue;
    problem("scrolls sideways", `${name(el)} ${el.scrollWidth} in ${el.clientWidth}`);
  }
  return issues;
}
