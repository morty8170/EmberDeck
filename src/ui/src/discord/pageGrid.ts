// Where the parts of the Discord page stand (DiscordPage.tsx), by the page's size: the channels, the call, and beside it the chat, or the
// mixer with the music and two keys. Sizes in px of the screen. Pure, tested in pageGrid.test.ts.

/** wide: three columns; bar: a long flat screen, the keys a column of their own; tall: a panel or tablet upright, the call above and the
 * channels beside the chat below; long: a narrow panel twice as high, all below each other; low (800 × 480): the channels share their
 * place with the chat, behind a tab; phone: upright, one part at a time behind a tab; across: a phone on its side. */
export type Form = "wide" | "bar" | "tall" | "long" | "low" | "phone" | "across";
/** `text`: the person's text size; larger letters need wider columns. */
export function formOf(width: number, height: number, text = 1): Form {
  const grown = Math.max(1, .4 + .6 * text);
  if (height > width) return width >= 560 * grown ? "tall" : height >= 1300 ? "long" : "phone";
  if (width >= 1200 && width >= 2.5 * height) return "bar";
  if (height < 372) return "across";
  return width >= 900 * grown && height >= 440 ? "wide" : "low";
}
/** Leaving stands in the call's own line instead of beside the microphone's key where the keys have no third place far from it. */
export const leavesInHead = (form: Form) => form === "phone" || form === "across";
/** One part at a time (phone), or the channels share their place with the chat (low). */
export const hasTabs = (form: Form) => form === "phone" || form === "low";

const rest = "minmax(0, 1fr)";
/** The page's grid-template. `tree`: there are channels to show; `side`: there is a third part, "chat" or the mixer ("stack"), whose columns
 * need more width where the letters are larger (`text`). */
export function gridOf(form: Form, { tree, side, text = 1 }: { tree: boolean; side: "chat" | "stack" | null; text?: number }): string {
  /** Rows of parts with their height, and the widths of the columns; a part that is not there leaves its place to the one beside it. */
  const grid = (rows: [parts: string[], height: string][], columns: string[]) => {
    const gone = columns.map((_, i) => rows.some(([parts]) => !tree && parts[i] === "tree" || !side && parts[i] === "side")), only = gone.some(Boolean) && rows.some(([parts]) => parts.every((part, i) => i === 0 || part === parts[0]));
    // (A row that is one part across both columns keeps them together: then the other part below has the whole width.)
    if (only) return `${rows.map(([parts, height]) => `"${parts.find((part) => part === "tree" ? tree : part === "side" ? !!side : true) ?? "call"}" ${height}`).join(" ")} / ${rest}`;
    return `${rows.map(([parts, height]) => `"${parts.filter((_, i) => !gone[i]).join(" ")}" ${height}`).join(" ")} / ${columns.filter((_, i) => !gone[i]).join(" ")}`;
  };
  const keys = "clamp(78px, 14.6%, 132px)", whole = tree || side, large = side === "stack" && text > 1.15;
  switch (form) {
    case "wide": return grid([[["tree", "call", "side"], rest], [["tree", "keys", "side"], keys]], ["clamp(230px, 22%, 350px)", rest, large ? "clamp(390px, 33%, 560px)" : "clamp(290px, 27.5%, 460px)"]);
    case "bar": return grid([[["tree", "call", "keys", "side"], rest]], ["clamp(230px, 15.5%, 320px)", rest, "clamp(160px, 10%, 210px)", side === "chat" ? "clamp(300px, 24%, 480px)" : large ? "clamp(620px, 45%, 900px)" : "clamp(460px, 37%, 760px)"]);
    case "low": return grid([[["tree", "call"], rest], [["tree", "keys"], "clamp(72px, 20%, 92px)"]], ["clamp(240px, 37%, 340px)", rest]);
    case "tall": return whole ? grid([[["call", "call"], rest], [["keys", "keys"], "clamp(88px, 8.8%, 124px)"], [["tree", "side"], "minmax(0, 1.04fr)"]], ["clamp(220px, 37.5%, 380px)", rest]) : `"call" ${rest} "keys" clamp(88px, 8.8%, 124px) / ${rest}`;
    case "long": return `"call" ${rest} "keys" 104px${tree ? ` "tree" minmax(0, .85fr)` : ""}${side ? ` "side" minmax(0, 1.05fr)` : ""} / ${rest}`;
    case "phone": return `"tabs" auto "call" ${rest} "keys" clamp(74px, 11%, 92px) / ${rest}`;
    case "across": return grid([[["tree", "call", "levels"], "auto"], [["tree", "call", "keys"], rest]], ["clamp(190px, 26.5%, 240px)", rest, "clamp(160px, 24%, 210px)"]);
  }
}
