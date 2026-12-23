// What one step of the pairing dialog consists of (usePairing.tsx says which one is shown, PairPane.tsx draws it), and the
// small parts the steps share.
import type { ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import type { Symptom, TroubleDevice, TroubleVia } from "../../dialogs/troubleshootRules";

export interface PairAction {
  label: string; run: () => void;
  /** false: nothing to do right now – the step goes on by itself, its waiting line says when. */
  ready?: boolean;
  /** Its own work is under way (a small wheel in the button). */
  busy?: boolean;
  className?: string;
}
export interface StepView {
  /** Stable name of what is shown ("scan", "tool-missing", …). */
  id: string;
  title: string;
  /** The one sentence that says what to do. */
  lead: string;
  picture: ReactNode;
  /** Between the sentence and the picture, over the whole width. */
  above?: ReactNode;
  more?: ReactNode;
  next: PairAction;
  /** The sentence is a problem that just came up: read out at once. */
  alert?: boolean;
  /** What "Es klappt nicht?" starts with (the device and the road come from the way chosen). */
  symptom?: Symptom;
}
export interface PairView extends Omit<StepView, "next"> {
  icon: ReactNode;
  subtitle: string;
  /** The id of the sentence, wherever it is drawn: a main button that rests is described by it (aria-describedby). */
  leadId: string;
  /** The step's place on its way; null before a device was chosen. */
  progress: { step: number; of: number } | null;
  /** Null: there is nothing to go back to here (the first question, the first step of a device chosen elsewhere, or the
   * device is paired). */
  back: (() => void) | null;
  /** Null: the step itself is the choice. */
  next: PairAction | null;
  help: { symptom?: Symptom; device: TroubleDevice; via: TroubleVia; onShowUsb?: () => void } | null;
}

/** Where the PC's side is put right: the settings, or a step of the frame's own (then no sentence speaks of the settings). */
export interface Repair { label: string; run: () => void; settings: boolean }

/** A title from elsewhere as the step's sentence: with its full stop. */
export const asSentence = (title: string) => (/[.!?…]$/.test(title) ? title : `${title}.`);
/** Names stay on one line ("USB-Debugging", „Handy & Tablet“); a long one, as a device may have, breaks where it can. */
export const Whole = ({ text }: { text: string }) => <>{text.split(/(\S+-\S+|\S+ & \S+)/).map((part, i) =>
  i % 2 && part.length <= 22 ? <span key={i} className="pairing-whole">{part}</span> : part)}</>;
/** A line below the sentence, with its sign. */
export const Note = ({ icon, children }: { icon?: ReactNode; children: ReactNode }) =>
  <p className="pairing-note">{icon && <span className="pairing-note-icon" aria-hidden="true">{icon}</span>}<span>{typeof children === "string" ? <Whole text={children} /> : children}</span></p>;
/** What the step is waiting for. PairPane ties the resting main button to it. */
export const Wait = ({ children }: { children: ReactNode }) =>
  <p className="pairing-wait" data-pairing-wait=""><span className="pairing-note-icon" aria-hidden="true"><LoaderCircle size={17} className="spin" /></span><span>{children}</span></p>;
