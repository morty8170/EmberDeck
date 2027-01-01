// The switch for clips on a phone or tablet, behind a clip key: while the last seconds are off a tap opens it, while they are kept a long press.
// Loaded with the first one. Which of the three it is the PC says (CaptureForDevices.cs), and checks it again when something is sent:
// - Somebody at the PC has said yes before: one question, then they are on again as they were there, or off.
// - Nobody has yet, or EmberDeck crashed the last time: what clips are, how to switch them on at the PC, and "Am PC fragen", which brings up
//   the PC's own question. The yes is given there, where it says what is on a clip.
import { useEffect, useRef, useState } from "react";
import { History } from "lucide-react";
import { ConfirmDialog } from "../ConfirmDialog";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import "../locales/en-device-clips";
import type { useWidgetArgs } from "../widgetContext";
import { useDirectGuard } from "../widgets/pcDirect";
import { WidgetSheet } from "../widgets/sheet/WidgetSheet";
import type { CaptureState, DeviceClips as Answer } from "./captureTypes";
import { captureWords, lengthText } from "./captureWords";
import "./deviceClips.css";

const isOn = () => t("Clips sind an. Zum Ausschalten hältst du die Clip-Taste gedrückt.");
/** Why nothing was switched. */
const refused = ({ error }: Answer) => error === "tooFast" ? captureWords.wait()[0] : error === "often" ? t("Dieses Gerät hat gerade sehr viel aufgenommen. Später geht es weiter.") : t("Das geht nur am PC.");

/** `seconds`: of the key it was opened with. `onDone`: something may have changed, ask the PC again. */
export function DeviceClips({ replay, seconds, args, onDone, onClose }: { replay: CaptureState["replay"]; seconds: number; args: ReturnType<typeof useWidgetArgs>; onDone: () => void; onClose: () => void }) {
  const { run, toast, worked } = useDeckActions(), guard = useDirectGuard(), off = replay.state === "off", [first] = useState(off);
  const [asked, setAsked] = useState<Answer | null>(null), [asking, setAsking] = useState(false), done = useRef(false);
  // Switched at the PC meanwhile: nothing left to answer here.
  useEffect(() => {
    if (off === first || done.current) return;
    done.current = true;
    if (!off) toast(isOn());
    onClose();
  }, [off, first, toast, onClose]);
  /** Null: not sent, or the PC refused in its own words, which stand as a message already. */
  const send = async (mode: "ask" | "last" | "off") => guard("capture.replay", "pcControl") ? await Promise.resolve(run("capture.replay", args({ mode }, ["mode"]))) as Answer | undefined ?? null : null;
  const change = async (mode: "last" | "off") => {
    done.current = true;
    onClose();
    const answer = await (mode === "last" ? send("last") : send("off"));
    // On: these words alone say how they are switched off again.
    if (answer?.ok && mode === "off") worked(t("Clips sind aus."));
    else if (answer) toast(answer.ok ? isOn() : refused(answer));
    onDone();
  };
  const long = Math.max(replay.holds, seconds), last = long === 60 ? t("die letzte Minute") : t("die letzten {length}", { length: lengthText(long) });
  if (!first) return <ConfirmDialog icon={<History size={22} />} title={t("Clips ausschalten?")} detail={t("Der PC hält dann nichts mehr bereit. Du kannst sie hier wieder einschalten.")} label={t("Ausschalten")} danger={false}
    onCancel={onClose} onConfirm={() => void change("off")} />;
  if (replay.asked && replay.reason !== "crashed") return <ConfirmDialog icon={<History size={22} />} title={t("Clips einschalten?")} label={t("Einschalten")} danger={false}
    detail={t("Der PC hält dann {last} bereit, immer oder nur in Spielen, wie du es am PC gewählt hast.", { last })} onCancel={onClose} onConfirm={() => void change("last")} />;
  const ask = async () => { setAsking(true); setAsked(await send("ask")); setAsking(false); onDone(); };
  return <WidgetSheet title={t("Clips einschalten")} icon={<History size={20} />} onClose={onClose}
    // What became of it stands beside the button: on a phone held sideways the text above scrolls.
    foot={<div className="clips-foot"><p role="status">{!asked ? "" : asked.ok ? t("Antworte am PC. Ist dort noch etwas offen, kommt die Frage danach.") : asked.error === "hidden" ? t("EmberDeck ist am PC gerade nicht zu sehen. Öffne es dort, oder nimm den Weg oben.")
      : asked.error === "busy" ? t("Der PC fragt schon. Antworte dort.") : asked.error === "declined" ? t("Am PC kam kein Ja. Frag in ein paar Minuten noch einmal.") : refused(asked)}</p>
      <button type="button" className="primary-button" disabled={asking} onClick={() => void ask()}>{asked ? t("Nochmal fragen") : t("Am PC fragen")}</button></div>}>
    <div className="clips-how">
      <p>{replay.reason === "crashed" ? t("Beim letzten Einschalten ist EmberDeck abgestürzt. Deshalb schaltest du Clips am PC wieder ein.")
        : t("Ein Clip ist ein Video von dem, was am PC gerade passiert ist. Der PC hält dafür {last} bereit und speichert sie, wenn du tippst. Das erste Ja dazu gibst du am PC.", { last })}</p>
      <h3>{t("So geht es am PC")}</h3>
      <ol><li>{t("Öffne am PC in EmberDeck „Einstellungen“ und dort „Aufnahme“.")}</li><li>{t("Wähle bei „Letzte Sekunden bereithalten“: „Nur in Spielen“ oder „Immer“.")}</li></ol>
      <p>{t("Oder lass den PC fragen: Dann steht die Frage dort auf dem Dashboard.")}</p>
    </div>
  </WidgetSheet>;
}
