// The Codex or Claude card on the PC (Agents.tsx, design/panelCards.css): how much of the session and of its usage limits
// has room and how large it is, one below the other or, on a long flat card, beside each other. The session's title and the
// limits come first, then the reset times and the forecast, what the session does, and its latest answer. Sizes in CSS px
// at the normal text size. Pure: no page, tested in agentPlan.test.ts.

export interface AgentTexts {
  title: string;
  /** The session says what it does now. */
  step: boolean;
  /** What stands in place of an answer; it shows whole or not at all. */
  hint?: string;
  /** Limit windows, 0: `missing` says why there are none. */
  windows: number; missing: string;
  /** The longest reset time and the longest forecast of the windows; empty: none. */
  reset: string; forecast: string;
}
/** The card's content box; `finger`: the least height of a button (44 px of the screen). */
export interface AgentRoom { width: number; height: number; finger: number }
export interface AgentPlan {
  /** "flat": no room for a title above the button, which stands beside the status; on a wide card the title between them. */
  look: "stack" | "row" | "flat";
  /** Letters of the status, the title (`lines`: at most so many, 0: no room), the answer and the small print. */
  status: number; title: number; lines: number; text: number; small: number;
  label: boolean; step: boolean; output: boolean;
  /** Of every limit: 0 nothing, 1 its value and bar, 2 the reset time too, 3 the forecast too. */
  limits: 0 | 1 | 2 | 3;
  value: number; meter: number; button: number;
  /** Between the parts, and between the lines of one. */
  gap: number; near: number;
  /** Width of the limits beside the session. */
  side: number;
}
/** The width of a text in em (textWidth.ts). */
type Measure = (text: string) => number;

/** Heights of a line against its letters, as in design/panelCards.css; the space between two limits and beside the session. */
const HEAD = 1.3, TITLE = 1.2, PRINT = 1.25, TEXT = 1.5, blocks = 18, beside = 32;
const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(high, value));

/** Lines a text takes in `room` em, broken between words. */
function linesOf(text: string, room: number, em: Measure): number {
  let lines = 1, used = 0;
  for (const word of text.trim().split(/\s+/)) {
    const width = em(word), next = used ? used + .28 + width : width;
    if (used && next > room) { lines++; used = width; } else used = next;
  }
  return lines;
}

/** Takes parts in their order as long as they have room; the first one without ends it. */
function shelf(free: number) {
  let count = 0;
  return { take: (px: number) => { free = px > free ? -1 : free - px; if (free >= 0) count++; return free >= 0; }, count: () => count };
}

