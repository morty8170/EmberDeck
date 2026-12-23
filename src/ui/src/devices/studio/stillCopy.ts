// A still picture is a copy of the elements the phone page drew (stillLab.ts): the card, inside empty copies of everything it
// lies in, so every rule of the phone's stylesheets still finds what it asks for. Nothing in a copy loads, runs, moves or
// takes a tap; it is drawn text and shapes, sharp at any size, not an image.
import { sheetsOf } from "./stillSheets";
import { stillBody, stillRoot, stillRootMark } from "./stillStyles";

export interface Rect { x: number; y: number; width: number; height: number }
export interface Copy {
  /** The copy with its shells: goes into a shadow root that has the phone's styles. */
  tree: HTMLElement;
  /** Size in the device's own CSS px. */
  width: number;
  height: number;
  /** A card's content below its title, in the card's px. */
  body: Rect | null;
  /** The phone's styles for all that is in it, on this screen: the same objects for every copy. */
  sheets: CSSStyleSheet[];
}

/** What never belongs into a picture. The lens of a glass card only bends what lies behind it (GlassSurface.tsx). */
const left = "script,style,link,iframe,object,embed,noscript,.glass-filter,[role=dialog],[role=alertdialog],[role=status],[role=alert],.toast,.toasts";
const parts = "script,style,link,iframe,object,embed,noscript,.glass-filter";

/** What is painted on a canvas is no part of a copy by itself. */
function paint(source: Element, copy: Element) {
  const from = source.getElementsByTagName("canvas"), to = copy.getElementsByTagName("canvas");
  for (let i = 0; i < from.length; i++) try { to[i].getContext("2d")?.drawImage(from[i], 0, 0); } catch { /* an empty or foreign canvas stays empty */ }
}
/** One more copy of a finished picture, for a place that shows it. */
export function copyAgain(tree: HTMLElement): HTMLElement {
  const copy = tree.cloneNode(true) as HTMLElement;
  paint(tree, copy);
  return copy;
}
/** Makes `now` what `next` is and touches only what differs: a photo or a cover in it stays the loaded one. */
export function renewCopy(now: Element, next: Element) {
  for (const name of now.getAttributeNames()) if (!next.hasAttribute(name)) now.removeAttribute(name);
  for (const { name, value } of next.attributes) if (now.getAttribute(name) !== value) now.setAttribute(name, value);
  const before = [...now.childNodes], after = [...next.childNodes];
  after.forEach((child, i) => {
    const old = before[i];
    if (!old) now.append(child);
    else if (child instanceof Element && old instanceof Element && old.localName === child.localName && child.localName !== "canvas") renewCopy(old, child);
    else if (child instanceof Text && old instanceof Text) { if (old.data !== child.data) old.data = child.data; }
    else old.replaceWith(child);
  });
  for (const rest of before.slice(after.length)) rest.remove();
}

function quiet(element: Element) {
  for (const name of element.getAttributeNames()) if (name.startsWith("on") || name === "autofocus" || name === "tabindex" || name === "contenteditable") element.removeAttribute(name);
}
/** A deep copy for `into`, without what `without` names. A canvas keeps what is painted on it. */
function deep(source: Element, into: Document, without: string): HTMLElement {
  const copy = into.importNode(source, true) as HTMLElement;
  paint(source, copy);
  for (const dead of copy.querySelectorAll(without)) dead.remove();
  quiet(copy);
  for (const element of copy.getElementsByTagName("*")) quiet(element);
  return copy;
}
/** An empty copy of one element: its name, classes and own styles. */
function shell(source: Element, into: Document): HTMLElement {
  const name = source.localName, copy = name === "html" || name === "body" ? into.createElement(name === "html" ? stillRoot : stillBody) : into.importNode(source, false) as HTMLElement;
  if (name === "html" || name === "body") for (const { name: attribute, value } of source.attributes) copy.setAttribute(attribute, value);
  if (name === "html") copy.setAttribute(stillRootMark, "");
  quiet(copy);
  return copy;
}
const px = (value: string) => Number.parseFloat(value) || 0;
/** Keeps the size its content had, for everything measured by it (percentages, container queries), and nothing else. */
function hold(copy: HTMLElement, source: Element, view: Window) {
  const style = view.getComputedStyle(source);
  const width = source.clientWidth - px(style.paddingLeft) - px(style.paddingRight), height = source.clientHeight - px(style.paddingTop) - px(style.paddingBottom);
  copy.style.cssText += `;position:absolute;inset:0 auto auto 0;box-sizing:content-box;width:${width}px;height:${height}px;min-width:0;min-height:0;max-width:none;max-height:none;`
    + "margin:0;padding:0;border:0;transform:none;translate:none;scale:none;rotate:none;overflow:visible;background:none;box-shadow:none;filter:none;opacity:1;clip-path:none;mask:none;visibility:visible";
}

/** One card of the page (`.grid-stack-item-content`). */
export function copyCard(card: HTMLElement, into: Document): Copy {
  const view = card.ownerDocument.defaultView!, item = card.parentElement!;
  const box = card.getBoundingClientRect(), around = item.getBoundingClientRect(), body = card.querySelector(".widget-body")?.getBoundingClientRect();
  let tree = shell(item, into);
  tree.append(deep(card, into, parts));
  // Its place among the others ends here: the card itself stands at the corner of the picture.
  tree.style.cssText += `;position:absolute;inset:0 auto auto 0;margin:0;transform:none;width:${around.width}px;height:${around.height}px;left:${around.left - box.left}px;top:${around.top - box.top}px`;
  for (let up = item.parentElement; up; up = up.parentElement) {
    const outer = shell(up, into);
    hold(outer, up, view);
    outer.append(tree);
    tree = outer;
  }
  return { tree, width: box.width, height: box.height, body: body ? { x: body.left - box.left, y: body.top - box.top, width: body.width, height: body.height } : null, sheets: sheetsOf(card.ownerDocument) };
}

/** The whole screen as it stands: the page with its background, without what lies over it for a moment. */
export function copyScreen(page: Document, into: Document): Copy {
  const view = page.defaultView!, width = view.innerWidth, height = view.innerHeight;
  const tree = shell(page.documentElement, into), body = shell(page.body, into);
  for (const copy of [tree, body]) copy.style.cssText += `;display:block;position:absolute;inset:0 auto auto 0;margin:0;width:${width}px;height:${height}px;overflow:hidden`;
  for (const child of page.body.children) if (!child.matches(left)) body.append(deep(child, into, left));
  tree.append(body);
  return { tree, width, height, body: null, sheets: sheetsOf(page) };
}
