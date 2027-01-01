// How an agent's card on the PC shares its room (AgentCard.tsx, agentCard.css), the same on the Development page and at every size
// of the card on a dashboard: the task large, what the agent does, its limits, in this order of importance; a request that waits
// comes before everything else. On a wide card the limits stand beside the task, else below it. A larger card never shows less, and
// nothing is cut: a part stands there whole or not at all, only a title or a command ends after its lines. Sizes in CSS px at the
// normal text size. Pure: no page (cardPlan.test.ts).

export interface CardTexts {
  title: string;
  /** Below the title: the project and since when, or what ended last. */
  sub: string;
  /** What it does right now; with a plan the step it is at, `step` where that is in the plan. */
  doing: string; step: string;
  said: string;
  /** What it asks for; `code` empty: nothing to quote. */
  ask: { question: string; code: string } | null;
  /** The buttons, the first one is the most important; none: "". */
  buttons: readonly string[];
  /** The page's buttons and the one of a request come before the limits, that of a small card after them. */
  first: boolean;
  /** Limit windows, 0: `missing` says why there are none. */
  windows: number; missing: string;
  /** The longest reset time and the longest warning of the windows; empty: none. */
  reset: string; warn: string;
  /** When old values were read ("Stand 14:05"), else empty. */
  age: string;
}
/** The card's content box; `finger`: the least height of a button (44 px of the screen). */
export interface CardRoom { width: number; height: number; finger: number }
export interface CardPlan {
  /** "side": the limits beside the task. "line": one line for everything. */
  look: "stack" | "side" | "line";
  /** The agent's name with its state below and its sign in a tile, or all in one line. */
  tall: boolean;
  /** Letters. */
  name: number; title: number; doing: number; text: number; small: number; value: number;
  bar: number; button: number; gap: number; near: number; side: number;
  /** Lines of each part, 0: no room. */
  lines: number; sub: number; step: number; does: number; said: number; question: number; code: number;
  /** How many of the buttons. */
  buttons: number;
  /** Of every limit: 0 nothing, 1 its value and bar, 2 the reset time too, 3 the warning too. */
  limits: 0 | 1 | 2 | 3;
  /** When old values were read has a line. */
  age: number;
}
type Measure = (text: string) => number;

/** Heights of a line against its letters, as in agentCard.css; the space between two limits below the task and beside it; the sign in the
 * agent's line. */
export const LINE = { title: 1.16, text: 1.36, head: 1.25, code: 1.45 }, between = 24, beside = 44, codePad = 20, tile = 46, sign = 20, segment = 10;
const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(high, value));

/** Lines a text takes in `room` em, broken between words; a word wider than that breaks inside. */
export function linesOf(text: string, room: number, em: Measure): number {
  if (!text) return 0;
  let lines = 1, used = 0;
  for (const word of text.trim().split(/\s+/)) {
    const width = em(word), next = used ? used + .27 + width : width;
    if (next <= room) { used = next; continue; }
    if (used) lines++;
    lines += Math.max(0, Math.ceil(width / room) - 1);
    used = width > room ? width % room || room : width;
  }
  return lines;
}

