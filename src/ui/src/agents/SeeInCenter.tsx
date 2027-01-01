// "Im KI-Center ansehen" in the approval dialog of the PC (AgentDialogs.tsx): the way to the conversation a request belongs to, before
// one decides. It is no answer – the dialog closes as with "Später entscheiden" and the request goes on waiting – so it stands in the
// heading beside the agent, away from the deciding buttons. It floats in the room the heading has left and is not there at all where
// it would touch a word or come near one of those buttons: nothing in the dialog moves or gets smaller for it, and a finger that slips
// decides nothing.
import { useLayoutEffect, useRef, useState } from "react";
import { useSnapshot } from "../DeckContext";
import { t } from "../i18n";
import type { PendingRequest } from "../types";
import { openAgentCenter } from "./open";

/** The rectangles of the words in an element. */
function wordsOf(element: Element): DOMRect[] {
  const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT), range = document.createRange(), found: DOMRect[] = [];
  while (walk.nextNode()) { range.selectNodeContents(walk.currentNode); found.push(...range.getClientRects()); }
  return found;
}
/** The space it keeps to the words beside it, and to a button that decides (px). */
const apart = 16, away = 64;

/** `onLeave`: closes the dialog, unanswered. Only for a conversation the KI-Center has in its list. */
export function SeeInCenter({ request, disabled, onLeave }: { request: Pick<PendingRequest, "agent" | "sessionId">; disabled: boolean; onLeave: () => void }) {
  const agent = request.agent === "Codex" ? "codex" : "claude", root = useRef<HTMLButtonElement>(null), [fits, setFits] = useState(false);
  const known = useSnapshot((snapshot) => snapshot[agent].sessions.some(({ id }) => id === request.sessionId));
  useLayoutEffect(() => {
    const button = root.current, heading = button?.parentElement;
    if (!button || !heading) return;
    const measure = () => {
      const others = [...heading.children].filter((one) => one !== button).flatMap(wordsOf), name = others[0];
      // (Where the answers stand beside the heading it follows the name, styles/agents.css.)
      if (name) button.style.setProperty("--after", `${Math.ceil(name.right - heading.getBoundingClientRect().left) + apart + 8}px`);
      const own = wordsOf(button), box = button.getBoundingClientRect(), deciding = [...button.closest(".approval-dialog")?.querySelectorAll(".approval-answers .dialog-actions button") ?? []].map((one) => one.getBoundingClientRect());
      setFits(!own.some((mine) => others.some((word) => word.right + apart > mine.left && word.bottom > mine.top + 1 && word.top < mine.bottom - 1))
        && !deciding.some((one) => one.width > 0 && box.right + away > one.left && box.left - away < one.right && box.bottom + away / 2 > one.top && box.top - away / 2 < one.bottom));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(heading);
    return () => watch.disconnect();
  }, [known]);
  if (!known) return null;
  return <button ref={root} type="button" className="text-button approval-see" data-fits={fits || undefined} disabled={disabled}
    onClick={() => { onLeave(); openAgentCenter({ agent, session: request.sessionId }); }}>{t("Im KI-Center ansehen")}</button>;
}
