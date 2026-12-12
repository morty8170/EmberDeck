// Checks for the app shell and the dialogs (layout.showcase.ts): touch targets under 44 CSS px and text under WCAG AA
// (4.5:1, large text 3:1) on a plain background. Glass, pictures and gradients cannot be judged from the styles and
// are left out (not reported as passing either). Widgets have their own rules in layout.showcase.ts.
// Runs inside the page through page.evaluate: the function must stay self-contained (no imports, no outer variables).

export type ShellIssue = { problem: "small touch target" | "low contrast"; detail: string };

/** Issues inside the last element matching `scope` (the topmost dialog when several are open). */
export function shellIssues(scope: string): ShellIssue[] {
  const root = [...document.querySelectorAll(scope)].at(-1);
  if (!root) return [];
  const issues: ShellIssue[] = [];
  const inScrollPane = (el: Element) => !!el.closest(".settings-pane, .dialog-content");
  const shown = (el: Element) => {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (!r.width || !r.height || s.visibility === "hidden" || s.display === "none" || Number(s.opacity) < .05) return false;
    // Inside a scrolling dialog everything counts (it is scrolled to); elsewhere only what is on screen.
    return inScrollPane(el) || (r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth);
  };
  const name = (el: Element) => (el.getAttribute("aria-label") || el.textContent || el.className.toString()).trim().replace(/\s+/g, " ").slice(0, 40);
  const outsideWidgets = (el: Element) => !el.closest(".grid-stack-item, .mode-card, .setup-preview, .widget-preview");

  for (const el of root.querySelectorAll("button, a[href], input, select, textarea, [role=button], [role=switch], summary")) {
    if (!shown(el) || !outsideWidgets(el)) continue;
    const r = el.getBoundingClientRect();
    // A switch inside its labelled row is tapped on the whole row.
    const row = el.closest("label");
    const box = row && el.matches("input[type=checkbox], [role=switch]") ? row.getBoundingClientRect() : r;
    let small = (el as HTMLInputElement).type === "range" ? box.height < 30 : Math.min(box.width, box.height) < 44;
    // A larger touch area than the drawn element (the page dots' ::before) counts: measured from the centre outwards.
    if (small && (el as HTMLInputElement).type !== "range") {
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const hits = (x: number, y: number) => { const hit = document.elementFromPoint(x, y); return !!hit && (hit === el || el.contains(hit)); };
      const reach = (dx: number, dy: number) => { let d = 0; while (d < 40 && hits(cx + dx * (d + 1), cy + dy * (d + 1))) d++; return d; };
      small = Math.min(reach(-1, 0) + reach(1, 0) + 1, reach(0, -1) + reach(0, 1) + 1) < 44;
    }
    if (small) issues.push({ problem: "small touch target", detail: `${name(el)} ${Math.round(r.width)}x${Math.round(r.height)}` });
  }

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  const rgba = (css: string) => { g.clearRect(0, 0, 1, 1); g.fillStyle = "rgba(0,0,0,0)"; g.fillStyle = css; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (top: number[], under: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const lum = (c: number[]) => { const f = (v: number) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  for (const el of root.querySelectorAll<HTMLElement>("*")) {
    if (!shown(el) || !outsideWidgets(el) || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
    const layers: number[][] = [];
    let plain = true;
    for (let e: Element | null = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.backgroundImage !== "none" || s.backdropFilter !== "none" || Number(s.opacity) < 1) { plain = false; break; }
      const bg = rgba(s.backgroundColor);
      if (bg[3] > 0) { layers.push(bg); if (bg[3] >= .999) break; }
    }
    if (!plain || !layers.length || layers.at(-1)![3] < .999) continue;
    let bg = layers.pop()!;
    for (const layer of layers.reverse()) bg = over(layer, bg);
    const s = getComputedStyle(el);
    const fg = over(rgba(s.color), bg);
    const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
    const ratio = (hi + .05) / (lo + .05);
    const size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) issues.push({ problem: "low contrast", detail: `${ratio.toFixed(2)}:1 ${Math.round(size)}px "${(el.textContent ?? "").trim().slice(0, 30)}"` });
  }
  return issues;
}