function arrange({ width, height, finger }: CardRoom, texts: CardTexts, em: Measure, side: boolean, tall: boolean, share: number): { plan: CardPlan; shown: number } {
  const unit = Math.max(1, finger / 44), size = (least: number, value: number, most: number) => clamp(least * unit, value * unit, most * unit), much = (least: number, value: number, most: number) => size(least, value * share, most);
  const aside = side ? clamp(150, .26 * width, 340) : width, column = side ? width - aside - beside : width;
  const gap = clamp(4, .04 * height, 18), near = clamp(2, .016 * height, 7);
  const title = much(15, Math.min(side ? 10 + .1 * height : 11 + .041 * height, .055 * column + 5), 66), doing = much(14, side ? .4 * title + 4 : .5 * title + 5, 27), text = much(13, .82 * doing, 21);
  const small = size(12, 9.6 + .014 * height, 17), name = size(14, 12 + .022 * height, 23), button = Math.max(finger, Math.min(56, 44 + .022 * height) * unit);
  const value = side ? much(17, .083 * height, 46) : much(16, 1.25 * small, 26), bar = side ? clamp(5, .025 * height, 12) : clamp(5, .4 * small, 8);
  const plan: CardPlan = { look: side ? "side" : "stack", tall, name, title, doing, text, small, value, bar, button, gap, near, side: aside, lines: 0, sub: 0, step: 0, does: 0, said: 0, question: 0, code: 0, buttons: 0, limits: 0, age: 0 };
  const head = tall ? Math.max(tile, name * LINE.head + .78 * name * LINE.text) : Math.max(sign, name * LINE.head);

  // How many buttons have room beside each other (padding and a sign included); the first one always, on a line of its own.
  let row = 0;
  const fits = texts.buttons.filter((label, i) => { row += em(label) * 16 * unit + 62 + (i ? 10 : 0); return i === 0 || row <= column; }).length;
  const block = (aside - between * (side ? 0 : Math.max(0, texts.windows - 1))) / (side ? 1 : Math.max(1, texts.windows)), print = LINE.text * small;
  const line = (words: string) => (words ? near + print * linesOf(words, block / small, em) : 0);
  const worth = texts.windows ? Math.max(value * 1.15, print) + near + bar : texts.missing ? print * linesOf(texts.missing, aside / small, em) : 0;
  const many = side ? Math.max(1, texts.windows) : 1, apart = side ? 1.4 * gap : 0, limitsHigh = (one: number) => many * one + (many - 1) * apart;

  let left = height - head;
  /** Takes `px` where there is room for it. */
  const take = (px: number) => { if (px > left + .01) return false; left -= px; return true; };
  const need = linesOf(texts.title, column / title, em), most = height < 150 ? 1 : height < 300 && !side ? 2 : 3;
  const parts: Record<string, () => boolean> = {
    title: () => take(gap + LINE.title * title) && !!(plan.lines = 1),
    // Further lines of the title, one after the other.
    lines: () => { while (plan.lines < Math.min(need, most) && take(LINE.title * title)) plan.lines++; return plan.lines >= Math.min(need, most); },
    doing: () => !texts.doing || (take(gap + LINE.text * doing) && !!(plan.does = 1)),
    sub: () => !texts.sub || (take(near + LINE.text * text) && !!(plan.sub = 1)),
    step: () => !texts.step || (take(near + LINE.text * small + segment + near) && !!(plan.step = 1)),
    said: () => { if (!texts.said) return true; const lines = linesOf(texts.said, column / text, em); for (let n = Math.min(lines, 3); n >= Math.min(lines, 1); n--) if ((n === lines || n > 1) && take(near + LINE.text * text * n)) return !!(plan.said = n); return false; },
    buttons: () => !texts.buttons.length || (take(gap + button) && !!(plan.buttons = fits)),
    question: () => !texts.ask || (take(gap + LINE.text * doing) && !!(plan.question = 1)),
    code: () => !texts.ask?.code || (take(near + codePad + LINE.code * text) && !!(plan.code = 1)),
    more: () => { const lines = texts.ask?.code ? Math.min(3, linesOf(texts.ask.code, (column - 32) / text, em)) : 0; while (plan.code && plan.code < lines && take(LINE.code * text)) plan.code++; return plan.code >= lines; },
    limits: () => side || !worth || (take(2 * gap + worth) && !!(plan.limits = 1)),
    reset: () => side || !texts.windows || (plan.limits === 1 && take(line(texts.reset)) && !!(plan.limits = 2)),
    age: () => side || !texts.age || !texts.windows || (take(near + print) && !!(plan.age = 1)),
    warn: () => side || !texts.warn || (plan.limits === 2 && take(line(texts.warn)) && !!(plan.limits = 3)),
  };
  const order = texts.ask ? ["buttons", "code", "title", "question", "limits", "lines", "more", "reset", "sub", "age", "warn"]
    : texts.first ? ["title", "buttons", "doing", "limits", "sub", "lines", "reset", "step", "age", "warn", "said"] : ["title", "doing", "limits", "buttons", "lines", "sub", "reset", "step", "age", "warn", "said"];
  let shown = 0;
  // One after the other; the first without room ends it.
  for (const part of order) { if (!parts[part]()) break; shown++; }
  // A title that is whole is worth smaller letters.
  if (plan.lines >= need) shown += .4;
  if (!plan.lines && !plan.buttons) return { plan: { ...plan, look: "line" }, shown: 0 };
  if (side) {
    const aged = texts.age && texts.windows ? near + print : 0, free = height - (tall ? 0 : head) - aged;
    for (const words of [worth, line(texts.reset), line(texts.warn)].map((_, i, all) => all.slice(0, i + 1).reduce((sum, one) => sum + one, 0))) { if (!worth || limitsHigh(words) > free) break; plan.limits++; }
    if (!texts.warn && plan.limits === 3) plan.limits = 2;
    if (aged && plan.limits) plan.age = 1;
    shown += .1 * plan.limits;
  }
  return { plan, shown };
}

export function cardPlan(room: CardRoom, texts: CardTexts, measure: Measure): CardPlan {
  const { width, height } = room, known = new Map<string, number>();
  if (!width || !height) return cardPlan({ ...room, width: 566, height: 365 }, texts, measure);
  /** Every word is measured once, however many sizes are tried. */
  const em: Measure = (text) => { let wide = known.get(text); if (wide === undefined) known.set(text, wide = measure(text)); return wide; };
  // In letters a little smaller, or with the agent's name in one line, where that shows more.
  const most = (side: boolean) => {
    let best: ReturnType<typeof arrange> | undefined;
    for (const tall of height >= 150 && width >= 250 ? [true, false] : [false]) for (let share = 1; share > .5; share -= .04) {
      const next = arrange(room, texts, em, side, tall, share);
      if (!best || next.shown > best.shown + .35) best = next;
    }
    return best!;
  };
  const side = (texts.windows > 0 || texts.missing) && width >= 600 && width >= 2 * height ? most(true) : null;
  return (side && side.plan.look !== "line" && side.plan.limits > 0 ? side : most(false)).plan;
}
