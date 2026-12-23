// A phone's or tablet's card with nothing to show: still being read, nothing there, or an outage. Calm in the middle at
// every size and without the title's row (its symbol and words say which card it is). What explains it shows where all of
// it fits, never half of it. With `onHelp` the whole card opens the help, or does something itself (`acts`: reads again).
// `add`: its symbol is the plus for the first entry, which stays at every size while the words give way.
// Loaded only on a device (lazyPart.tsx); the PC keeps `Empty` (widgets/Basics.tsx).
import { useCallback, useLayoutEffect, useRef } from "react";
import { LoaderCircle, type LucideIcon } from "lucide-react";
import { clearCutEntries } from "../../remote/fitLevel";
import "./cardOpen.css";
import "./deviceEmpty.css";

/** What the card says, the most first: all of it; its words without the symbol; without the explanation; its name with and
 * without the symbol; at last in the smallest letters, as many whole lines of it as there are: a card is never blank. */
const says = ["all", "words", "help", "name", "bare", "bare least"] as const, adds = ["all", "name", "sign"] as const;
/** Everything whole: nothing below the card's edge, no word wider than its line. */
const whole = (el: HTMLElement) => el.scrollHeight <= el.clientHeight + 1 && [...el.querySelectorAll<HTMLElement>("div,strong,p,span")].every((part) => part.scrollWidth <= part.clientWidth + 1);

export function DeviceEmpty({ icon: Icon, title, detail, help, onHelp, acts, add }: { icon: LucideIcon; title: string; detail?: string; help?: string; onHelp?: (opener: HTMLElement) => void; acts?: boolean; add?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const fit = useCallback(() => {
    const el = box.current, name = el?.querySelector("strong");
    if (!el || !name) return;
    // What the card's own fitting hid before it had its size would never fit again.
    clearCutEntries(el);
    el.style.removeProperty("--empty-lines");
    for (const say of add ? adds : says) {
      el.dataset.say = say;
      if (whole(el)) return;
    }
    el.style.setProperty("--empty-lines", String(Math.max(1, Math.floor(el.clientHeight / parseFloat(getComputedStyle(name).lineHeight)) || 1)));
  }, [add]);
  // After every render on purpose: the texts and the text size may change without the card's size.
  useLayoutEffect(fit);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(fit);
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, [fit]);
  return <div ref={box} className="device-empty" data-add={add ? "" : undefined}>
    <Icon className={Icon === LoaderCircle ? "spin" : undefined} strokeWidth={add ? 2.4 : 1.5} aria-hidden="true" />
    <div>
      <strong>{title}</strong>
      {detail && <p>{detail}</p>}
      {help && <span className="device-empty-help" aria-hidden="true">{help}</span>}
    </div>
    {onHelp && <button type="button" className="card-open" aria-haspopup={acts ? undefined : "dialog"} aria-label={`${title.replace(/\.$/, "")}. ${help}`} onClick={(event) => onHelp(event.currentTarget)} />}
  </div>;
}
