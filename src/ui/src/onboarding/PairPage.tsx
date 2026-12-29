// Setup steps "usb" (an Android device gets the app over the cable) and "pair" (an iPhone or iPad scans the QR code): the same
// way, words and pictures as "Gerät koppeln" in "Handy & Tablet" (devices/pair/usePairing.tsx), one thing at a time, drawn as
// pages of the setup. "Zurück" leads through the way and then out of it, and what is not at hand now can always wait. Who has
// not said which device it is, is asked here, and so is who pairs another one after the first.
import "../locales/en-pair35";
import "../locales/en-remote-pc";
import "../locales/en-setup-device";
import "../locales/en-start35";
import { useEffect, useId, useState, type RefObject } from "react";
import type { RemoteDeviceInfo } from "../commands";
import { useDeckActions } from "../DeckContext";
import { deviceKind } from "../devices/deviceKind";
import { platformOf } from "../devices/displayOf";
import { recognisedName } from "../devices/pair/kinds";
import { PairPane } from "../devices/pair/PairPane";
import { PairScene } from "../devices/pair/PairScene";
import { usePairing, type PairRemote } from "../devices/pair/usePairing";
import { Whole } from "../devices/pair/view";
import { rightsSummary } from "../devices/RightsPart";
import { TroubleshootButton } from "../dialogs/TroubleshootButton";
import { t } from "../i18n";
import type { SetupDeviceKind, Usage } from "../types";
import { SetupPage, type SetupAction } from "./SetupPage";
import { appPaired, applyUsage } from "./setupRemote";
import { isAndroid } from "./state";

interface PairPageProps {
  step: "usb" | "pair";
  heading: RefObject<HTMLHeadingElement | null>;
  remote: PairRemote;
  usage: Usage;
  kind: SetupDeviceKind | undefined;
  /** Which device it is was only said here. */
  onKind: (kind: SetupDeviceKind) => void;
  /** The device paired in this run. */
  pairedId: string | null; onPaired: (id: string) => void;
  back: (() => void) | null; forward: () => void;
  /** To the network check, where the PC's side is put right. */
  onNetwork: () => void;
}

/** One go through the way, each starts anew (`n`). */
interface Round {
  n: number;
  /** The device paired in this run is not the one meant now, which is still to come. */
  fresh: boolean;
  /** "Weiteres Gerät koppeln": it may be of any kind, so the page asks. With what the setup was about before. */
  ask?: { kind: SetupDeviceKind | undefined };
}

export function PairPage(props: PairPageProps) {
  const { step, heading, remote: { status }, kind, onKind, pairedId, back, forward } = props;
  const leadId = useId();
  // Decided once, when the PC's status is there, so nothing has to be done twice and nothing is installed behind the page:
  // whether the device paired in this run came the other way than the one chosen now (an iPhone, and the answer is an
  // Android phone), and whether an Android device has the app already (a setup that was interrupted, or is run again).
  const [round, setRound] = useState<Round | null>(null);
  const [before, setBefore] = useState<string | null>(null);
  if (status && !round) {
    const came = platformOf(status.devices.find((d) => d.id === pairedId)), fresh = !!kind && !!came && (came === "android") !== isAndroid(kind);
    setRound({ n: 0, fresh });
    setBefore((isAndroid(kind) && (!pairedId || fresh) && appPaired(status)?.id) || null);
  }
  const device = before ? status?.devices.find((d) => d.id === before) : undefined, already = !!device, n = round?.n ?? 0, ask = round?.ask;
  // The page's heading is another one then (also after "Weiteres Gerät koppeln", whose button is gone).
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [already, n, heading]);
  if (!device) return <Way key={n} {...props} fresh={!!round?.fresh} onAnother={() => setRound({ n: n + 1, fresh: true, ask: { kind } })}
    // Back from the question which other device it is: to the one that is paired, and to what the setup was about then.
    toPaired={ask && (() => { if (ask.kind && ask.kind !== kind) onKind(ask.kind); setRound({ n: n + 1, fresh: false }); })} />;
  const title = t("Schon gekoppelt"), lead = t("„{name}“ ist schon mit diesem PC gekoppelt.", { name: device.name });
  return <SetupPage step={step} heading={heading} title={title} lead={lead} leadId={leadId} back={back}
    actions={[{ label: t("Weiteres Gerät koppeln"), quiet: true, run: () => setBefore(null) }, { label: t("Weiter"), run: forward }]}>
    <PairPane sentence={false} buttons={false} view={{ id: "already", title, subtitle: recognisedName(device), lead, leadId, icon: null, progress: null, back: null, next: null, help: null,
      picture: <PairScene name="done" kind={deviceKind(device)} tight />, more: <DeviceLine device={device} /> }} />
  </SetupPage>;
}

