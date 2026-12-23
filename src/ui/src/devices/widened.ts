// The own pages whose turned side the update to 0.35 arranged anew (oldStrips.ts), as the studio shows and takes them back.
import type { DeviceLayout, Page } from "../types";

/** The pages the update arranged and nobody changed since: these can go back to how they were. */
export function widenedPages(layout: DeviceLayout | null | undefined): Page[] {
  const before = layout?.widened;
  if (!before || layout.mode !== "custom") return [];
  return (layout.pages ?? []).filter((page) => page.widgets.length > 0 && page.widgets.every((card) => {
    const now = Object.hasOwn(before, card.id) ? before[card.id].to : null;
    return !!now && card.x === now.x && card.y === now.y && card.w === now.w && card.h === now.h;
  }));
}

/** "Rückgängig": the pages get their old landscape places back and keep them; the note about them goes with it. */
export function restoreWidened(layout: DeviceLayout) {
  const before = layout.widened ?? {};
  for (const page of widenedPages(layout)) {
    page.widgets = page.widgets.map((card) => ({ ...card, ...before[card.id].from }));
    delete page.follow;
  }
  delete layout.widened;
}
