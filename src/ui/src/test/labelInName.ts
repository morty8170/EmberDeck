// "Label in Name" (WCAG 2.5.3): what a control shows must be part of its accessible name, or voice control ("tap
// Microphone") does not find it. A control named by its own text always passes; aria-label and aria-labelledby can break
// it. Used by labelInName.test.tsx; a text hidden only by a stylesheet still counts here (no layout in happy-dom).
import { nameOf } from "./dom";

const controls = ["button", "a[href]", "button", "link", "tab", "radio", "checkbox", "switch", "menuitem"]
  .map((role, i) => i < 2 ? role : `[role="${role}"]`).join(",");
/** Letters and digits only, in lower case: "C:", "+3" and "≈ 42 %" are compared by what is spoken. */
const spoken = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The texts a control shows (each text node on its own); text only for screen readers is none of them. */
function shownTexts(control: Element): string[] {
  const texts: string[] = [];
  const walker = control.ownerDocument.createTreeWalker(control, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = spoken(node.textContent ?? "");
    if (text && !node.parentElement?.closest(".sr-only,[hidden],svg")) texts.push(text);
  }
  return texts;
}

/** The controls inside `scope` whose name lacks a text they show: "<name>: <missing texts>". `except`: parts that show
 * content or a value that ticks, not the control's label (say why at the call). */
export function labelsMissingInName(scope: ParentNode = document.body, except = ""): string[] {
  return [...scope.querySelectorAll(controls)].flatMap((control) => {
    if (!control.hasAttribute("aria-label") && !control.hasAttribute("aria-labelledby")) return [];
    if (except && control.matches(except)) return [];
    const name = ` ${spoken(nameOf(control))} `;
    const missing = shownTexts(control).filter((text) => !name.includes(` ${text} `));
    return missing.length ? [`${nameOf(control)}: ${missing.join(" | ")}`] : [];
  });
}
