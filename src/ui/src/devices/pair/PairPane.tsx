// One step of the pairing as it looks (usePairing.tsx decides which): how far it is, the picture with the sentence beside it,
// and the buttons at the bottom, which never move. The frame around it (a dialog, a page of the setup) shows the title. One
// with a sentence and buttons in places of their own draws them from the same view (`lead`, `leadId`, `back`, `next`) and
// leaves them out here, so nothing stands there twice.
import "../../locales/en-pair35";
import "./pairing.css";
import { useLayoutEffect, useRef } from "react";
import { LoaderCircle } from "lucide-react";
import { TroubleshootButton } from "../../dialogs/TroubleshootButton";
import { evenRow } from "../../evenRow";
import { t } from "../../i18n";
import { Whole, type PairView } from "./view";

export function PairPane({ view, sentence = true, buttons = true }: { view: PairView; sentence?: boolean; buttons?: boolean }) {
  const { id, title, subtitle, lead, leadId, picture, above, more, progress, back, next, help, alert } = view;
  const pane = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null), shown = useRef(id);
  // The focus stays where it was as long as that is still there (the buttons at the bottom are); else it goes to the step,
  // or back to the tile the person came from.
  useLayoutEffect(() => {
    if (shown.current === id) return;
    shown.current = id;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    (body.current?.querySelector<HTMLElement>("[data-focus]") ?? pane.current)?.focus({ preventScroll: true });
  }, [id]);
  const ready = next?.ready !== false, says = lead && sentence ? <p className="pairing-lead" id={leadId}><Whole text={lead} /></p> : null;
  const names = [...(back ? [t("Zurück")] : []), ...(next ? [next.label] : [])];
  const said = lead ? `${subtitle}: ${title}. ${lead}` : "";
  return <div ref={pane} className="pairing" data-step={id} tabIndex={-1} role="group" aria-label={title}>
    {/* Said once when a step comes up, also one that came by itself; what runs meanwhile (seconds, megabytes) is not. The
        quiet place is always there, a problem comes with one of its own: both are read out for sure. */}
    <p className="sr-only" role="status">{alert ? "" : said}</p>
    {alert && <p key={`${id}-said`} className="sr-only" role="alert">{said}</p>}
    {progress && <div className="pairing-progress" aria-hidden="true">{Array.from({ length: progress.of }, (_, i) =>
      <span key={i} data-state={i + 1 < progress.step ? "done" : i + 1 === progress.step ? "now" : undefined} />)}</div>}
    <div ref={body} className="pairing-body" key={id}>
      {above && <div className="pairing-above">{says}{above}</div>}
      {picture ? <div className="pairing-step">
        <div className="pairing-picture">{picture}</div>
        <div className="pairing-text">{!above && says}{more}</div>
      </div> : <>{says}{more}</>}
    </div>
    {buttons && next && <div className="pairing-foot">
      {help && <TroubleshootButton className="text-button" symptom={help.symptom} device={help.device} via={help.via} onShowUsb={help.onShowUsb} />}
      <div className="pairing-nav even-row" style={evenRow(names)}>
        {back && <button className="secondary-button" onClick={back}>{names[0]}</button>}
        {/* While the step waits the button rests instead of being gone: it keeps its place and the focus. */}
        <button className={`primary-button ${next.className ?? ""}`} aria-disabled={!ready || undefined} aria-describedby={ready ? undefined : leadId} onClick={() => { if (ready) next.run(); }}>
          {next.busy && <LoaderCircle size={17} className="spin" aria-hidden="true" />}{next.label}</button>
      </div>
    </div>}
  </div>;
}
