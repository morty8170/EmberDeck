// The frame of one page of the setup: what it asks on the left, the answer beside it, the way to the help at the lower left
// where a page may not get on, and the buttons at the bottom. They stand in the same place and are equally wide on every
// page: the last one goes on, what can wait stands before it (styles/setup-steps.css).
import type { ReactNode, RefObject } from "react";
import { ChevronLeft, LoaderCircle } from "lucide-react";
import { evenRow } from "../evenRow";
import { t } from "../i18n";
import type { SetupStep } from "../types";

export interface SetupAction {
  label: string; run: () => void;
  /** Not what the page asks for first ("Später koppeln"). */
  quiet?: boolean;
  /** Its own work is under way (a small wheel in the button). */
  busy?: boolean;
  disabled?: boolean;
  /** false: nothing to press right now, the page goes on by itself. The button rests, but keeps its place and the focus;
   *  the page's sentence says what it waits for. */
  ready?: boolean;
  className?: string;
}

export function SetupPage({ step, heading, title, lead, leadId, text, help, back, leaving = false, actions, children }: {
  step: SetupStep; heading: RefObject<HTMLHeadingElement | null>;
  title: string;
  /** The one sentence below the title. */
  lead: ReactNode; leadId?: string;
  /** What else stands below the sentence. */
  text?: ReactNode;
  help?: ReactNode;
  /** Null: there is nothing to go back to. */
  back: (() => void) | null;
  /** The setup is closing: no way back any more. */
  leaving?: boolean;
  /** The last one goes on. */
  actions: readonly SetupAction[];
  children: ReactNode;
}) {
  return <>
    <section className={`setup-body step-${step}`} key={step}>
      <div className="setup-text">
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        <p id={leadId}>{lead}</p>
        {text}
      </div>
      <div className="setup-content">{children}</div>
      {help && <div className="setup-help">{help}</div>}
    </section>
    {actions.length > 0 && <footer className="setup-actions">
      {back && <button className="setup-back" onClick={back} disabled={leaving}><ChevronLeft size={22} aria-hidden="true" />{t("Zurück")}</button>}
      <div className="setup-onward even-row" style={evenRow(actions.map((action) => action.label))}>
        {actions.map(({ label, run, quiet, busy, disabled, ready = true, className = "" }, i) => {
          const onward = i === actions.length - 1;
          return <button key={onward ? "next" : i} className={`${onward ? "setup-next" : "setup-later"} ${quiet ? "secondary-button" : "primary-button"} ${className}`.trim()}
            disabled={disabled} aria-disabled={!ready || undefined} aria-describedby={ready ? undefined : leadId} onClick={() => { if (ready) run(); }}>
            {busy && <LoaderCircle className="spin" size={19} aria-hidden="true" />}{label}</button>;
        })}
      </div>
    </footer>}
  </>;
}
