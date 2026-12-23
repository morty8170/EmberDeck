// What the check of the "Phone & Tablet" window (studio.showcase.ts) measures inside the page: everything a person would see
// cut off, broken inside a word, printed over something else, too small to hit or to read, too pale, of unequal width or in
// the wrong language – and every control that moves although it should stay where it is. The device's own page in its frame
// is a picture here, except for its cards' places and the words in them (cardChecks.ts and phonefit.showcase.ts look at that
// page itself).
//
// `installStudioProbe` is an init script (DevTools): the function must stay self-contained (no imports, no outer variables).

export interface Issue { problem: string; where: string; detail: string }
/** A card as it lies on the stage: its cells from the device's own grid, its box on the panel's screen. */
export interface StageCard { id: string; kind: string; cells: string; x: number; y: number; w: number; h: number }
export interface StageBoard { x: number; y: number; w: number; h: number; cols: number; rows: number; /** px between two cards. */ gap: number; scale: number; width: number; height: number; cards: StageCard[] }
/** What a gesture shows right now: the widget in the hand, the place it would get, "no room", the sign of the shelf. */
export interface InHand { on: string | null; ghost: Rect | null; slot: Rect | null; full: boolean; bin: boolean; size: string; page: number | null }
export interface Rect { x: number; y: number; w: number; h: number }
/** Words that must not be there. `old`: names from before; `texts`, `words`: the other language (whole texts, and single
 * words that only that language has). `names`: what the lamps and other things a card's settings list are called. */
export interface Unwanted { old: readonly string[]; texts: readonly string[]; words: readonly string[]; names: readonly string[] }
export interface StudioProbe {
  /** Everything wrong with how the window looks right now. */
  issues(): Issue[];
  /** Texts too pale for what is really drawn behind them; `picture`: a picture of the window (base64). */
  contrast(picture: string): Promise<Issue[]>;
  /** Waits until nothing in the window moves any more: no running transition, the same boxes for three frames, the device's
   * page drawn in its size. False: it still moved after `limit` ms. */
  settled(limit?: number): Promise<boolean>;
  /** Watches every control and every place of the window from now on. `ignore`: parts that may change, with everything in
   * them; `itself`: parts whose own box may change, but nothing in them; `device`: the drawn device stays too. */
  watch(ignore?: string, itself?: string, device?: boolean): number;
  /** What moved since then, each with the frame it was furthest away in, and for how long. */
  moved(): Issue[];
  /** The device's grid and its cards on the panel's screen. */
  board(): StageBoard | null;
  hand(): InHand;
  /** What has the focus: its place and name, and whether it is on screen. */
  focus(): { place: string; what: string; box: Rect | null; key: string };
  /** How many pixels two pictures (base64) differ in, within a box of the window. */
  differs(a: string, b: string, box: Rect): Promise<number>;
  /** Every text of the window: "place|text" and the size of its letters. */
  textSizes(): [string, number][];
  /** Scrolls the lists of the left column (and the pages) down by so many screens of theirs, 0: to their start. How many
   * of them go on below that. */
  roll(screen: number): Promise<number>;
  /** Long tasks since the last call, with the largest gap between two frames. */
  strain(): { tasks: number[]; gap: number; frames: number };
}

