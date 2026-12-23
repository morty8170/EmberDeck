// "Handy & Tablet" is off when someone wants to pair: EmberDeck shows on the second screen only, or the access was switched
// off. The step says so and switches it on right there, after a click and never by itself. The PC keeps its dashboard: from
// the second screen alone the usage becomes "both", never "devices". Then the pairing goes on with what is still missing.
import "../../locales/en-pair35";
import "../../locales/en-remote-pc";
import { useState } from "react";
import { Monitor, Settings2 } from "lucide-react";
import type { RemoteStatus } from "../../commands";
import { useDeckActions } from "../../DeckContext";
import { t } from "../../i18n";
import { switchedOff } from "../statusLine";
import { Note, type Repair, type StepView } from "./view";

export interface TurnOn {
  run: () => void;
  busy: boolean;
  /** The last try left it off (the PC's message says why); over as soon as it is on. */
  failed: boolean;
}

export function useTurnOn(status: RemoteStatus | null, take: (status: RemoteStatus | undefined) => unknown): TurnOn {
  const { run } = useDeckActions();
  const [state, setState] = useState<"ready" | "busy" | "failed">("ready");
  if (state === "failed" && status && !switchedOff(status)) setState("ready");
  const turnOn = async () => {
    let now = status ?? undefined;
    setState("busy");
    if (now?.usage === "panel") { now = await run("remote.usage", { usage: "both" }); take(now); }
    // The PC switches the access on with the usage; only where it is still off it is switched on by itself.
    if (now && now.usage !== "panel" && !now.enabled) { now = await run("remote.configure", { enabled: true }); take(now); }
    setState(now && !switchedOff(now) ? "ready" : "failed");
  };
  return { run: () => void turnOn(), busy: state === "busy", failed: state === "failed" };
}

/** What a step says while it is off, and its button. `turnOn` null: the frame puts it right in its own way (`repair`). */
export function offStep({ status, repair, turnOn }: { status: RemoteStatus; repair: Repair; turnOn: TurnOn | null }): Pick<StepView, "id" | "lead" | "alert" | "more" | "next"> {
  const off = { id: "paused", lead: t("„Handy & Tablet“ ist ausgeschaltet."), alert: true };
  if (!turnOn) return { ...off, next: { label: repair.label, run: repair.run } };
  const { run, busy, failed } = turnOn;
  return {
    ...off, ...(failed ? { id: "paused-failed", lead: t("„Handy & Tablet“ ließ sich nicht einschalten.") } : {}),
    more: <>
      {/* With phones and tablets alone there is no dashboard on the PC. */}
      {status.usage !== "devices" && <Note icon={<Monitor size={18} />}>{t("Dein Dashboard am PC bleibt, wie es ist.")}</Note>}
      {failed && <button className="text-button pairing-aside" onClick={repair.run}><Settings2 size={17} aria-hidden="true" />{repair.label}</button>}
    </>,
    next: { label: failed ? t("Erneut versuchen") : t("Einschalten"), run, busy, ready: !busy },
  };
}
