// What a person would call broken or odd on a dashboard card (panelfit.showcase.ts), beside the text checks of
// cardChecks.ts: parts lying on each other, words broken in the middle, a list that ends in the middle of a row, a card in
// the menu bar or without any content.
// Hints for the eye are no failures: names shortened to "…", cards that are largely empty or whose content is tiny, a list
// that scrolls without showing it. The size of the largest text and the parts a card shows tell whether it shrinks or
// leaves something out when a card grows.
// Runs inside the page through page.evaluate: the functions must stay self-contained (no imports, no outer variables).

export type Hint = "shortened" | "hyphenated" | "largely empty" | "tiny content" | "scrolls unseen" | "scrolls sideways";
export interface CardLook {
  id: string;
  kind: string;
  width: number;
  height: number;
  issues: { problem: string; detail: string }[];
  hints: { hint: Hint; detail: string }[];
  /** The largest text of the card: size in px, its words and its element. */
  main: { size: number; text: string; name: string } | null;
  /** What the card shows, by class: words, pictures, symbols, bars, and how many of each. */
  parts: Record<string, number>;
}

/** Every card of the shown page, as a person sees it. */
export function lookAtCards(): CardLook[] {
  type Box = { l: number; t: number; r: number; b: number };
  const box = (r: DOMRect): Box => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  const cut = (a: Box, b: Box): Box => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) });
  const wide = (b: Box) => Math.max(0, b.r - b.l), tall = (b: Box) => Math.max(0, b.b - b.t);
  const inside = (a: Box, b: Box) => a.l >= b.l - 1.5 && a.t >= b.t - 1.5 && a.r <= b.r + 1.5 && a.b <= b.b + 1.5;
  const name = (e: Element) => (e.getAttribute("class") ? `.${e.getAttribute("class")!.trim().split(/\s+/)[0]}` : e.tagName.toLowerCase());
  /** What a part is called: its own class or tag below the next class around it; a symbol goes by its picture. */
  const part = (e: Element) => {
    const symbol = /\blucide-[\w-]+/.exec(e.getAttribute("class") ?? "")?.[0], around = e.parentElement?.closest("[class]");
    return symbol ?? (e.getAttribute("class") ? name(e) : `${around ? name(around) : ""} ${e.tagName.toLowerCase()}`);
  };
  const visible = (e: Element) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const alpha = (color: string) => {
    const after = /\/\s*([\d.]+)\s*\)$/.exec(color);
    return after ? Number(after[1]) : color === "transparent" ? 0 : color.startsWith("rgba") ? parseFloat(color.split(",")[3]) : 1;
  };
  const dock = document.querySelector(".deck-dock")?.getBoundingClientRect();
  const looks: CardLook[] = [];
  for (const item of document.querySelectorAll<HTMLElement>(".grid-stack-item[data-widget-kind]")) {
    const card = item.querySelector<HTMLElement>(".widget");
    if (!card || !visible(card)) continue;
    const size = card.getBoundingClientRect(), cardBox = box(size);
    const look: CardLook = { id: item.getAttribute("gs-id") ?? "", kind: item.dataset.widgetKind ?? "?", width: Math.round(size.width), height: Math.round(size.height), issues: [], hints: [], main: null, parts: {} };
    looks.push(look);
    const problem = (what: string, detail: string) => { if (!look.issues.some((i) => i.problem === what && i.detail === detail)) look.issues.push({ problem: what, detail }); };
    const hint = (what: Hint, detail: string) => { if (!look.hints.some((h) => h.hint === what && h.detail === detail)) look.hints.push({ hint: what, detail }); };
    if (cardBox.l < -1 || cardBox.t < -1 || cardBox.r > innerWidth + 1 || cardBox.b > innerHeight + 1) problem("card outside window", `ends at ${Math.round(cardBox.r)},${Math.round(cardBox.b)}`);
    if (dock && tall(cut(cardBox, box(dock))) > 1 && wide(cut(cardBox, box(dock))) > 1) problem("card in the menu bar", `${Math.round(tall(cut(cardBox, box(dock))))} px`);
    const shows = (e: Element) => { look.parts[part(e)] = (look.parts[part(e)] ?? 0) + 1; };
    /** The part of the card an element's content may show in, whether a box around it scrolls to the rest and whether its
     * line ends in "…". */
    const room = (el: Element) => {
      let clip = cardBox, scrolls = false, dots = false;
      for (let p: Element | null = el; p && p !== card.parentElement; p = p.parentElement) {
        const s = getComputedStyle(p), r = p.getBoundingClientRect();
        if (/auto|scroll/.test(s.overflowX + s.overflowY)) scrolls = true;
        if (s.overflowX !== "visible") { clip = cut(clip, { l: r.left, t: -1e6, r: r.right, b: 1e6 }); dots ||= s.textOverflow === "ellipsis"; }
        if (s.overflowY !== "visible") clip = cut(clip, { l: -1e6, t: r.top, r: 1e6, b: r.bottom });
      }
      return { clip, scrolls, dots };
    };
    // ---- Texts: every line, its words, and what lies on it ----
    const lines: { el: Element; text: string; seen: Box }[] = [];
    const texts = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      const el = node.parentElement, text = node.textContent?.trim();
      if (!el || !text || el.closest("option, .widget-edit-tools, .sr-only") || !visible(el)) continue;
      const css = getComputedStyle(el);
      let gone = false;
      for (let p: Element | null = el; p && p !== card && !gone; p = p.parentElement) gone = getComputedStyle(p).clipPath.startsWith("inset(50%");
      if (gone || !parseFloat(css.fontSize)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const drawing = el.closest("svg"), { clip, scrolls, dots } = room(el);
      const own = [...range.getClientRects()].filter((r) => r.width >= 1).map((r) => cut(box(r), clip)).filter((b) => wide(b) > 1 && tall(b) > 3);
      if (!own.length) continue;
      // A row lower than its words: they run over the rows beside it (letters stand between 28 and 95 % of their line).
      const row = el.closest("button, a[href], li, [role=button], [role=checkbox], [role=option]"), around = row && card.contains(row) ? box(row.getBoundingClientRect()) : null;
      if (row && around && [...range.getClientRects()].some((r) => r.width >= 1 && tall(cut(box(r), clip)) > 3 && (r.top + r.height * .28 < around.t - 1.5 || r.top + r.height * .95 > around.b + 1.5)))
        problem("text outside its row", `"${text.slice(0, 28)}" ${name(row)} ${Math.round(tall(around))} px high`);
      const px = drawing ? el.getBoundingClientRect().height * .8 : parseFloat(css.fontSize);
      if (!look.main || px > look.main.size + .2) look.main = { size: Math.round(px * 10) / 10, text: text.slice(0, 24), name: name(el) };
      if (drawing) continue;
      shows(el);
      for (const seen of own) lines.push({ el, text, seen });
      const words = (node as Text).data;
      for (const word of words.matchAll(/\S+/g)) {
        range.setStart(node, word.index); range.setEnd(node, word.index + word[0].length);
        const rects = [...range.getClientRects()].filter((r) => r.width > .5);
        const last = rects[rects.length - 1];
        // Cut by an edge that neither scrolls nor ends in "…": in the middle of the word, or below, through its letters
        // (Segoe UI: the line stands at 81 %, "g" and "p" reach down to 97 % of the box).
        if (!scrolls && !el.closest(".flip-card")) for (const r of rects) {
          const foot = r.top + r.height * (/[gjpqyçQ,;()]/.test(word[0]) ? .96 : .8), shown = r.top + r.height * .28 < clip.b - 3 && foot > clip.t + 3;
          if (!shown || r.left > clip.r - 3 || r.right < clip.l + 3) continue;
          if (!dots && (r.right > clip.r + 1.5 || r.left < clip.l - 1.5)) problem("text cut", `"${word[0].slice(0, 28)}" ${name(el)} in the middle of the word`);
          else if (foot > clip.b + 1.2) problem("text cut", `"${word[0].slice(0, 28)}" ${name(el)} below, by ${Math.round(foot - clip.b)} px`);
        }
        // A word that ends in the next line without a hyphen or a slash before the break.
        if (word[0].length < 3 || rects.length < 2 || last.top - rects[0].top < rects[0].height * .5 || last.top + last.height * .5 > clip.b) continue;
        let at = 0, top: number | null = null;
        for (let i = 0; i < word[0].length && !at; i++) {
          range.setStart(node, word.index + i); range.setEnd(node, word.index + i + 1);
          const r = range.getBoundingClientRect();
          if (!r.width) continue;
          if (top === null) top = r.top;
          else if (r.top > top + r.height * .5) at = i;
        }
        const before = word[0][at - 1] ?? "";
        if (!at || /[-‐‑–—/\\_.,:;@&+|()]/.test(before)) continue;
        const detail = `"${word[0].slice(0, at)}|${word[0].slice(at, at + 20)}" ${name(el)}`;
        // The hyphen drawn at a soft one belongs to the box of the letter behind it, which then seems to stand above.
        if (css.hyphens === "auto" || before === "\u00ad" || word[0][at - 2] === "\u00ad") hint("hyphenated", detail); else problem("word broken", detail);
      }
      // Something opaque in front of the words (only where the text itself can be hit).
      if (css.pointerEvents !== "none") for (const seen of own) for (const share of [.12, .5, .88]) {
        const x = seen.l + wide(seen) * share, y = (seen.t + seen.b) / 2;
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
        for (const top of document.elementsFromPoint(x, y)) {
          if (top === el || top.contains(el) || el.contains(top)) break;
          if (/^(img|canvas|video|svg)$/i.test(top.tagName) || alpha(getComputedStyle(top).backgroundColor) > .3) { problem("text covered", `"${text.slice(0, 28)}" by ${name(top)}`); break; }
        }
      }
    }
    // ---- Controls and symbols on each other ----
    const controls = [...card.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [role=button], [role=slider], [role=checkbox], [role=switch], [role=tab], [role=radio]")]
      .filter((el) => visible(el) && !el.closest(".widget-edit-tools, [inert]")).map((el) => ({ el, seen: cut(box(el.getBoundingClientRect()), room(el).clip) })).filter(({ seen }) => wide(seen) > 3 && tall(seen) > 3);
    const called = (el: Element) => (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 24) || name(el);
    controls.forEach((a, i) => {
      for (const b of controls.slice(i + 1)) {
        const both = cut(a.seen, b.seen);
        // One wholly inside the other is a button on a tile that opens as a whole.
        if (a.el.contains(b.el) || b.el.contains(a.el) || wide(both) <= 3 || tall(both) <= 3 || inside(a.seen, b.seen) || inside(b.seen, a.seen)) continue;
        problem("controls overlap", `"${called(a.el)}" and "${called(b.el)}" by ${Math.round(wide(both))}x${Math.round(tall(both))} px`);
      }
      const css = getComputedStyle(a.el);
      const drawn = alpha(css.backgroundColor) > .05 || (parseFloat(css.borderTopWidth) > 0 && alpha(css.borderTopColor) > .05);
      if (drawn) for (const line of lines) {
        const both = cut(a.seen, line.seen);
        if (a.el.contains(line.el) || line.el.contains(a.el) || wide(both) <= 3 || tall(both) <= 4 || inside(line.seen, a.seen)) continue;
        problem("control on text", `"${called(a.el)}" on "${line.text.slice(0, 28)}" by ${Math.round(wide(both))}x${Math.round(tall(both))} px`);
      }
    });
    for (const symbol of card.querySelectorAll("svg, img")) {
      const r = symbol.getBoundingClientRect();
      if (r.width < 8 || r.width > 72 || r.height > 72 || !visible(symbol) || symbol.closest(".widget-edit-tools")) continue;
      const seen = cut(box(r), room(symbol).clip);
      for (const line of lines) {
        const both = cut(seen, line.seen);
        if (line.el.contains(symbol) && !line.el.querySelector("svg, img")) continue;
        // A number in the middle of its ring.
        if (inside(line.seen, seen) && symbol.querySelector("circle") && Math.abs(line.seen.t + line.seen.b - seen.t - seen.b) < 8) continue;
        // The letters of a line begin below its box and end above it.
        if (wide(both) > 3 && tall(both) > Math.max(4, tall(line.seen) * .3)) problem("symbol on text", `${name(symbol)} on "${line.text.slice(0, 28)}" by ${Math.round(wide(both))}x${Math.round(tall(both))} px`);
      }
    }
    // ---- A state is always a word: a symbol alone where the shortest one would fit beside it ----
    for (const said of card.querySelectorAll<HTMLElement>(".cap-strip")) {
      const width = said.getBoundingClientRect().width;
      if (visible(said) && width >= 72 && said.querySelector("svg") && !said.textContent?.trim()) problem("state without a word", `${name(said)} ${Math.round(width)} px wide`);
    }
    // ---- A key of the capture card never ends in "…": every word there has a shorter one. To the hundredth of a px, a browser
    // draws "…" for less than one ----
    for (const said of card.querySelectorAll<HTMLElement>(".cap-key > span, .cap-key > small > .fit-label, .cap-words > strong")) {
      if (!visible(said) || getComputedStyle(said).whiteSpace !== "nowrap") continue;
      const own = said.style.cssText, room = said.getBoundingClientRect().width;
      said.style.cssText = `${own};overflow:visible;max-width:none;width:max-content`;
      const whole = said.getBoundingClientRect().width;
      said.style.cssText = own;
      if (room > 2 && whole > room + .05) problem("word cut", `"${said.textContent}" needs ${whole.toFixed(2)} of ${room.toFixed(2)} px, ${name(said)}`);
    }
    // ---- Shortened names and lists ----
    for (const el of card.querySelectorAll<HTMLElement>(".widget-title-bar *, .widget-body, .widget-body *")) {
      if (!(el instanceof HTMLElement) || !visible(el)) continue;
      const css = getComputedStyle(el), text = el.textContent?.trim().replace(/\s+/g, " ") ?? "";
      const ellipsis = css.textOverflow === "ellipsis" && css.overflowX !== "visible", clamp = !/^(none|)$/.test(css.webkitLineClamp);
      const oneLine = ellipsis && el.scrollWidth > el.clientWidth + 1, clamped = clamp && el.scrollHeight > el.clientHeight + 3;
      if (text && (oneLine || clamped)) hint("shortened", `"${text.slice(0, 48)}" ${Math.round((oneLine ? el.clientWidth / el.scrollWidth : el.clientHeight / el.scrollHeight) * 100)} % ${name(el)}`);
      // A line that would end in "…" but is itself wider than the room it stands in: cut off without the "…".
      if (text && (ellipsis || clamp) && css.display !== "inline" && el.parentElement) {
        const { clip, scrolls } = room(el.parentElement), r = box(el.getBoundingClientRect()), seen = cut(r, clip);
        if (!scrolls && wide(seen) > 3 && tall(seen) > 4 && (r.l < clip.l - 1.5 || r.r > clip.r + 1.5 || r.b > clip.b + 3)) problem("text cut", `"${text.slice(0, 32)}" ${name(el)} sticks out of its box`);
      }
      const down = /auto|scroll/.test(css.overflowY) && el.scrollHeight > el.clientHeight + 2, across = /auto|scroll/.test(css.overflowX) && el.scrollWidth > el.clientWidth + 2;
      // A row of tabs may be swiped; a text one reads downwards must not be wider than its box.
      if (across && /auto|scroll/.test(css.overflowY) && !el.matches("[role=tablist], [class*=tabs]") && el.querySelector("p, li, label")) problem("text cut", `${name(el)} is ${el.scrollWidth} px wide in ${el.clientWidth} px`);
      else if (across) hint("scrolls sideways", `${name(el)} ${el.scrollWidth} in ${el.clientWidth} px`);
      if (!down) continue;
      const r = el.getBoundingClientRect(), edge = r.bottom - parseFloat(css.borderBottomWidth);
      const bar = el.offsetWidth - el.clientWidth - parseFloat(css.borderLeftWidth) - parseFloat(css.borderRightWidth) > 1;
      const more = [...el.querySelectorAll("*")].some((c) => { const b = c.getBoundingClientRect(); return b.height > 8 && b.height < el.clientHeight * .95 && b.top < edge - 5 && b.bottom > edge + 5 && visible(c); });
      if (!bar && !more && css.maskImage === "none") hint("scrolls unseen", `${name(el)} ${el.scrollHeight} in ${el.clientHeight} px`);
      // At rest a list ends below a whole row (widgets/panelRoom.ts useFitEntries): no line of text through its lower edge.
      if (el.scrollTop > 0 || css.maskImage !== "none") continue;
      const inner = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), row = document.createRange();
      for (let node = inner.nextNode(); node; node = inner.nextNode()) {
        if (!node.textContent?.trim() || !visible(node.parentElement!)) continue;
        row.selectNodeContents(node);
        if ([...row.getClientRects()].some((b) => b.width > 1 && b.top + b.height * .28 < edge - 1.5 && b.top + b.height * .95 > edge + 1.5)) problem("row cut at the lower edge", `"${node.textContent.trim().slice(0, 28)}" in ${name(el)}`);
      }
    }
    // A cover or logo cut by the edge of its card or box (one that fills a whole tile is cropped on purpose).
    for (const img of card.querySelectorAll("img")) {
      const r = box(img.getBoundingClientRect()), { clip, scrolls } = room(img.parentElement!), seen = cut(r, clip);
      if (scrolls || !visible(img) || wide(r) * tall(r) > size.width * size.height * .8 || wide(seen) < 2 || tall(seen) < 2) continue;
      if (tall(r) - tall(seen) > 4 && wide(r) - wide(seen) < 2) problem("picture cut", `${name(img)} by ${Math.round(tall(r) - tall(seen))} px`);
    }
    // ---- Empty: no content at all, or a band over nearly half of the card that nothing reaches into ----
    const filled = lines.map((l) => l.seen);
    let ink = filled.reduce((sum, b) => sum + wide(b) * tall(b), 0);
    for (const el of card.querySelectorAll("*")) {
      const css = getComputedStyle(el);
      const picture = /^(svg|img|canvas|video|input|progress|meter)$/i.test(el.tagName);
      if (!picture && !/^button$/i.test(el.tagName) && alpha(css.backgroundColor) <= .05 && css.backgroundImage === "none") continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || !visible(el) || el.closest(".surface-decor, .widget-edit-tools") || (!picture && r.width * r.height > size.width * size.height * .6)) continue;
      const seen = cut(box(r), room(el).clip);
      if (wide(seen) <= 1 || tall(seen) <= 1) continue;
      filled.push(seen);
      if (picture && !el.parentElement?.closest("svg")) ink += wide(seen) * tall(seen);
      if ((picture && !el.parentElement?.closest("svg")) || (!picture && !el.childElementCount && !el.textContent?.trim())) shows(el);
    }
    if (!filled.length) { problem("card without content", ""); continue; }
    const gap = (from: number, to: number, spans: [number, number][]) => {
      let at = from, widest = 0;
      for (const [a, b] of spans.sort((p, q) => p[0] - q[0])) { widest = Math.max(widest, a - at); at = Math.max(at, b); }
      return Math.max(widest, to - at);
    };
    const down = gap(cardBox.t, cardBox.b, filled.map((b) => [b.t, b.b])), across = gap(cardBox.l, cardBox.r, filled.map((b) => [b.l, b.r]));
    if (down > size.height * .45 && down > 80) hint("largely empty", `${Math.round(down / size.height * 100)} % of the height`);
    if (across > size.width * .45 && across > 80) hint("largely empty", `${Math.round(across / size.width * 100)} % of the width`);
    const share = ink / (size.width * size.height) * 100;
    if (share < 3) hint("tiny content", `words and pictures cover ${share.toFixed(1)} %`);
  }
  return looks;
}