export function installStudioProbe(unwanted: Unwanted) {
  const w = window as unknown as Record<string, any>;
  if (window.top !== window || w.__studio) return;
  type Box = { l: number; t: number; r: number; b: number };
  const boxOf = (r: DOMRectReadOnly): Box => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  const cut = (a: Box, b: Box): Box => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) });
  const wide = (b: Box) => b.r - b.l, high = (b: Box) => b.b - b.t;
  const said = (b: Box) => `${Math.round(b.l)},${Math.round(b.t)} ${Math.round(wide(b))}x${Math.round(high(b))}`;
  const brief = (text: string, length = 44) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);
  const frame = () => new Promise<number>((done) => requestAnimationFrame(done));

  /* ---------- names ---------- */
  const layers = ".studio-popover, [role=menu], .toast-stack, [role=dialog]:not(:has(.phone-studio))";
  const places: [string, string][] = [["[role=dialog]:not(:has(.phone-studio))", "dialog"], [".studio-popover, [role=menu]", "menu"], [".toast-stack", "message"], [".st-top", "top bar"],
    [".st-left", "left column"], [".st-stage", "stage"], [".st-pages", "pages"], [".st-foot", "bar below"], [".dialog-header", "top bar"]];
  const placeOf = (el: Element) => places.find(([selector]) => el.closest(selector))?.[1] ?? "window";
  const nameOf = (el: Element) => {
    const by = el.getAttribute("aria-labelledby")?.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim();
    return (by || el.getAttribute("aria-label") || el.textContent?.trim() || el.getAttribute("title") || (el as HTMLInputElement).labels?.[0]?.textContent || (el as HTMLInputElement).placeholder || "").trim().replace(/\s+/g, " ");
  };
  const tagOf = (el: Element) => `${el.tagName.toLowerCase()}${typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : ""}`;
  const what = (el: Element) => { const name = nameOf(el); return `${tagOf(el)}${name ? ` "${brief(name)}"` : ""}`; };

  /* ---------- what is on screen ---------- */
  /** Pictures: the device's own page, still pictures of widgets and clocks, blocks and signs. */
  const pictures = ".preview-device, .still, .still-paper, .clock-thumb, .st-blocks, svg, canvas, option, .sr-only";
  const controls = "button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=switch], [role=slider], [role=radio], [role=checkbox], [role=tab], [role=menuitem]";
  const visible = (el: Element) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const scopes = () => [...document.querySelectorAll<HTMLElement>(`.phone-studio, .phone-studio-dialog > .dialog-header, ${layers}`)].filter((el, _, all) => !all.some((o) => o !== el && o.contains(el)));
  interface Clip { box: Box; scrollX: boolean; scrollY: boolean }
  let clips = new Map<Element, Clip>();
  /** Where the children of an element can be seen: every box around it that cuts, and whether a list brings the rest. */
  const clipOf = (el: Element | null): Clip => {
    if (!el || el === document.documentElement || el === document.body) return { box: { l: 0, t: 0, r: innerWidth, b: innerHeight }, scrollX: false, scrollY: false };
    const known = clips.get(el);
    if (known) return known;
    const s = getComputedStyle(el), up = clipOf(s.position === "fixed" ? null : el.parentElement), r = el.getBoundingClientRect();
    const x = s.overflowX !== "visible", y = s.overflowY !== "visible";
    const clip: Clip = {
      box: cut(up.box, { l: x ? r.left : -1e6, t: y ? r.top : -1e6, r: x ? r.right : 1e6, b: y ? r.bottom : 1e6 }),
      scrollX: up.scrollX || (/auto|scroll/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1),
      scrollY: up.scrollY || (/auto|scroll/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1),
    };
    clips.set(el, clip);
    return clip;
  };
  /** Hidden for the eye on purpose (names for screen readers). */
  const forReaders = (el: Element) => {
    for (let p: Element | null = el; p && !p.matches(".phone-studio"); p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.clipPath.startsWith("inset(50%")) return true;
      if (s.overflow !== "visible") { const r = p.getBoundingClientRect(); if (r.width <= 1.5 || r.height <= 1.5) return true; }
    }
    return false;
  };
  interface Line { el: Element; text: string; font: number; bold: boolean; ink: Box; seen: Box; clip: Clip; short: Element | null; layer: Element | null }
  const textNodes = (scope: Node): Text[] => { const all: Text[] = [], walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT); for (let node = walker.nextNode(); node; node = walker.nextNode()) if (node.textContent?.trim()) all.push(node as Text); return all; };
  /** Every line of text a person can read, with the part of it that shows. `short`: the box that ends it with "…". */
  const linesOf = (scope: Element): Line[] => textNodes(scope).flatMap((node) => {
    const text = node.data.trim().replace(/\s+/g, " "), el = node.parentElement;
    if (!el || el.closest(pictures) || !visible(el) || forReaders(el)) return [];
    const css = getComputedStyle(el), clip = clipOf(el), range = document.createRange();
    let short: Element | null = null;
    for (let p: Element | null = el, up = 0; p && p !== scope && up < 4 && !short; p = p.parentElement, up++) {
      const s = getComputedStyle(p);
      if ((s.textOverflow === "ellipsis" && s.overflowX !== "visible") || (s.webkitLineClamp !== "none" && s.webkitLineClamp !== "")) short = p;
    }
    range.selectNodeContents(node);
    const deep = /[gjpqyQJ,;()[\]{}|/@$§µç_]/.test(text) ? .95 : .83;
    return [...range.getClientRects()].filter((rect) => rect.width >= 1 && rect.height >= 1).map((rect) => {
      // The letters inside the line's box: capitals from about 28 %, down to 83 % of it, and to 95 % with a g or a comma.
      const ink: Box = { l: rect.left, t: rect.top + rect.height * .28, r: rect.right, b: rect.top + rect.height * deep };
      return { el, text, font: parseFloat(css.fontSize), bold: Number(css.fontWeight) >= 700, ink, seen: cut(ink, clip.box), clip, short, layer: el.closest(layers) };
    });
  });
  /** Words that run over two lines without a space or a hyphen to break at. */
  const brokenWords = (scope: Node, sees: (el: Element) => boolean): { el: Element; word: string; text: string }[] => textNodes(scope).flatMap((node) => {
    const el = node.parentElement, doc = node.ownerDocument;
    if (!el || !sees(el)) return [];
    const range = doc.createRange(), found: { el: Element; word: string; text: string }[] = [];
    range.selectNodeContents(node);
    if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size < 2) return [];
    // (A dash, a slash or a hyphen in the word is a place to break at; a soft hyphen is not.)
    for (const match of node.data.matchAll(/[^\s\u200b\-–—/·|]+/gu)) {
      if (match[0].length < 2) continue;
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const rects = [...range.getClientRects()].filter((r) => r.width > .5);
      if (rects.some((r) => r.top > rects[0].top + rects[0].height * .5)) found.push({ el, word: match[0], text: node.data.trim() });
    }
    return found;
  });
  /** The control or text really drawn on top at a point, null when it is `el` itself, a part of it or its label. */
  const over = (el: Element, x: number, y: number): Element | null => {
    const hit = document.elementFromPoint(x, y);
    if (!hit || hit === el || el.contains(hit) || hit.contains(el) || (hit.closest("label") && hit.closest("label") === el.closest("label"))) return null;
    return hit;
  };
  /** Free pixels right of a box, up to the next thing that is drawn there or the edge of what holds it. */
  const freeBeside = (box: Element): number => {
    const r = box.getBoundingClientRect(), y = (r.top + r.bottom) / 2;
    let limit = innerWidth;
    for (let p = box.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p), pr = p.getBoundingClientRect();
      if (p.matches(controls) || s.overflowX !== "visible" || s.backgroundColor !== "rgba(0, 0, 0, 0)") { limit = pr.right - parseFloat(s.paddingRight); break; }
    }
    let x = r.right + 1;
    for (; x < limit; x += 3) { const hit = document.elementFromPoint(x, y); if (!hit || !(hit === box || hit.contains(box))) break; }
    return Math.max(0, Math.round(Math.min(x, limit) - r.right));
  };

  /* ---------- how it looks ---------- */
  const texts = new Set(unwanted.texts), words = new Set(unwanted.words);
  const issues: StudioProbe["issues"] = () => {
    clips = new Map();
    const found: Issue[] = [], known = new Set<string>();
    const add = (problem: string, el: Element, detail: string, where = placeOf(el)) => {
      const issue = { problem, where, detail }, key = JSON.stringify(issue);
      if (!known.has(key)) { known.add(key); found.push(issue); }
    };
    const studio = document.querySelector<HTMLElement>(".phone-studio");
    if (!studio) return [{ problem: "window missing", where: "window", detail: "no .phone-studio" }];

    // The window itself never scrolls and nothing sticks out of it.
    const doc = document.scrollingElement!;
    if (doc.scrollWidth > innerWidth + 1 || doc.scrollHeight > innerHeight + 1) add("window scrolls", studio, `page ${doc.scrollWidth}x${doc.scrollHeight} in ${innerWidth}x${innerHeight}`);
    for (let el: HTMLElement | null = studio; el && el !== document.body; el = el.parentElement)
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1 || el.scrollTop || el.scrollLeft) add("window scrolls", studio, `${tagOf(el)} ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`);
    const whole = studio.getBoundingClientRect();
    if (whole.width < innerWidth - 40 || whole.height < innerHeight - 40) add("window too small", studio, `${said(boxOf(whole))} in ${innerWidth}x${innerHeight}`);

    // Its five places lie beside each other.
    const rooms = [".st-top", ".st-left", ".st-stage", ".st-pages", ".st-foot"].flatMap((selector) => {
      const el = studio.querySelector(selector);
      if (!el) add("place missing", studio, selector);
      return el ? [{ el, box: boxOf(el.getBoundingClientRect()) }] : [];
    });
    rooms.forEach((a, i) => rooms.slice(i + 1).forEach((b) => {
      const both = cut(a.box, b.box);
      if (wide(both) > 1 && high(both) > 1) add("places overlap", a.el, `${tagOf(a.el)} and ${tagOf(b.el)} by ${Math.round(wide(both))}x${Math.round(high(both))}`);
    }));

    // Only lists scroll, one way, one at a time, and one sees that they go on. Everything else holds what is in it.
    for (const scope of scopes()) for (const el of scope.querySelectorAll<HTMLElement>("*")) {
      // (What a person typed into a field may be longer than the field.)
      if (el.closest(pictures) || el instanceof HTMLInputElement || !visible(el) || forReaders(el)) continue;
      const s = getComputedStyle(el), x = el.scrollWidth > el.clientWidth + 1, y = el.scrollHeight > el.clientHeight + 1;
      if (!x && !y) continue;
      const size = `${tagOf(el)} ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`;
      const sx = x && /auto|scroll/.test(s.overflowX), sy = y && /auto|scroll/.test(s.overflowY);
      // (An ended text is judged below; what is drawn outside on purpose, a ring or a dot, has no text.)
      if (!sx && !sy) { if (((x && /hidden|clip/.test(s.overflowX)) || (y && /hidden|clip/.test(s.overflowY))) && s.textOverflow !== "ellipsis" && (s.webkitLineClamp === "none" || s.webkitLineClamp === "")) add("holds more than it shows", el, size); continue; }
      if (sx && sy) add("scrolls both ways", el, size);
      if (["top bar", "bar below", "stage"].includes(placeOf(el)) && !(sx && el.closest(".st-devices"))) add("scrolls where it should not", el, size);
      for (let p = el.parentElement; p && p !== scope; p = p.parentElement) {
        const ps = getComputedStyle(p);
        if (sy && /auto|scroll/.test(ps.overflowY) && p.scrollHeight > p.clientHeight + 1) add("list in a list", el, `${size}, inside ${tagOf(p)}`);
      }
      if (s.scrollbarWidth === "none" && !el.closest("[data-fade*=end], [data-fade*=start]")) add("no sign that it goes on", el, size);
    }

    const all = scopes().flatMap((scope) => [...scope.querySelectorAll(controls)]).filter((el) => !el.closest(".preview-device") && visible(el) && !forReaders(el));
    const boxes = all.map((el) => { const own = boxOf(el.getBoundingClientRect()), clip = clipOf(el.parentElement); return { el, own, clip, seen: cut(own, clip.box), layer: el.closest(layers) }; }).filter((c) => wide(c.own) > 0 && high(c.own) > 0);
    const lines = scopes().flatMap(linesOf);

    // Controls beside each other. What two of them say then also lies over the other one: that is the same finding.
    const crossed: [Element, Element][] = [];
    boxes.forEach((a, i) => {
      for (const b of boxes.slice(i + 1)) {
        if (a.layer !== b.layer || a.el.contains(b.el) || b.el.contains(a.el) || (placeOf(a.el) === "stage" && placeOf(b.el) === "stage")) continue;
        if (a.el.closest("label") && a.el.closest("label") === b.el.closest("label")) continue;
        // (The menu of a template lies on the corner of its own picture, and what empties a field in the field, where no letter goes.)
        if (b.el.matches(".shelf-more") && b.el.previousElementSibling === a.el) continue;
        if (a.el instanceof HTMLInputElement && b.el.parentElement === a.el.parentElement && parseFloat(getComputedStyle(a.el).paddingRight) >= a.own.r - b.own.l) continue;
        const both = cut(a.seen, b.seen);
        if (wide(both) <= 2 || high(both) <= 2) continue;
        crossed.push([a.el, b.el]);
        add("controls overlap", a.el, `${what(a.el)} and ${what(b.el)} by ${Math.round(wide(both))}x${Math.round(high(both))}`);
      }
    });
    const near = (el: Element, control: Element) => el === control || el.contains(control) || control.contains(el);
    const isCrossed = (a: Element, b: Element) => crossed.some(([x, y]) => (near(a, x) && near(b, y)) || (near(a, y) && near(b, x)));

    // Text: whole, readable, not over anything else.
    for (const line of lines) {
      const { el, text, font, ink, seen, clip, short } = line, label = `"${brief(text)}" ${tagOf(el)}`;
      if (font < 11.95) add("small text", el, `${font.toFixed(1)} px ${label}`);
      if (/\{[a-z]+\}|\bundefined\b|\bNaN\b|\[object/i.test(text)) add("raw text", el, label);
      const part = Math.max(0, high(seen)) / high(ink), gone = wide(seen) <= 0 || part <= .06, broad = ink.r > clip.box.r + 1.5 || ink.l < clip.box.l - 1.5;
      if (!clip.scrollY && part < .88 && !(gone && short)) add("text cut", el, `${label}: ${Math.round(part * 100)} % of its height`);
      if (!clip.scrollX && broad && !short) add("text cut", el, `${label}: ${Math.round(Math.max(ink.r - clip.box.r, clip.box.l - ink.l))} px beside its room`);
      if (short && (broad || (gone && !clip.scrollY))) {
        let named = false;
        for (let p: Element | null = el; p && !p.matches(".phone-studio"); p = p.parentElement) if (`${p.getAttribute("title") ?? ""} ${p.getAttribute("aria-label") ?? ""}`.includes(text)) named = true;
        if (!named) add("shortened without its whole text", el, label);
        const free = freeBeside(short);
        if (free > 20) add("shortened although there is room", el, `${label}: ${free} px free beside it`);
        if (broad && wide(seen) < Math.min(48, wide(ink) * .5)) add("shortened to almost nothing", el, `${label}: ${Math.round(wide(seen))} of ${Math.round(wide(ink))} px`);
      }
      const control = el.closest(controls);
      if (control && !short) {
        const c = control.getBoundingClientRect(), s = getComputedStyle(control);
        const framed = s.backgroundColor !== "rgba(0, 0, 0, 0)" || s.boxShadow !== "none" || s.backgroundImage !== "none" || parseFloat(s.borderLeftWidth) > 0;
        const out = Math.max(c.left - ink.l, ink.r - c.right, c.top - ink.t, ink.b - c.bottom);
        if (out > 1) add("text leaves its button", el, `${label}: ${Math.round(out)} px`);
        else if (framed && Math.min(ink.l - c.left, c.right - ink.r) < 3) add("text at the edge of its button", el, `${label}: ${Math.min(ink.l - c.left, c.right - ink.r).toFixed(1)} px left`);
      }
      if (wide(seen) > 2 && high(seen) > 4) {
        const top = over(el, (seen.l + seen.r) / 2, (seen.t + seen.b) / 2);
        if (top && !top.closest(layers) && !isCrossed(el, top)) add("text covered", el, `${label} by ${what(top)}`);
      }
    }
    const readable = lines.filter((l) => wide(l.seen) > 2 && high(l.seen) > 2);
    readable.forEach((a, i) => {
      for (const b of readable.slice(i + 1)) {
        if (a.el === b.el || a.layer !== b.layer || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const both = cut(a.seen, b.seen);
        if (wide(both) > 2 && high(both) > 2 && !isCrossed(a.el, b.el)) add("texts overlap", a.el, `"${brief(a.text, 30)}" and "${brief(b.text, 30)}" by ${Math.round(wide(both))}x${Math.round(high(both))}`);
      }
    });
    for (const scope of scopes()) for (const { el, word, text } of brokenWords(scope, (el) => !el.closest(pictures) && visible(el) && !forReaders(el))) add("word broken", el, `"${word}" in "${brief(text, 60)}" ${tagOf(el)}`);

    // The right words: no old name, nothing in the other language – also where only a tooltip or a screen reader says it.
    const spoken = scopes().flatMap((scope) => [
      ...textNodes(scope).flatMap((node) => { const el = node.parentElement; return el && !el.closest(".preview-device, .still, .still-paper, svg") ? [{ el, text: node.data }] : []; }),
      ...[scope, ...scope.querySelectorAll("[aria-label], [title], [placeholder], [alt], [aria-description], [aria-valuetext], [aria-roledescription]")].filter((el) => !el.closest(".preview-device *, .still"))
        .flatMap((el) => ["aria-label", "title", "placeholder", "alt", "aria-description", "aria-valuetext", "aria-roledescription"].flatMap((name) => { const text = el.getAttribute(name); return text ? [{ el, text }] : []; })),
    ]).map(({ el, text }) => ({ el, text: text.trim().replace(/\s+/g, " ") }));
    for (const { el, text: whole } of spoken) {
      for (const name of unwanted.old) if (whole.includes(name)) add("old name", el, `"${name}" in "${brief(whole, 60)}"`);
      // (Names a person gave, devices and pages, stand in their own marks or places and are not looked up, nor are those a
      // driver gives its sensors. The list of what a card shows calls each thing by its name: the words beside it count.)
      if (el.closest(".sensor-picker :is(strong, small)")) continue;
      const text = el.closest(".card-settings .ha-selected") ? unwanted.names.reduce((rest, name) => rest.replaceAll(name, " "), whole).trim() : whole;
      if (texts.has(text)) { add("other language", el, `"${brief(text, 70)}" ${tagOf(el)}`); continue; }
      const strange = text.replace(/[“„"][^“”„"]*[”“"]/g, " ").split(/[^\p{L}]+/u).filter((word) => words.has(word.toLowerCase()));
      if (strange.length && !el.closest(".st-device strong, .st-page-name, .device-settings-head h2, [data-user-text]")) add("other language", el, `${strange.map((word) => `"${word}"`).join(", ")} in "${brief(text, 70)}" ${tagOf(el)}`);
    }

    // The pictures of widgets and pages: taken only once all in them had its size.
    for (const paper of document.querySelectorAll(".still-paper")) if ((paper.shadowRoot ?? paper).querySelector("[data-fit-pending]")) add("picture taken too early", paper, `${paper.closest("[data-kind]")?.getAttribute("data-kind") ?? "a page"}, not yet fitted to its size`);

    // Controls: there, whole, free, large enough, with a name.
    for (const { el, own, clip, seen } of boxes) {
      if (!nameOf(el)) add("control without a name", el, `${tagOf(el)} at ${said(own)}`);
      const hidden = wide(seen) < 1 || high(seen) < 1, x = Math.max(clip.box.l - own.l, own.r - clip.box.r), y = Math.max(clip.box.t - own.t, own.b - clip.box.b);
      // (A switch inside its labelled row, a file field behind its button: drawn by something else.)
      const inside = el.matches("input") && !!el.closest("label");
      if (!inside && x > 1 && !clip.scrollX) add("control cut", el, `${what(el)}: ${Math.round(x)} px beside its room`);
      if (!inside && y > 1 && !clip.scrollY) add("control cut", el, `${what(el)}: ${Math.round(y)} px above or below its room`);
      if (hidden) continue;
      const partly = (clip.scrollX && x > 1) || (clip.scrollY && y > 1), off = !!el.closest(":disabled, [aria-disabled=true]");
      if (!off && !partly) {
        const top = over(el, (seen.l + seen.r) / 2, (seen.t + seen.b) / 2);
        if (top && !isCrossed(el, top) && !(el.closest(layers) === null && top.closest(".studio-popover, [role=menu], [role=dialog]:not(:has(.phone-studio))"))) add(top.closest(".toast-stack") ? "covered by a message" : "control covered", el, `${what(el)} by ${what(top)}`);
      }
      if (partly) continue;
      const label = el.matches("input[type=checkbox], input[type=radio], [role=switch]") ? el.closest("label") : null, r = (label ?? el).getBoundingClientRect(), range = (el as HTMLInputElement).type === "range";
      if (range ? r.height < 30 : Math.min(r.width, r.height) < 43.5) {
        // A larger area than what is drawn (::before) counts: measured from the middle outwards.
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const hits = (px: number, py: number) => { const hit = document.elementFromPoint(px, py); return !!hit && (hit === el || el.contains(hit)); };
        const reach = (dx: number, dy: number) => { let d = 0; while (d < 40 && hits(cx + dx * (d + 1), cy + dy * (d + 1))) d++; return d; };
        const w1 = Math.max(r.width, reach(-1, 0) + reach(1, 0) + 1), h1 = Math.max(r.height, reach(0, -1) + reach(0, 1) + 1);
        if (range ? h1 < 30 : Math.min(w1, h1) < 43.5) add("small touch target", el, `${Math.round(w1)}x${Math.round(h1)} ${what(el)}`);
      }
      if (el instanceof HTMLInputElement && el.placeholder && !el.value) {
        const pen = document.createElement("canvas").getContext("2d")!, s = getComputedStyle(el);
        pen.font = s.font;
        const room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), need = pen.measureText(el.placeholder).width;
        if (need > room + 1) add("text cut", el, `placeholder "${el.placeholder}": ${Math.round(need)} px in ${Math.round(room)}`);
      }
    }
    // Text of something else on a control.
    for (const a of boxes) for (const line of readable) {
      if (line.layer !== a.layer || a.el.contains(line.el) || line.el.contains(a.el) || line.el.closest("label")?.contains(a.el) || isCrossed(line.el, a.el)) continue;
      const both = cut(a.seen, line.seen);
      if (wide(both) > 3 && high(both) > 3) add("text on a control", line.el, `"${brief(line.text, 40)}" on ${what(a.el)}`);
    }

    // Choices of one rank: equally wide, and equally high beside each other.
    const groups = "[role=radiogroup], [role=tablist], .even-row, .st-card-buttons";
    for (const scope of scopes()) for (const group of scope.querySelectorAll(groups)) {
      if (!visible(group)) continue;
      const items = [...group.querySelectorAll("[role=radio], [role=tab], label:has(input[type=radio]), button")].filter((el, _, list) => visible(el) && !list.some((o) => o !== el && o.contains(el)) && el.closest(groups) === group)
        // ("⋯" opens the rest: smaller than the named buttons beside it on purpose.)
        .filter((el) => !(el.matches("[aria-haspopup]") && !el.textContent?.trim()))
        .map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
      if (items.length < 2) continue;
      const widths = items.map((r) => r.width);
      if (Math.max(...widths) - Math.min(...widths) > 1.5) add("peers of unequal width", group, `${what(group)}: ${widths.map((n) => Math.round(n)).join(", ")}`);
      const rows = new Map<number, number[]>();
      for (const r of items) { const key = [...rows.keys()].find((top) => Math.abs(top - r.top) < 6) ?? r.top; rows.set(key, [...(rows.get(key) ?? []), r.height]); }
      for (const heights of rows.values()) if (Math.max(...heights) - Math.min(...heights) > 1.5) add("peers of unequal height", group, `${what(group)}: ${heights.map((n) => Math.round(n)).join(", ")}`);
    }

    // The device: drawn, whole, as large as its place allows, and no word of its cards broken.
    const stage = studio.querySelector(".st-stage"), drawing = stage?.querySelector<HTMLElement>(".preview-device");
    if (stage && !drawing) add("no device on the stage", stage, "");
    if (stage && drawing) {
      const room = stage.getBoundingClientRect(), d = drawing.getBoundingClientRect();
      if (drawing.dataset.loading !== undefined) add("device not drawn", stage, nameOf(drawing));
      if (d.left < room.left - 1 || d.top < room.top - 1 || d.right > room.right + 1 || d.bottom > room.bottom + 1) add("device leaves the stage", stage, `${said(boxOf(d))} in ${said(boxOf(room))}`);
      // (Never larger than it really is.)
      const shown = deviceDoc(), scale = shown ? shown.el.getBoundingClientRect().width / shown.view.innerWidth : 1;
      if (Math.max(d.width / room.width, d.height / room.height) < .86 && scale < .98) add("device smaller than its place", stage, `${said(boxOf(d))} in ${said(boxOf(room))}, ${Math.round(scale * 100)} %`);
      const middle = [(d.left + d.right) / 2 - (room.left + room.right) / 2, (d.top + d.bottom) / 2 - (room.top + room.bottom) / 2];
      if (Math.abs(middle[0]) > 6 || Math.abs(middle[1]) > 10) add("device beside the middle", stage, `${middle.map((n) => Math.round(n)).join(", ")} px`);
      const cards = new Map((board()?.cards ?? []).map((card) => [card.id, card])), marks = [...studio.querySelectorAll<HTMLElement>(".st-over .st-box[data-card]")];
      for (const mark of marks) {
        const card = cards.get(mark.dataset.card!), r = mark.getBoundingClientRect();
        const off = card ? Math.max(Math.abs(card.x - r.left), Math.abs(card.y - r.top), Math.abs(card.x + card.w - r.right), Math.abs(card.y + card.h - r.bottom)) : 0;
        if (!card) add("a card to press that is not there", stage, what(mark));
        else if (off > 2.5) add("the place to press lies beside its card", stage, `${what(mark)} by ${off.toFixed(1)} px`);
      }
      if (marks.length && marks.length < cards.size) add("a card that cannot be pressed", stage, [...cards.values()].filter((card) => !marks.some((mark) => mark.dataset.card === card.id)).map((card) => card.kind).join(", "));
      const page = deviceDoc()?.doc;
      for (const { el, word } of page ? brokenWords(page.body, (el) => !!el.closest(".grid-stack-item[data-widget-kind]") && visible(el)) : [])
        add("word broken", stage, `"${word}" in the card ${el.closest<HTMLElement>(".grid-stack-item")?.dataset.widgetKind}`, "card on the device");
    }
    return found;
  };

  /* ---------- contrast ---------- */
  const pen = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })!;
  const rgba = (css: string) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = "rgba(0,0,0,0)"; pen.fillStyle = css; pen.fillRect(0, 0, 1, 1); const d = pen.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const light = (c: number[]) => { const f = (v: number) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  /** Fading at the end of a list is not a pale text. Some lists say at which ends they go on, others have their veil below for good. */
  const fades = (el: Element, seen: Box): boolean => {
    for (let p: Element | null = el; p; p = p.parentElement) {
      if (!getComputedStyle(p).maskImage.includes("gradient")) continue;
      const r = p.getBoundingClientRect(), ends = (p as HTMLElement).dataset.fade || "y-end", [from, to] = [ends.includes("start"), ends.includes("end")];
      return ends[0] === "x" ? (from && seen.l < r.left + 30) || (to && seen.r > r.right - 30) : (from && seen.t < r.top + 40) || (to && seen.b > r.bottom - 40);
    }
    return false;
  };
  const contrast: StudioProbe["contrast"] = async (picture) => {
    clips = new Map();
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(picture), (c) => c.charCodeAt(0))]));
    const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d", { willReadFrequently: true })!, k = bitmap.width / innerWidth;
    g.drawImage(bitmap, 0, 0);
    const worst = new Map<string, { ratio: number; issue: Issue }>();
    for (const { el, seen, font, bold, text } of scopes().flatMap(linesOf)) {
      if (wide(seen) < 4 || high(seen) < 4 || el.closest(":disabled, [aria-disabled=true]") || over(el, (seen.l + seen.r) / 2, (seen.t + seen.b) / 2)) continue;
      if (fades(el, seen)) continue;
      const css = getComputedStyle(el);
      if (css.backgroundClip === "text") continue;
      let clear = 1;
      for (let p: Element | null = el; p; p = p.parentElement) clear *= Number(getComputedStyle(p).opacity);
      const x = Math.max(0, Math.floor((seen.l - 2) * k)), y = Math.max(0, Math.floor((seen.t - 2) * k));
      const data = g.getImageData(x, y, Math.max(1, Math.min(bitmap.width - x, Math.ceil((wide(seen) + 4) * k))), Math.max(1, Math.min(bitmap.height - y, Math.ceil((high(seen) + 4) * k)))).data;
      // What is drawn most often there is what lies behind the letters.
      const bins = new Map<number, [number, number, number, number]>();
      for (let i = 0; i < data.length; i += 4) {
        const key = (data[i] >> 3) << 10 | (data[i + 1] >> 3) << 5 | data[i + 2] >> 3, bin = bins.get(key);
        if (bin) { bin[0]++; bin[1] += data[i]; bin[2] += data[i + 1]; bin[3] += data[i + 2]; } else bins.set(key, [1, data[i], data[i + 1], data[i + 2]]);
      }
      const [n, r, green, b] = [...bins.values()].reduce((a, c) => (c[0] > a[0] ? c : a)), behind = [r / n, green / n, b / n];
      const ink = rgba(css.color), a = ink[3] * clear, front = [0, 1, 2].map((i) => ink[i] * a + behind[i] * (1 - a));
      const [hi, lo] = [light(front), light(behind)].sort((p, q) => q - p), ratio = (hi + .05) / (lo + .05);
      const need = font >= 24 || (font >= 18.66 && bold) ? 3 : 4.5;
      // (The picture is compressed and its letters are smoothed: a hair below the line is not a finding.)
      if (ratio > need - .06) continue;
      const key = `${placeOf(el)}|${tagOf(el)}|${css.color}`;
      if ((worst.get(key)?.ratio ?? 99) <= ratio) continue;
      worst.set(key, { ratio, issue: { problem: "low contrast", where: placeOf(el), detail: `${ratio.toFixed(2)}:1 instead of ${need}:1, ${Math.round(font)} px "${brief(text, 40)}" ${tagOf(el)}` } });
    }
    bitmap.close();
    return [...worst.values()].map(({ issue }) => issue);
  };

  /* ---------- the device's page ---------- */
  function deviceDoc() {
    const el = document.querySelector<HTMLIFrameElement>(".st-stage .preview-device iframe");
    try { return el?.contentDocument && el.contentWindow ? { el, doc: el.contentDocument, view: el.contentWindow } : null; } catch { return null; }
  }
  const board: StudioProbe["board"] = () => {
    const device = deviceDoc(), grid = device?.doc.querySelector<HTMLElement>(".grid-stack");
    if (!device || !grid) return null;
    const at = device.el.getBoundingClientRect(), scale = at.width / device.view.innerWidth, g = grid.getBoundingClientRect();
    const place = (r: DOMRect) => ({ x: at.left + r.left * scale, y: at.top + r.top * scale, w: r.width * scale, h: r.height * scale });
    const upright = device.view.innerHeight > device.view.innerWidth, [cols, rows] = (grid.dataset.raster ?? (upright ? "6x12" : "12x6")).split("x").map(Number);
    return { ...place(g), cols, rows, gap: 2 * (parseFloat(device.view.getComputedStyle(grid).getPropertyValue("--gs-item-margin-left")) || 6) * scale, scale, width: device.view.innerWidth, height: device.view.innerHeight,
      cards: [...device.doc.querySelectorAll<HTMLElement>(".grid-stack > .grid-stack-item[gs-id]")].map((el) => ({ id: el.getAttribute("gs-id") ?? "", kind: el.dataset.widgetKind ?? "?",
        cells: ["x", "y", "w", "h"].map((n) => el.getAttribute(`gs-${n}`) ?? (n === "w" || n === "h" ? "1" : "0")).join(), ...place((el.querySelector(".grid-stack-item-content") ?? el).getBoundingClientRect()) })) };
  };
  const rectOf = (el: Element | null | undefined): Rect | null => { const r = el?.getBoundingClientRect(); return r && r.width > 0 ? { x: r.left, y: r.top, w: r.width, h: r.height } : null; };
  const hand: StudioProbe["hand"] = () => {
    const layer = document.querySelector<HTMLElement>(".st-hand"), over = document.querySelector<HTMLElement>(".st-pages [data-over]");
    return { on: layer?.dataset.on ?? null, ghost: rectOf(layer?.querySelector(".st-ghost")), slot: rectOf(document.querySelector(".st-slot")), full: !!document.querySelector(".st-ghost[data-full], .st-full"),
      bin: !!layer?.querySelector(".st-bin[data-over]"), size: document.querySelector(".st-size")?.textContent ?? "", page: over ? Number(over.dataset.dropPage) : null };
  };
  const focus: StudioProbe["focus"] = () => {
    const el = document.activeElement;
    if (!el || el === document.body) return { place: "nowhere", what: "nothing", box: null, key: "" };
    const inside = el.tagName === "IFRAME", own = keyed().find((k) => k.el === el)?.key ?? `${placeOf(el)}|${what(el)}`;
    return { place: inside ? "the device's own page" : placeOf(el), what: what(el), box: rectOf(el), key: own };
  };
  const pixels = async (picture: string, { x, y, w: width, h: height }: Rect) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(picture), (c) => c.charCodeAt(0))])), k = bitmap.width / innerWidth;
    const g = new OffscreenCanvas(Math.ceil(width * k), Math.ceil(height * k)).getContext("2d", { willReadFrequently: true })!;
    g.drawImage(bitmap, -x * k, -y * k);
    bitmap.close();
    return g.getImageData(0, 0, g.canvas.width, g.canvas.height).data;
  };
  const differs: StudioProbe["differs"] = async (a, b, box) => {
    const [one, two] = await Promise.all([pixels(a, box), pixels(b, box)]);
    let count = 0;
    for (let i = 0; i < one.length; i += 4) if (Math.abs(one[i] - two[i]) + Math.abs(one[i + 1] - two[i + 1]) + Math.abs(one[i + 2] - two[i + 2]) > 60) count++;
    return count;
  };
  const textSizes: StudioProbe["textSizes"] = () => {
    const seen = new Map<string, number>();
    for (const scope of scopes()) for (const node of textNodes(scope)) {
      const el = node.parentElement!, key = `${placeOf(el)}|${node.data.trim().replace(/\s+/g, " ")}`;
      if (!el.closest(pictures) && visible(el) && !forReaders(el) && !seen.has(key)) seen.set(key, parseFloat(getComputedStyle(el).fontSize));
    }
    return [...seen];
  };
  const settled: StudioProbe["settled"] = async (limit = 3000) => {
    const end = performance.now() + limit;
    let last = "", same = 0;
    while (performance.now() < end) {
      await frame();
      const device = deviceDoc();
      // (Inside a card something always runs: a song's position, a clock.)
      const moving = [...document.getAnimations(), ...(device?.doc.getAnimations() ?? [])].some((a) => {
        const effect = a.effect as KeyframeEffect | null, target = effect?.target;
        return a.playState === "running" && Number.isFinite(Number(effect?.getComputedTiming().endTime)) && !!target && (target.ownerDocument === document ? !!target.closest(`.phone-studio, ${layers}`) : !target.closest(".grid-stack-item-content *"));
      });
      const drawn = !!device && !document.querySelector(".preview-device[data-loading]") && !device.doc.querySelector("[data-fit-pending]") && !!device.doc.querySelector(".workspace")
        && Math.abs(device.view.innerWidth - parseFloat(device.el.style.width || "0")) < 1.5;
      const now = JSON.stringify([board(), [...document.querySelectorAll(".phone-studio, .phone-studio > *, .preview-device")].map((el) => said(boxOf(el.getBoundingClientRect())))]);
      same = !moving && drawn && now === last ? same + 1 : 0;
      last = now;
      if (same >= 3) return true;
    }
    return false;
  };
  const roll: StudioProbe["roll"] = async (screen) => {
    let more = 0;
    for (const el of document.querySelectorAll<HTMLElement>(".st-left, .st-left *, .st-pages *")) {
      if (el.closest(pictures) || el.scrollHeight <= el.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
      el.scrollTop = screen * Math.max(60, el.clientHeight - 60);
      if (el.closest(".st-left") && el.scrollTop < el.scrollHeight - el.clientHeight - 2) more++;
    }
    await frame(); await frame();
    return more;
  };

  /* ---------- nothing moves ---------- */
  interface Kept { el: Element; key: string; label: string; place: string; from: Box; far: number; to: Box; frames: number }
  let kept: Kept[] = [], watching = 0, frames = 0, ignored: string | undefined, free: string | undefined, whole = false;
  const keyed = () => {
    const count = new Map<string, number>(), at = (part: string) => `.phone-studio ${part}`;
    const parts = document.querySelectorAll([...[".st-top", ".st-left", ".st-stage", ".st-pages", ".st-foot", ".st-tools", `:is(${controls})`, ":is(h2, h3, nav, [role=group], [role=radiogroup])"].map(at), ".phone-studio-dialog > .dialog-header button"].join());
    const device = whole ? [...document.querySelectorAll(".st-stage .preview-device")] : [];
    return [...[...parts].filter((el) => !el.closest(".preview-frame, .st-over") && !(ignored && el.closest(ignored)) && !(free && el.matches(free)) && visible(el)), ...device].map((el) => {
      // (The tools of the chosen card are the same ones for another card; they are called by its name.)
      const base = `${placeOf(el)}|${tagOf(el)}|${el.getAttribute("role") ?? ""}|${el.matches(".st-card") ? "" : nameOf(el).slice(0, 60)}`, n = count.get(base) ?? 0;
      count.set(base, n + 1);
      return { el, key: `${base}|${n}`, box: boxOf(el.getBoundingClientRect()) };
    });
  };
  const away = (a: Box, b: Box) => Math.max(Math.abs(a.l - b.l), Math.abs(a.t - b.t), Math.abs(a.r - b.r), Math.abs(a.b - b.b));
  const watch: StudioProbe["watch"] = (ignore, itself, device = false) => {
    cancelAnimationFrame(watching);
    frames = 0;
    [ignored, free, whole] = [ignore, itself, device];
    kept = keyed().map(({ el, key, box }) => ({ el, key, label: el.matches(".preview-device") ? "the device" : what(el), place: placeOf(el), from: box, far: 0, to: box, frames: 0 }));
    const look = () => {
      frames++;
      for (const k of kept) {
        if (!k.el.isConnected) continue;
        const now = boxOf(k.el.getBoundingClientRect()), d = away(now, k.from);
        // (What is being pressed or hovered may give way by a few px on the spot.)
        if (d > .5 && !(d <= 4 && k.el.matches(":is(:hover, :active), :is(:hover, :active) *"))) { k.frames++; if (d > k.far) { k.far = d; k.to = now; } }
      }
      watching = requestAnimationFrame(look);
    };
    watching = requestAnimationFrame(look);
    return kept.length;
  };
  const moved: StudioProbe["moved"] = () => {
    cancelAnimationFrame(watching);
    const found: Issue[] = [], now = new Map(keyed().map((k) => [k.key, k.box]));
    for (const k of kept) {
      // Drawn anew: it counts when the same control now stands somewhere else, or is gone.
      const end = k.el.isConnected ? boxOf(k.el.getBoundingClientRect()) : now.get(k.key);
      if (!end) { found.push({ problem: "control gone", where: k.place, detail: `${k.label} was at ${said(k.from)}` }); continue; }
      if (away(end, k.from) > .5) found.push({ problem: "moved", where: k.place, detail: `${k.label} from ${said(k.from)} to ${said(end)}` });
      else if (k.far > .5) found.push({ problem: "moved and came back", where: k.place, detail: `${k.label} from ${said(k.from)} to ${said(k.to)} for ${k.frames} of ${frames} frames` });
    }
    kept = [];
    return found;
  };

  /* ---------- how smoothly it runs ---------- */
  let tasks: number[] = [], gap = 0, drawn = 0, before = 0;
  try { new PerformanceObserver((list) => { for (const entry of list.getEntries()) tasks.push(Math.round(entry.duration)); }).observe({ type: "longtask", buffered: true }); } catch { /* not in this browser */ }
  const beat = (now: number) => { if (before) { gap = Math.max(gap, now - before); drawn++; } before = now; requestAnimationFrame(beat); };
  requestAnimationFrame(beat);
  const strain: StudioProbe["strain"] = () => { const now = { tasks, gap: Math.round(gap), frames: drawn }; tasks = []; gap = 0; drawn = 0; return now; };

  w.__studio = { issues, contrast, settled, watch, moved, board, hand, focus, differs, textSizes, roll, strain } satisfies StudioProbe;
}