const DeviceLine = ({ device }: { device: RemoteDeviceInfo }) => <p className="pairing-note"><span>{recognisedName(device)} · {rightsSummary(device)}</span></p>;

function Way({ step, heading, remote, usage, kind, onKind, pairedId, onPaired, back, forward, onNetwork, fresh, onAnother, toPaired }: PairPageProps & {
  fresh: boolean; onAnother: () => void;
  /** Another device after the first: which one is asked here, and this is the way back from the question. */
  toPaired?: () => void;
}) {
  const { run } = useDeckActions();
  const { status, take } = remote;
  // The device this page opened with; one said here is remembered as well, but its way is under way then.
  const [given] = useState(toPaired ? undefined : kind);
  const off = !!status && (!status.enabled || status.usage === "panel");
  const view = usePairing({
    remote, kind: given, pairedId: fresh ? null : pairedId, onSetUp: forward, finish: t("Weiter"),
    // The settings lie behind the setup: what is missing on the PC is put right here.
    repair: off ? { label: t("Einschalten"), run: () => void applyUsage(run, usage, status, take) } : { label: t("Zur Netzwerkprüfung"), run: onNetwork },
  });
  const chosen = view.kind, device = view.paired?.id;
  useEffect(() => { if (chosen && chosen !== kind) onKind(chosen); }, [chosen, kind, onKind]);
  useEffect(() => { if (device && device !== pairedId) onPaired(device); }, [device, pairedId, onPaired]);

  const android = isAndroid(chosen ?? undefined);
  // The phone on the cable is paired from before: here the setup goes on, it does not open the design.
  const ready = !!view.paired || view.id === "app-already";
  const later: SetupAction = { label: android ? t("App später einrichten") : t("Später koppeln"), quiet: true, run: forward };
  const another: SetupAction = { label: t("Weiteres Gerät koppeln"), quiet: true, run: onAnother };
  const actions = !view.next ? [later] : ready ? [...(view.paired ? [another] : []), { ...view.next, label: t("Weiter") }] : [later, view.next];
  const first = !ready && !view.back;
  return <>
    <SetupPage step={step} heading={heading} title={view.title} lead={<Whole text={view.lead || view.subtitle} />} leadId={view.leadId} back={view.back ?? (view.paired ? back : toPaired ?? back)} actions={actions}
      text={<>
        {first && android && <p className="setup-note">{t("Das Kabel brauchst du nur zum Einrichten und für App-Updates.")}</p>}
        {first && <p className="setup-note setup-aside">{t("Später geht es auch: „Handy & Tablet“ → „Gerät koppeln“.")}</p>}
        {view.paired && <p className="setup-note setup-aside">{t("Rechte änderst du jederzeit: Handy & Tablet → Gerät → Einstellungen → Rechte.")}</p>}
      </>}
      help={view.help && <TroubleshootButton className="text-button" symptom={view.help.symptom} device={view.help.device} via={view.help.via} onShowUsb={view.help.onShowUsb} />}>
      <PairPane view={view} sentence={false} buttons={false} />
    </SetupPage>
    {view.question}
  </>;
}