/** The parts one below the other or in a `row`, with the title and the values at `share` of their size, and how much shows. */
function arrange({ width, height, finger }: AgentRoom, texts: AgentTexts, em: Measure, row: boolean, share: number): { plan: AgentPlan; shown: number } {
  // The letters of a flat card follow its height more closely: its parts stand beside each other.
  const { windows } = texts, high = row ? 1.55 * height : height, unit = Math.max(1, finger / 44);
  const size = (least: number, base: number, rise: number, most: number) => clamp(least * unit, base + rise * high, most * unit);
  const status = size(13, 10, .02, 20), text = size(13, 9.5, .018, 20), meter = size(6, 2, .022, 14);
  const button = Math.max(finger, size(44, 36, .036, 56)), gap = clamp(4, 1 + .025 * height, 14), near = clamp(2, .013 * height, 7);
  const side = row ? Math.min(.46 * width, windows * 340) : width, column = row ? width - side - beside : width;
  const block = (side - blocks * (windows - 1)) / Math.max(1, windows), most = block / (12 * unit);
  // The small print grows only as long as a reset time or a forecast stays in one line.
  const small = Math.min(size(12, 8.5, .018, 20), ...[texts.reset, texts.forecast].map(em).filter((wide) => windows && wide > 0 && wide <= most).map((wide) => block / wide));
  const value = Math.max(24, share * Math.min(row ? 10 + .25 * height : 8 + .12 * height, 96, block / 2.6));
  const letters = (rise: number, most: number) => Math.max(15 * unit, share * size(16, 12, rise, most));
  const print = (words: string, room: number) => words ? PRINT * small * linesOf(words, room / small, em) : 0;

  // The limits below the session need a line above them; the title is as large as they leave it.
  const least = windows ? PRINT * small + value + meter + 2 * near : print(texts.missing, width), rule = row ? 0 : 2 * gap + 1 + least;
  const session = height - HEAD * status - button - 2 * gap, limited = row || TITLE * letters(.045, 40) + rule <= session;
  const title = limited ? letters(.045, 40) : letters(.055, 24), free = session - (limited ? rule : 0), needed = linesOf(texts.title, column / title, em);
  const lines = Math.min(needed, height < 300 ? 2 : 3, Math.floor(free / (TITLE * title) + .01));
  const plan: AgentPlan = { look: row ? "row" : "stack", status, title, lines, text, small, label: false, step: false, output: false, limits: 0, value, meter, button, gap, near, side };
  if (lines < 1) return { plan: { ...plan, look: "flat", lines: width >= 460 ? 2 : 0 }, shown: 0 };
  // One that is too long says more in two lines than in one of larger letters.
  const whole = needed <= lines ? 1 : lines > 1 ? .5 : 0;
  if (!limited) return { plan, shown: whole };

  // Its further lines come before everything else, then one part after the other.
  const parts = shelf(needed <= lines || lines >= (height < 300 ? 2 : 3) ? free - TITLE * title * lines : -1), aside = row ? shelf(height - least) : parts;
  const line = (words: string) => !words || aside.take(near + print(words, block));
  const reset = windows > 0 && line(texts.reset), forecast = reset && line(texts.forecast);
  // An answer beside the limits needs a column wide enough to be read; a caption above the title is for wide ones only.
  const wide = column >= 380, step = texts.step && parts.take(near + HEAD * text), output = (!row || wide) && parts.take(near + TEXT * text * linesOf(texts.hint ?? "", column / text, em)), label = wide && parts.take(near + HEAD * small);
  return { plan: { ...plan, limits: forecast ? 3 : reset ? 2 : 1, step, output, label }, shown: 1 + whole + parts.count() + (row ? aside.count() : 0) };
}

export function agentPlan(room: AgentRoom, texts: AgentTexts, measure: Measure): AgentPlan {
  const { width, height } = room, known = new Map<string, number>();
  if (!width || !height) return agentPlan({ ...room, width: 460, height: 236 }, texts, measure);
  /** Every word is measured once, however many sizes are tried. */
  const em: Measure = (text) => { let wide = known.get(text); if (wide === undefined) known.set(text, wide = measure(text)); return wide; };
  // In letters a little smaller where that shows more, smaller still for the words of limits below the session.
  const most = (row: boolean) => {
    let best = arrange(room, texts, em, row, 1);
    for (let share = .98; share >= .66; share -= .02) {
      const next = arrange(room, texts, em, row, share), least = row ? .83 : next.plan.limits > best.plan.limits ? .65 : next.plan.output && !best.plan.output ? .79 : .83;
      if (next.shown > best.shown && share > least) best = next;
    }
    return best;
  };
  const stack = most(false), row = texts.windows > 0 && width >= 560 && width >= 2.6 * height ? most(true) : null;
  const plan = row && (width >= 3.2 * height || Math.floor(row.shown) > Math.floor(stack.shown)) ? row.plan : stack.plan;
  // A title that just misses its only line takes letters as small as that needs.
  const one = ((plan.look === "row" ? width - plan.side - beside : width) - 1) / em(texts.title);
  return plan.lines === 1 && one < plan.title && one >= 14 * Math.max(1, room.finger / 44) ? { ...plan, title: one } : plan;
}
