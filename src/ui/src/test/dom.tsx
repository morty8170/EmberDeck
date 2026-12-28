// Component tests (happy-dom): render into the document and find controls the way a person or a screen reader does,
// by role and accessible name (aria-labelledby, aria-label, the label around a field, else the text), not by CSS classes. Dialogs render
// into document.body through a portal, so queries look at the whole document unless a scope is given.
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { partsLoading } from "../lazyPart";
import { forgetOpenGroup } from "../devices/studio/settings/openGroup";
import { forgetSettingsPlace } from "../dialogs/settingsPlace";
import { forgetWeather } from "../keptWeather";
import { forgetSeats } from "../widgets/mixerChannels";
import { forgetReadings } from "../widgets/recentReadings";

let root: Root | null = null;
let host: HTMLDivElement | null = null;

/** StrictMode as in the dev build: effects run, clean up and run again, so a missing clean-up shows up. `detached`
 *  renders outside the document (e.g. frames, which happy-dom would otherwise try to load and report as an error). */
export async function render(node: ReactNode, { strict = true, detached = false }: { strict?: boolean; detached?: boolean } = {}) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (!root) {
    host = document.createElement("div");
    if (!detached) document.body.append(host);
    root = createRoot(host);
  }
  const current = root;
  await act(async () => { current.render(strict ? <StrictMode>{node}</StrictMode> : node); });
  await settle();
  return host!;
}
export function cleanup() {
  const current = root;
  if (current) act(() => current.unmount());
  host?.remove();
  root = null;
  host = null;
  document.body.replaceChildren();
  // The settings window remembers where it was left for the app session, a device's settings which group is open, a graph its
  // last readings for a moment, a device's page the last weather, a mixer who sat where; each test starts without that.
  forgetSettingsPlace();
  forgetOpenGroup();
  forgetReadings();
  forgetWeather();
  forgetSeats();
}
/** Lets parts that load when first needed arrive (lazyPart.tsx), then resolved promises (host answers) reach React. */
export async function settle() {
  for (let loads = partsLoading(); loads; loads = partsLoading()) await act(async () => { await loads; });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

const implicit: Record<string, string> = {
  button: "button",
  textbox: 'input:not([type]),input[type="text"],input[type="search"],textarea',
  heading: "h1,h2,h3,h4,h5,h6",
  checkbox: 'input[type="checkbox"]',
  img: "img",
};
const clean = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();
export function nameOf(element: Element) {
  // aria-labelledby comes first, as for a screen reader (dialogs name themselves by their title this way).
  const labelledBy = element.getAttribute("aria-labelledby");
  if (labelledBy) return clean(labelledBy.split(/\s+/).map((id) => element.ownerDocument.getElementById(id)?.textContent ?? "").join(" "));
  const label = element.getAttribute("aria-label");
  if (label !== null) return clean(label);
  if (element.matches("input,textarea,select")) return clean(element.closest("label")?.textContent);
  return clean(element.textContent);
}
export function allByRole(role: string, scope: ParentNode = document.body): HTMLElement[] {
  const selector = [`[role="${role}"]`, implicit[role]].filter(Boolean).join(",");
  return [...scope.querySelectorAll<HTMLElement>(selector)].filter((element) => {
    const own = element.getAttribute("role");
    return !own || own === role;
  });
}
const matches = (name: string, wanted: string | RegExp) => typeof wanted === "string" ? name === wanted : wanted.test(name);
export function queryByRole(role: string, name?: string | RegExp, scope: ParentNode = document.body): HTMLElement | null {
  return allByRole(role, scope).find((element) => name === undefined || matches(nameOf(element), name)) ?? null;
}
export function getByRole(role: string, name?: string | RegExp, scope: ParentNode = document.body): HTMLElement {
  const found = queryByRole(role, name, scope);
  if (!found) throw new Error(`No ${role}${name === undefined ? "" : ` named ${String(name)}`}. Present: ${allByRole(role, scope).map(nameOf).join(" | ")}`);
  return found;
}

export async function click(element: Element) { await act(async () => { (element as HTMLElement).click(); }); await settle(); }
/** A finger's tap; `meanwhile` happens while it is down. */
export async function fingerTap(element: Element, meanwhile?: () => unknown) {
  const pointer = (type: string) => act(async () => { element.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 8, isPrimary: true, pointerType: "touch", button: 0 })); });
  await pointer("pointerdown");
  await meanwhile?.();
  await pointer("pointerup");
  await act(async () => { element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); });
  await settle();
}
export async function key(element: Element, value: string) {
  await act(async () => { element.dispatchEvent(new KeyboardEvent("keydown", { key: value, bubbles: true, cancelable: true })); });
}
/** Types into a field as React sees it (the value changes, then an input event). */
export async function type(element: Element, value: string) {
  const field = element as HTMLInputElement | HTMLTextAreaElement;
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")!.set!;
  await act(async () => {
    setter.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
export async function focus(element: Element) { await act(async () => { (element as HTMLElement).focus(); }); }
export async function blur(element: Element) { await act(async () => { (element as HTMLElement).blur(); }); }
