// Modal layers (every Dialog, and with it the guide pages) register here. Only the layer on top answers Escape and
// keeps Tab inside itself. Until 0.26 a dialog looked for the last ".dialog" element in the page, so a modal layer
// without that class (the guide page) was passed over: Tab and Escape went to the settings hidden behind it.

const layers: HTMLElement[] = [];

/** Something else takes the window (the tour goes on or ends): a layer beside a card, which no other code can close, closes. */
export const leaveLayersEvent = "emberdeck:leave-layers";

/** Registers a modal layer by its root element; returns the function that removes it again. */
export function registerOverlay(element: HTMLElement): () => void {
  layers.push(element);
  return () => {
    const index = layers.indexOf(element);
    if (index >= 0) layers.splice(index, 1);
  };
}

/** Stacking level of a layer: the z-index of its fixed frame (the backdrop), 0 without one. */
function level(element: HTMLElement): number {
  for (let node: HTMLElement | null = element; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.position === "fixed") return Number.parseInt(style.zIndex, 10) || 0;
  }
  return 0;
}

/** The layer on top: the highest level; among equal levels the one later in the page (it is painted last). */
export function topOverlay(): HTMLElement | null {
  let top: HTMLElement | null = null;
  let topLevel = 0;
  for (const element of layers) {
    if (!element.isConnected) continue;
    const z = level(element);
    if (!top || z > topLevel || (z === topLevel && top.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)) {
      top = element;
      topLevel = z;
    }
  }
  return top;
}

/** Whether a layer lies over this fixed one (a menu over the tour's shade). */
export const layerAbove = (element: HTMLElement | null) => { const top = topOverlay(); return !!element && !!top && level(top) > level(element); };
export const isTopOverlay = (element: HTMLElement | null) => !!element && topOverlay() === element;

const candidates = 'a[href],area[href],button,input:not([type="hidden"]),select,textarea,summary,iframe,[contenteditable="true"],[tabindex],[role="switch"],[role="radio"]';
const native = 'a[href],area[href],button,input,select,textarea,summary,iframe,[contenteditable="true"]';

/** Elements inside `root` that Tab reaches, in page order: links, disclosure summaries, switches and radios included;
 *  disabled, negative tabindex (the other radios of a group), inert and hidden ones left out. */
export function tabbable(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(candidates)].filter((element) => {
    if ((element as HTMLButtonElement).disabled || element.closest("[inert]")) return false;
    const index = element.getAttribute("tabindex");
    // A role alone makes nothing focusable: without tabindex only elements that take focus by themselves count.
    if (index !== null ? Number(index) < 0 : !element.matches(native)) return false;
    // Inside a closed <details> only its summary is shown.
    const closed = element.closest("details:not([open])");
    if (closed && element.closest("summary")?.parentElement !== closed) return false;
    // Not rendered (display: none): no layout box, so no offset parent.
    return element.offsetParent !== null;
  });
}

/** Tab inside the layer on top: from the last stop back to the first, with Shift the other way round. Focus left outside
 *  the layer (e.g. in the dialog below) comes back in with the next Tab. Call it only for the layer on top. */
export function keepTabInside(root: HTMLElement, event: KeyboardEvent) {
  const items = tabbable(root);
  if (!items.length) {
    event.preventDefault();
    return;
  }
  const first = items[0], last = items.at(-1)!;
  const active = document.activeElement;
  const outside = active === root || !root.contains(active);
  if (event.shiftKey && (active === first || outside)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || outside)) {
    event.preventDefault();
    first.focus();
  }
}