/** Forty updates of the demo in a moment, two seconds apart on the page's clock: a card that was just shown has the curve
 * it has after a minute. */
export async function runAhead(): Promise<void> {
  const real = Date.now;
  try {
    for (let i = 1; i <= 40; i++) {
      Date.now = () => real.call(Date) + i * 2000;
      (window as unknown as { __showcaseSetPlaying(on: boolean): void }).__showcaseSetPlaying(true);
      await new Promise((r) => setTimeout(r, 0));
    }
  } finally { Date.now = real; }
}

/** A card whose marks (data-*, class) keep changing after the page settled looks like a flicker: a level that does not
 * fit, the next one that does, and back. Watches from the first call on; waits only when something changed again and
 * again just now, then counts once more. */
export async function keepsSwitching(): Promise<{ id: string; kind: string; detail: string }[]> {
  const w = window as unknown as { __cardMarks?: Map<Element, Map<string, { at: number; to: string | null }[]>> };
  if (!w.__cardMarks) {
    const marks = w.__cardMarks = new Map();
    new MutationObserver((records) => {
      const now = performance.now(), done = new Map<Element, Set<string>>();
      for (const { target, attributeName: key, oldValue } of records) {
        const el = target as Element;
        if (!key || !(key === "class" || key.startsWith("data-")) || done.get(el)?.has(key) || !el.closest(".grid-stack-item[gs-id]")) continue;
        done.set(el, (done.get(el) ?? new Set()).add(key));
        const to = el.getAttribute(key);
        if (to === oldValue) continue;
        const own = marks.get(el) ?? new Map();
        marks.set(el, own.set(key, [...(own.get(key) ?? []), { at: now, to }].slice(-12)));
      }
    }).observe(document.body, { subtree: true, attributes: true, attributeOldValue: true });
    return [];
  }
  const marks = w.__cardMarks;
  /** Changes of a mark since `from` that go back and forth between two values. */
  const back = (from: number) => [...marks].flatMap(([el, own]) => [...own].map(([key, list]) => {
    const recent = list.filter((c) => c.at > from);
    return { el, key, times: new Set(recent.map((c) => c.to)).size <= 2 ? recent.length : 0 };
  })).filter(({ el, times }) => el.isConnected && times >= 3);
  const start = performance.now();
  if (!back(start - 400).length) return [];
  await new Promise((r) => setTimeout(r, 500));
  return back(start).map(({ el, key, times }) => {
    const item = el.closest(".grid-stack-item[gs-id]") as HTMLElement;
    return { id: item.getAttribute("gs-id") ?? "", kind: item.dataset.widgetKind ?? "?", detail: `${key} of .${(el.getAttribute("class") ?? el.tagName).split(" ")[0]} changed ${times} times in 500 ms` };
  });
}
