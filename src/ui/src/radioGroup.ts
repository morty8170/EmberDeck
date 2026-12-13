// Keyboard pattern of a radio group (WAI-ARIA APG "Radio Group"): the group is one Tab stop (the chosen option, or the
// first while none is chosen); the arrow keys move to the next or previous option and choose it, Home and End to the
// first and last. Until 0.26 every chip was its own Tab stop (26 for the emergency hotkey A-Z) and arrows did nothing.
// Tapping and clicking stay as they are.
import type { KeyboardEvent } from "react";

const steps: Record<string, number | "first" | "last"> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: "first", End: "last" };

/** How a group moves: `careful` (a choice with consequences, such as a device's rights) moves the focus only – Space or
 * Enter chooses – and stops at the first and last option instead of going round (an arrow up on "Nur ansehen" must never
 * land on "Programme starten"). */
export interface RadioGroupOptions { careful?: boolean }

/** For a `role="radiogroup"` with one `role="radio"` element per option, in the order of `options`:
 *  `onKeyDown` goes on the group, `tabIndex(index)` on each option. */
export function useRadioGroup<T>(options: readonly T[], value: T | undefined, { careful = false }: RadioGroupOptions = {}) {
  const chosen = options.findIndex((option) => Object.is(option, value));
  const stop = chosen >= 0 ? chosen : 0;
  return {
    tabIndex: (index: number) => (index === stop ? 0 : -1),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const step = steps[event.key];
      if (step === undefined || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const group = event.currentTarget;
      // Only this group's own options (not those of a group nested inside), and none that is disabled.
      const radios = [...group.querySelectorAll<HTMLElement>('[role="radio"]')]
        .filter((radio) => radio.closest('[role="radiogroup"]') === group && !(radio as HTMLButtonElement).disabled && radio.getAttribute("aria-disabled") !== "true");
      if (!radios.length) return;
      const current = radios.findIndex((radio) => radio === document.activeElement || radio.contains(document.activeElement));
      const next = step === "first" ? 0 : step === "last" ? radios.length - 1
        : current < 0 ? 0 : careful ? Math.min(radios.length - 1, Math.max(0, current + step)) : (current + step + radios.length) % radios.length;
      event.preventDefault();
      radios[next].focus();
      // Choosing is the option's own click: every group keeps its single place where a choice takes effect.
      if (!careful && radios[next].getAttribute("aria-checked") !== "true") radios[next].click();
    },
  };
}
