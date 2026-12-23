// The layer over the whole studio while a gesture runs (drag.ts): the widget in the hand, exactly as it lies on the device
// and as large as there, and the shelf's sign that a card let go there leaves the device. It also catches the pointer.
import "../../locales/en-studio";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { Trash2 } from "lucide-react";
import { t } from "../../i18n";
import type { Drag, Gesture } from "./drag";
import { Paper, StillWidget } from "./Still";
import { useStudioRoomContext } from "./store";
import "./stage.css";

/** The gesture going on, or null. */
export const useGesture = (drag: Drag): Gesture | null => useSyncExternalStore(drag.subscribe, drag.get);

export function HandLayer() {
  const { drag, studio } = useStudioRoomContext(), gesture = useGesture(drag);
  const root = useRef<HTMLDivElement>(null), ghost = useRef<HTMLDivElement>(null), device = studio.device.info?.id ?? studio.device.form;
  // Another device on the stage (the one shown was removed on the PC): nothing in the hand is meant for that one.
  useLayoutEffect(() => drag.mountLayer({ root: root.current!, ghost: () => ghost.current }), [drag, device]);
  // Once something is in the hand a finger no longer scrolls the list it came from. The handler has to be there before the
  // touch begins; until the hold is over the list scrolls as usual, which ends the wait.
  useEffect(() => {
    const around = root.current!.parentElement!;
    const touch = (event: TouchEvent) => { if (drag.busy() && event.cancelable) event.preventDefault(); };
    const menu = (event: Event) => { if (drag.waits()) event.preventDefault(); };
    around.addEventListener("touchmove", touch, { passive: false });
    around.addEventListener("contextmenu", menu);
    return () => { around.removeEventListener("touchmove", touch); around.removeEventListener("contextmenu", menu); };
  }, [drag]);

  const carry = gesture?.what === "card" ? gesture : null, spot = carry?.phase === "drag" ? carry.spot : null, full = spot?.at === "stage" ? !spot.plan : spot?.at === "page" && !spot.room;
  return <div ref={root} className="st-hand" data-on={gesture?.what} aria-hidden="true">
    <div className="st-bin" data-on={(carry?.phase === "drag" && carry.hand.id !== null) || undefined} data-over={spot?.at === "shelf" || undefined}>
      <Trash2 size={26} /><span>{carry?.hand.id ? t("Hier loslassen entfernt „{name}“", { name: carry.hand.name }) : ""}</span>
    </div>
    {carry && <div ref={ghost} className="st-ghost" data-phase={carry.phase} data-full={full || undefined} style={{ width: carry.width, height: carry.height }}>
      <div className="st-ghost-card" style={{ borderRadius: carry.radius, transformOrigin: `${carry.grab.x * 100}% ${carry.grab.y * 100}%` }}>
        {carry.picture ? <Paper still={carry.picture} scale={carry.width / carry.picture.width} now />
          : <StillWidget device={studio.device} kind={carry.widget.kind} config={carry.widget.config} size={carry.size} side={studio.side} fine={carry.fine} scale={carry.scale} />}
      </div>
    </div>}
  </div>;
}
