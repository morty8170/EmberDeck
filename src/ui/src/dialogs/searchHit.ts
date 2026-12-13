// A hit of the settings search: find the control by the label the interface shows, scroll to it and mark it for a
// moment. Used by the settings window and by a card's settings when the search led there.

const labelled = "label, h3, h4, .field-label, .toggle-row, .choice-group, legend, strong, span, summary";

/** The element whose text starts with `label` (the search index names labels as the interface shows them). */
export function findLabel(root: ParentNode | null, label: string): HTMLElement | null {
  return [...(root?.querySelectorAll<HTMLElement>(labelled) ?? [])].find((el) => el.textContent?.trim().startsWith(label)) ?? null;
}

/** Scrolls to the control labelled `label` inside `root` and highlights it for 2.2 s; a closed section (<details>)
 * around it opens first. False when nothing carries the label. */
export function highlightLabel(root: ParentNode | null, label: string): boolean {
  const target = findLabel(root, label);
  if (!target) return false;
  const details = target.closest("details");
  if (details && !details.open) details.open = true;
  const box = (target.closest(".field, .toggle-row, .choice-group, section, label") ?? target) as HTMLElement;
  box.scrollIntoView?.({ block: "center", behavior: "smooth" });
  box.classList.add("search-hit");
  window.setTimeout(() => box.classList.remove("search-hit"), 2200);
  return true;
}
