// An EmberDeck update that waits on the PC, on a phone or tablet with the right "PC-Aktionen": who only uses EmberDeck here
// never sees the PC's own notice. The PC offers it (Snapshot.updateOffer, host RemoteUpdateOffer) once it is downloaded and
// verified and does not come by itself; the card confirms exactly that version. "Später" counts for this device and this
// version until the next morning, and a tap beside the card says the same. It stands in the middle, the dashboard behind it
// darker and out of focus (updateCard.css). Still no dialog (HintCard.tsx): it takes no focus and steps aside for whatever
// needs the screen.
//
// What it shows follows the PC, so nothing can hang: while the PC installs, its state says so; then it ends the link, and
// ConnectionState.tsx goes on. A start that did not happen says why and is offered once more.
import "../locales/en-device-update";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { evenRow } from "../evenRow";
import { HintCard } from "../HintCard";
import { t } from "../i18n";
import { confirmArmMs } from "../twoStep";
import type { UpdateOffer } from "../types";
import { updatingText } from "./ConnectionState";
import { useLink } from "./useLink";
import "./updateCard.css";

/** The PC took the update but neither its state nor the link says more, or a refusal was read: back to what the PC offers. */
export const SETTLE_MS = 20_000;

/** A version put off on this device, and until when (ms since 1970). */
interface Later { version: string; until: number }
const laterKey = () => `emberdeck.remote.update.${location.origin}`;
/** The next day, once the night is over. */
const nextMorning = () => { const day = new Date(); day.setDate(day.getDate() + 1); return day.setHours(5, 0, 0, 0); };
function readLater(): Later | null {
  try {
    const saved = JSON.parse(localStorage.getItem(laterKey()) ?? "null") as Later | null;
    // (A time further ahead than any "Später" comes from a clock that was wrong.)
    return saved && saved.until > Date.now() && saved.until <= nextMorning() ? saved : null;
  } catch { return null; }
}

export function UpdateCard({ offer }: { offer?: UpdateOffer }) {
  const link = useLink();
  const { run, worked } = useDeckActions();
  const [later, setLater] = useState(readLater);
  // This device's own tap, until the PC's answer ("sent") and until its state or the link says more ("taken").
  const [asked, setAsked] = useState<"sent" | "taken" | null>(null);
  const [refused, setRefused] = useState<{ version: string; why: string } | null>(null);

  const installing = !!asked || offer?.state === "installing";
  const why = !installing && refused && (!offer || offer.version === refused.version) ? refused.why : null;
  const shown = !!asked || !!why || (!!offer && offer.version !== later?.version);

  // A tap meant for what was here a moment ago (the dashboard as the card appears, a sheet that just closed) answers nothing.
  const elsewhere = useRef(0);
  useEffect(() => { if (shown) elsewhere.current = performance.now(); }, [shown]);
  useEffect(() => {
    const touched = (event: PointerEvent) => { if (!(event.target as Element).closest(".device-update, .hint-backdrop")) elsewhere.current = performance.now(); };
    document.addEventListener("pointerdown", touched, true);
    return () => document.removeEventListener("pointerdown", touched, true);
  }, []);
  const tap = (answer: () => void) => () => { if (performance.now() - elsewhere.current >= confirmArmMs) answer(); };
  useEffect(() => { link?.setUpdating?.(installing); }, [link, installing]);
  // The PC's state has taken over from the tap.
  if (asked === "taken" && offer?.state === "installing") setAsked(null);
  useEffect(() => {
    if (asked !== "taken" && !refused) return;
    const timer = window.setTimeout(() => { setAsked(null); setRefused(null); }, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [asked, refused]);
  useEffect(() => {
    if (!later) return;
    const timer = window.setTimeout(() => setLater(null), later.until - Date.now());
    return () => window.clearTimeout(timer);
  }, [later]);
  // The buttons were gone while the PC was asked: the keyboard goes on where it was.
  const last = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (why && document.activeElement === document.body) last.current?.focus({ preventScroll: true }); }, [why]);

  if (!shown) return null;

  const install = () => {
    if (!offer) return;
    const { version } = offer;
    setRefused(null);
    setAsked("sent");
    const failed = (why: string) => {
      // The link ended, which is what an update that runs does.
      if (link && link.get().state !== "open") return;
      setAsked(null);
      setRefused({ version, why });
    };
    void run("update.install", { version }, { failed }).then((taken) => { if (taken) setAsked("taken"); });
  };
  const putOff = () => {
    setRefused(null);
    if (!offer || installing) return;
    const next = { version: offer.version, until: nextMorning() };
    try { localStorage.setItem(laterKey(), JSON.stringify(next)); } catch { /* storage unavailable: until the link is built again */ }
    setLater(next);
    worked(t("EmberDeck erinnert dich morgen wieder."));
  };

  const title = installing ? t("EmberDeck wird aktualisiert …") : why ? t("Update nicht gestartet") : t("EmberDeck {version} ist bereit", { version: offer!.version });
  const text = installing ? updatingText(offer?.confirm)
    : why ? t(why)
    : offer!.state === "failed" ? offer!.confirm ? t("Beim letzten Mal hat es nicht geklappt. Windows fragt am PC nach: Bitte dort „Ja“ wählen.")
      : t("Beim letzten Mal hat es nicht geklappt. Du kannst es noch einmal versuchen.")
    : offer!.confirm ? t("Das Update ist schon geladen. Windows fragt danach am PC einmal nach.")
    : t("Das Update ist schon geladen. EmberDeck startet dabei kurz neu.");
  const names = offer ? [t("Später"), t("Jetzt installieren")] : [t("Schließen")];
  return <HintCard className="device-update" label={title} backdrop onBeside={tap(putOff)} onDismiss={putOff} actions={!installing && <div className="even-row" style={evenRow(names)}>
    <button ref={offer ? undefined : last} className="secondary-button" onClick={tap(putOff)}>{names[0]}</button>
    {offer && <button ref={last} className="primary-button" onClick={tap(install)}>{names[1]}</button>}
  </div>}>
    <h2>{installing ? <LoaderCircle className="spin" size={20} aria-hidden="true" /> : <RefreshCw size={20} aria-hidden="true" />}{title}</h2>
    <p>{text}</p>
  </HintCard>;
}
