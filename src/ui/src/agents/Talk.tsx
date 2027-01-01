import "../locales/en-agent-connection";
import "../locales/en-center";
// The conversation: what the person asked and what the agent answered, the answer that is being written last. The view
// follows its end only while the person is there; whoever reads further up is never moved, and "Zum Ende" leads back.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, LoaderCircle, RefreshCw, TriangleAlert } from "lucide-react";
import { ErrorBoundary } from "../ErrorBoundary";
import { t, tIn } from "../i18n";
import { quietLoadMs } from "../lazyPart";
import { Answer } from "./Answer";
import { follows } from "./conversation";
import { readable } from "./plainText";
import type { Task } from "./tasks";
import type { ShownTalk } from "./useConversation";

/** What one reads: a paragraph, a list, a code box, a bubble. */
const passages = ".ki-answer > *, .ki-you, .ki-hint, .ki-trouble";
/** The passage at the upper edge, and how far into it (0 to 1). */
interface ReadingPlace { at: Element; into: number }
/** (They stand below each other: the first one that ends below the edge.) */
function readingPlace(box: HTMLElement): ReadingPlace | null {
  const all = box.querySelectorAll(passages), edge = box.getBoundingClientRect().top;
  let low = 0, high = all.length;
  while (low < high) { const middle = (low + high) >> 1; if (all[middle].getBoundingClientRect().bottom > edge) high = middle; else low = middle + 1; }
  const at = all[low];
  if (!at) return null;
  const { top, height } = at.getBoundingClientRect();
  return { at, into: height ? (edge - top) / height : 0 };
}

export function Talk({ task, talk, onAgain }: { task: Task; talk: ShownTalk; /** Sends the last task again, where that is possible. */ onAgain?: () => void }) {
  const box = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null);
  const view = useRef({ top: 0, height: 0, view: 0, follow: true }), [away, setAway] = useState(false);
  // Turned, or with the list beside it, every line breaks elsewhere: the place one reads is kept by its passage, not in pixels.
  const reading = useRef<{ width: number; place: ReadingPlace | null }>({ width: 0, place: null });
  const measure = (el: HTMLElement) => ({ top: el.scrollTop, height: el.scrollHeight, view: el.clientHeight });
  const shade = (el: HTMLElement) => { el.toggleAttribute("data-above", el.scrollTop > 2); };
  /** After the text or the room has changed: at the end stays at the end, anything else stays where it is. */
  const settle = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const { width, place } = reading.current;
    if (view.current.follow) el.scrollTop = el.scrollHeight;
    else if (width !== el.clientWidth && place && el.contains(place.at)) {
      const { top, height } = place.at.getBoundingClientRect();
      el.scrollTop += top + place.into * height - el.getBoundingClientRect().top;
    }
    reading.current = { width: el.clientWidth, place: width === el.clientWidth || !place ? readingPlace(el) : place };
    view.current = { ...measure(el), follow: view.current.follow };
    shade(el);
  }, []);
  useLayoutEffect(settle);
  useEffect(() => {
    const watch = new ResizeObserver(settle);
    if (box.current) watch.observe(box.current);
    if (inner.current) watch.observe(inner.current);
    return () => watch.disconnect();
  }, [settle]);
  const scrolled = () => {
    const el = box.current!, now = measure(el), follow = follows(view.current, now);
    view.current = { ...now, follow };
    // (Of another width: the window has just been turned, and `settle` puts the place back first.)
    if (reading.current.width === el.clientWidth) reading.current.place = readingPlace(el);
    shade(el);
    setAway(!follow);
  };
  const toEnd = () => { view.current.follow = true; setAway(false); settle(); box.current?.focus({ preventScroll: true }); };

  // A load from this PC takes a moment nobody needs to see.
  const [slow, setSlow] = useState(false);
  useEffect(() => { const timer = window.setTimeout(() => setSlow(true), quietLoadMs); return () => window.clearTimeout(timer); }, []);
  const { session, state } = task;
  return <div className="ki-talk-room">
    <div className="ki-talk" ref={box} role="region" aria-label={tIn("agents", "Gespräch")} tabIndex={0} onScroll={scrolled}>
      <div className="ki-turns" ref={inner}>
        {talk.more && <p className="ki-hint">{task.kind === "watched" ? t("Von diesem Gespräch sieht EmberDeck nur die letzte Antwort.") : t("Der Anfang des Gesprächs steht nicht mehr hier.")}</p>}
        {talk.waiting && slow && <p className="ki-hint" role="status"><LoaderCircle size={18} className="spin" aria-hidden="true" />{t("Das Gespräch wird geladen …")}</p>}
        {talk.failed && <div className="ki-trouble"><TriangleAlert size={20} aria-hidden="true" /><p>{talk.turns.length ? t("Was vorher war, ließ sich nicht laden.") : t("Dieses Gespräch ließ sich nicht laden.")} {readable(talk.failed)}</p>
          <button type="button" className="ki-btn" onClick={talk.again}><RefreshCw size={18} aria-hidden="true" />{t("Erneut versuchen")}</button></div>}
        {talk.turns.map((turn, index) => turn.who === "you" ? <div key={index} className="ki-you"><span className="sr-only">{t("Du:")} </span>{readable(turn.text)}</div>
          : <div key={index} className="ki-it"><span className="sr-only">{t("Antwort:")} </span>
            {/* One answer that cannot be drawn is shown as its words; the others and the dock below never go with it. */}
            <ErrorBoundary fallback={() => <p className="ki-plain">{readable(turn.text)}</p>}><Answer text={turn.text} live={turn.live && state === "works"} /></ErrorBoundary></div>)}
        {!talk.turns.length && !talk.waiting && !talk.failed && <p className="ki-hint">{t("In diesem Gespräch steht noch nichts.")}</p>}
        {session.error ? <div className="ki-trouble" role="alert"><TriangleAlert size={20} aria-hidden="true" /><p><bdi>{readable(t(session.error))}</bdi></p>
          {onAgain && <button type="button" className="ki-btn" onClick={onAgain}><RefreshCw size={18} aria-hidden="true" />{t("Erneut versuchen")}</button>}</div>
          : state === "stopped" ? <p className="ki-hint">{t("Diese Aufgabe wurde abgebrochen.")}</p>
          : state === "failed" ? <div className="ki-trouble"><TriangleAlert size={20} aria-hidden="true" /><p>{session.status === "disconnected" ? t("Die Verbindung ging verloren, bevor die Aufgabe fertig war.") : t("Diese Aufgabe hat nicht geklappt.")}</p>
            {onAgain && <button type="button" className="ki-btn" onClick={onAgain}><RefreshCw size={18} aria-hidden="true" />{t("Erneut versuchen")}</button>}</div> : null}
      </div>
    </div>
    {away && <button type="button" className="ki-btn ki-to-end" onClick={toEnd}><ArrowDown size={18} aria-hidden="true" />{t("Zum Ende")}</button>}
  </div>;
}
