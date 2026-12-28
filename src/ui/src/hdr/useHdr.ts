// The screens of the HDR card and the tap on one of them. The PC's window has them in its state (key "hdr", read while a card
// shows, demand "hdr"); a phone or tablet and the PC's picture of one ask for them ("display.list" with { hdr: true }), every
// few seconds and never from an old answer. The host checks right, screen and state itself; what is checked here only saves a
// refused command.
import { useEffect, useRef, useState } from "react";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { useDemand } from "../featureHooks";
import { startPolling } from "../polling";
import { displayList } from "../remote/displays";
import { hostRole } from "../transport";
import { useWidgetArgs } from "../widgetContext";
import { useDirectGuard } from "../widgets/pcDirect";
import { hdrScreen, isOn, switches, type HdrScreenState } from "./hdrStates";

const READ_MS = 5000;
/** So many reads in a row without an answer: nobody knows the states any more. */
const SILENT = 3;

/** The answer of "display.hdr": the screen's new state, without its place. */
type Answer = Pick<HdrScreenState, "id" | "state" | "reason" | "busy">;
type Put = (answer: Answer) => void;

/** From the PC's state. An answer to a tap may be ahead of it by a moment: it counts until the next state comes. */
function usePanelScreens(on: boolean): [HdrScreenState[] | null, Put] {
  useDemand("hdr", on);
  const told = useSnapshot((s) => s.hdr);
  const [ahead, setAhead] = useState<{ told: unknown; answers: Answer[] }>({ told: null, answers: [] });
  const answers = ahead.told === told ? ahead.answers : [];
  const screens = !on || !told ? null : told.flatMap((value) => {
    const screen = hdrScreen(value.id, value.state, value);
    return screen ? [withAnswer(screen, answers.find(({ id }) => id === screen.id))] : [];
  });
  return [screens, (answer) => setAhead((old) => ({ told, answers: [answer, ...(old.told === told ? old.answers : [])] }))];
}
const withAnswer = (screen: HdrScreenState, answer: Answer | undefined): HdrScreenState =>
  answer ? { ...screen, reason: undefined, busy: undefined, ...answer } : screen;

/** Asked from a device. The last value: nobody has answered for a while. */
function useAskedScreens(on: boolean): [HdrScreenState[] | null, Put, boolean] {
  const { run } = useDeckActions(), args = useWidgetArgs();
  const [screens, setScreens] = useState<HdrScreenState[] | null>(null), [unanswered, setUnanswered] = useState(false);
  // An answer to a question from before a switch tells the state from before it.
  const turn = useRef(0), silent = useRef(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const stop = startPolling(() => {
      const asked = turn.current;
      void Promise.resolve(run("display.list", args({ hdr: true }, ["hdr"]), { quiet: true })).then((answer) => {
        if (!live || asked !== turn.current) return;
        const list = displayList(answer);
        if (list) { silent.current = 0; setUnanswered(false); setScreens(list.monitors.flatMap((m) => hdrScreen(m.id, m.hdr, m) ?? [])); }
        else if (++silent.current >= SILENT) {
          setUnanswered(true);
          setScreens((old) => old && old.map((s) => s.state === "unsupported" ? s : { ...s, state: "unknown", reason: undefined, busy: undefined }));
        }
      });
    }, READ_MS);
    return () => { live = false; stop(); };
  }, [on, run, args]);
  return [screens, (answer) => { turn.current++; setScreens((old) => old?.map((s) => s.id === answer.id ? withAnswer(s, answer) : s) ?? old); }, unanswered];
}

/** `screens`: null until the first answer (`unanswered`: the PC was asked several times and never said anything); a screen that
 * was just tapped is `busy` and stands where the tap put it (`on`). */
export function useHdr(): { screens: (HdrScreenState & { on: boolean })[] | null; unanswered: boolean; tap: (screen: HdrScreenState) => void } {
  const { run } = useDeckActions(), args = useWidgetArgs(), guard = useDirectGuard();
  const [device] = useState(() => hostRole() !== "panel");
  const [here, putHere] = usePanelScreens(!device), [asked, putAsked, unanswered] = useAskedScreens(device);
  const screens = device ? asked : here, put = useRef<Put>(putHere);
  put.current = device ? putAsked : putHere;
  const [wanted, setWanted] = useState<Readonly<Record<string, boolean>>>({});
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const tap = (screen: HdrScreenState) => {
    // One that switches already is left alone: a second tap would make it dark twice.
    if (!switches(screen) || screen.busy || screen.id in wanted || !guard("display.hdr", "pcControl")) return;
    const { id } = screen, on = !isOn(screen);
    setWanted((old) => ({ ...old, [id]: on }));
    // When it fails `run` says why (the host's own sentence), and the switch goes back.
    void Promise.resolve(run("display.hdr", args({ id, on }, ["id", "on"]))).then((answer) => {
      if (!live.current) return;
      const now = answer && hdrScreen(id, answer.state, answer);
      if (now) put.current({ id, state: now.state, ...(now.reason ? { reason: now.reason } : {}), ...(now.busy ? { busy: true } : {}) });
      setWanted(({ [id]: _, ...rest }) => rest);
    });
  };
  return { screens: screens?.map((s) => s.id in wanted ? { ...s, busy: true, on: wanted[s.id] } : { ...s, on: isOn(s) }) ?? null, unanswered, tap };
}
