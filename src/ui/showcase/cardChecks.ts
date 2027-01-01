// Checks for the text in widget cards (layout.showcase.ts, test "text sizes"): what a person would see cut off, printed
// over each other or too small, at every font size the settings offer.
// Runs inside the page through page.evaluate: the function must stay self-contained (no imports, no outer variables).

export type CardIssue = { kind: string; id: string; problem: "text cut" | "text overlaps" | "text outside card" | "small text" | "shortened without full text" | "small touch target" | "control cut" | "scrolls inside"; detail: string };

/** Issues in every card of the shown page. Text that ends in "…" is fine as long as its whole wording is in a title or
 * an accessible name; a row a list scrolls to is fine as well. */
export function cardIssues(): CardIssue[] {
  const issues: CardIssue[] = [];
  type Box = { l: number; t: number; r: number; b: number };
  const cut = (a: Box, b: Box): Box => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) });
  const box = (r: DOMRect): Box => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  for (const item of document.querySelectorAll<HTMLElement>(".grid-stack-item[data-widget-kind]")) {
    const card = item.querySelector<HTMLElement>(".widget");
    if (!card || getComputedStyle(item).display === "none") continue;
    const size = card.getBoundingClientRect(), cardBox = box(size);
    const kind = item.dataset.widgetKind ?? "?", id = item.getAttribute("gs-id") ?? "", at = `${Math.round(size.width)}x${Math.round(size.height)}`;
    // Accepted (28 December 2026, BUGS.md): on a small card of an own widget a button may be 36 px high where 44 would cut the name of
    // a value beside it. widgets/customPanel.ts gives it more wherever the values can spare it (customPanel.test.ts).
    const smallOwnWidget = kind === "custom" && Math.min(size.width, size.height) < 195, finger = smallOwnWidget ? 35.5 : 43.5;
    const add = (problem: CardIssue["problem"], detail: string) => issues.push({ kind, id, problem, detail: `${at}: ${detail}` });
    const lines: { el: Element; text: string; ink: Box }[] = [];
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      const el = node.parentElement;
      // Initials in place of a picture are a picture; a split-flap digit is drawn in two halves on purpose.
      if (!text || !el || el.closest("svg, option, .widget-edit-tools, .sr-only, .voice-avatar, .flip-card")) continue;
      const css = getComputedStyle(el);
      if (css.visibility === "hidden" || !el.checkVisibility({ opacityProperty: true })) continue;
      const font = parseFloat(css.fontSize);
      if (!font) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      // The part of the card this text may show in: every clipping ancestor. A scrolling one reaches the rest.
      let clip = cardBox, shortened = false, scrolls = false, gone = false;
      for (let p: Element | null = el; p && p !== card.parentElement; p = p.parentElement) {
        const s = getComputedStyle(p), r = p.getBoundingClientRect();
        if (s.clipPath.startsWith("inset(50%")) gone = true;
        const x = s.overflowX !== "visible", y = s.overflowY !== "visible";
        if (/auto|scroll/.test(s.overflowX + s.overflowY)) scrolls = true;
        if ((x && s.textOverflow === "ellipsis") || (s.webkitLineClamp !== "none" && s.webkitLineClamp !== "")) shortened = true;
        if (x || y) clip = cut(clip, { l: x ? r.left : -1e6, t: y ? r.top : -1e6, r: x ? r.right : 1e6, b: y ? r.bottom : 1e6 });
      }
      if (gone) continue;
      let hidden = false, sliced = false, wide = false;
      for (const rect of range.getClientRects()) {
        if (rect.width < 1) continue;
        // The letters inside the line's box: Segoe UI has its capitals from 28 % and its descenders to 97 % of it.
        const ink: Box = { l: rect.left, t: rect.top + rect.height * .28, r: rect.right, b: rect.top + rect.height * .95 };
        const seen = cut(ink, clip), height = ink.b - ink.t, part = Math.max(0, seen.b - seen.t) / height;
        if (seen.r <= seen.l || part <= .06) { hidden = true; continue; }
        if (part < .88) sliced = true;
        if (ink.r > clip.r + 1.5 || ink.l < clip.l - 1.5) wide = true;
        lines.push({ el, text, ink: seen });
      }
      const label = `"${text.slice(0, 32)}" ${font.toFixed(1)}px .${(el.className || el.tagName).toString().split(" ")[0]}<.${(el.parentElement?.className ?? "").toString().split(" ")[0]}`;
      if (font < 11.95 && lines.some((l) => l.el === el)) add("small text", label);
      if (scrolls) continue;
      if (sliced) add("text cut", label);
      else if (wide && !shortened) add("text cut", label + " (sideways)");
      if ((wide || hidden) && shortened) {
        const whole = [...document.querySelectorAll("[title],[aria-label]")].some((e) => e.contains(el) && `${e.getAttribute("title") ?? ""} ${e.getAttribute("aria-label") ?? ""}`.includes(text.replaceAll("\u00ad", "")));
        if (!whole) add("shortened without full text", label);
      }
    }
    lines.forEach((a, i) => {
      for (const b of lines.slice(i + 1)) {
        if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const both = cut(a.ink, b.ink);
        if (both.r - both.l > 2 && both.b - both.t > 2) { add("text overlaps", `"${a.text.slice(0, 24)}" and "${b.text.slice(0, 24)}" by ${Math.round(both.b - both.t)} px`); break; }
      }
    });
    // Drives, batteries and the three hardware rows are all there: details give way, the list does not scroll.
    for (const el of card.querySelectorAll<HTMLElement>(".drive-list, .battery-list, .default-sensors"))
      if (el.scrollHeight > el.clientHeight + 1) add("scrolls inside", `.${el.className} ${el.scrollHeight} in ${el.clientHeight} px`);
    for (const el of card.querySelectorAll<HTMLElement>(".widget-body :is(button, input, [role=button], [role=slider], [role=checkbox])")) {
      const r = el.getBoundingClientRect();
      // Shown to the keyboard only (the card itself is the target of a tap): nothing to hit.
      if (r.width <= 2 || r.height <= 2 || !el.checkVisibility({ visibilityProperty: true }) || getComputedStyle(el).pointerEvents === "none") continue;
      // A tap area may be drawn larger than the control (::before or ::after, placed around it or with a height of its own).
      let { width, height: tall } = r;
      for (const pseudo of ["::before", "::after"]) {
        const area = getComputedStyle(el, pseudo), px = (value: string) => parseFloat(value) || 0;
        if (area.content === "none" || area.position !== "absolute" || area.pointerEvents === "none") continue;
        width = Math.max(width, r.width + Math.max(0, -px(area.left)) + Math.max(0, -px(area.right)));
        tall = Math.max(tall, r.height + Math.max(0, -px(area.top)) + Math.max(0, -px(area.bottom)), px(area.height));
      }
      // Cut by an edge that does not scroll: the control is there but a person cannot hit or read it.
      let seen = cut(box(r), cardBox), scrolls = false;
      for (let p = el.parentElement; p && p !== card.parentElement && !scrolls; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (/auto|scroll/.test(s.overflowX + s.overflowY)) scrolls = true;
        else if (s.overflowX !== "visible" || s.overflowY !== "visible") seen = cut(seen, box(p.getBoundingClientRect()));
      }
      const part = Math.max(0, seen.r - seen.l) * Math.max(0, seen.b - seen.t) / (r.width * r.height);
      // The audio devices come in pages: the rows of the next page wait below this one.
      if (!scrolls && part < .85 && !el.closest("[data-paged] .audio-devices-list")) add("control cut", `${el.getAttribute("aria-label")?.slice(0, 30) ?? el.textContent?.trim().slice(0, 30)} ${Math.round(part * 100)} %`);
      if (Math.min(width, tall) < finger) add("small touch target", `${Math.round(width)}x${Math.round(tall)} ${el.getAttribute("aria-label")?.slice(0, 30) ?? el.className}`);
    }
  }
  return issues;
}
