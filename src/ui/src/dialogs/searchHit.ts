// A hit of the settings search: find the control by the label the interface shows, scroll to it and mark it for a
// moment. Used by the settings window and by a card's settings when the search led there.

const labelled = "label, h3, h4, .field-label, .toggle-row, .choice-group, legend, strong, span, summary";

/** The element with the text `label`, else the first one whose text starts with it (the search index names labels as the
 * interface shows them; "Firewall-Freigabe" is not the row "Firewall-Freigabe für VPN" that may stand before it). */
export function findLabel(root: ParentNode | null, label: string): HTMLElement | null {
  const all = [...(root?.querySelectorAll<HTMLElement>(labelled) ?? [])];
  return all.find((el) => el.textContent?.trim() === label) ?? all.find((el) => el.textContent?.trim().startsWith(label)) ?? null;
}

/** Opens every closed part (<details>) an element lies in, itself included: a part may lie in another one. */
export function openAround(element: Element) {
  for (let part = element.closest("details"); part; part = part.parentElement?.closest("details") ?? null) part.open = true;
}

/** Scrolls to the control labelled `label` inside `root` and highlights it for 2.2 s; closed parts around it open first.
 * False when nothing carries the label. */
export function highlightLabel(root: ParentNode | null, label: string): boolean {
  const target = findLabel(root, label);
  if (!target) return false;
  openAround(target);
  const box = (target.closest(".field, .toggle-row, .choice-group, summary, section, label") ?? target) as HTMLElement;
  box.scrollIntoView?.({ block: "center", behavior: "smooth" });
  for (const old of document.querySelectorAll(".search-hit")) old.classList.remove("search-hit");
  box.classList.add("search-hit");
  window.setTimeout(() => box.classList.remove("search-hit"), 2200);
  return true;
}
