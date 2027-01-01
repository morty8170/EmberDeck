// A media card takes a breath of its cover's tone. The tone belongs on the whole card with its title row, which lies around the
// player: written on the card's own element (disc.css draws it).
import { useLayoutEffect, type RefObject } from "react";
import type { CoverLook } from "./coverTones";

export function useCardTint(inside: RefObject<HTMLElement | null>, { ground }: CoverLook) {
  useLayoutEffect(() => {
    const card = inside.current?.closest<HTMLElement>(".widget");
    if (!card || !ground) return;
    card.style.setProperty("--cover-tint", ground);
    card.dataset.coverTint = "";
    return () => { card.style.removeProperty("--cover-tint"); delete card.dataset.coverTint; };
  }, [inside, ground]);
}
