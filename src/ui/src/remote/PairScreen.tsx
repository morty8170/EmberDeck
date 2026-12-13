// Pairing a phone or tablet with the PC (decision A6). Opened from the QR code, the page already holds the secret (read
// from #pair= and removed from the address at start, pairing.ts); otherwise the short code from the PC is typed in.
// The device's name is pre-filled ("iPhone", "iPad", "Android"); while the PC asks for confirmation both screens show the
// same six digits. On an iPhone or iPad in Safari the page first asks to add it to the home screen: the home-screen app
// keeps its own storage, so the pairing has to happen there (with the short code).
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link2, LoaderCircle, Share, SquarePlus, TriangleAlert } from "lucide-react";
import { BrandMark } from "../Splash";
import { t } from "../i18n";
import { b64u } from "./protocol";
import { defaultDeviceName, needsHomeScreen, type DeviceInfo } from "./device";
import { OldBrowserNotice } from "./DeviceSheet";
import { decodeManualCode, formatManualCode } from "./pairing";
import type { RemoteLink } from "./remoteLink";
import { useLinkState } from "./useLink";

const NAME_MAX = 40;
/** The shape of the short code (four groups of four characters), the same in every language. */
const codeShape = "XXXX-XXXX-XXXX-XXXX";

export function PairScreen({ link, secret: qrSecret, device, onSecretUsed, cable = false }: {
  link: RemoteLink; secret: string | null; device: DeviceInfo;
  /** The QR secret went to the PC: the page drops it (single-use; a new screen must not offer it again). */
  onSecretUsed?: () => void;
  /** Opened over the USB cable (localhost): EmberDeck's assistant put the one-time secret there, so it pairs at once. */
  cable?: boolean;
}) {
  const state = useLinkState();
  const [guideDone, setGuideDone] = useState(false);
  const [name, setName] = useState(() => defaultDeviceName(device) ?? t("Mein Gerät"));
  // The QR secret is single-use: once sent, only the short code remains (for a refused or cancelled attempt).
  const [secret, setSecret] = useState(qrSecret);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const problem = state?.problem ?? null;
  useEffect(() => { if (problem === "refused") setSecret(null); }, [problem]);
  // Over the cable nothing needs typing: the PC still asks for its own confirmation with the comparison code.
  const sent = useRef(false);
  useEffect(() => {
    if (!cable || !qrSecret || sent.current) return;
    sent.current = true;
    setSecret(null);
    onSecretUsed?.();
    link.pair(qrSecret, name.trim().slice(0, NAME_MAX) || t("Mein Gerät"));
  }, [cable, qrSecret, link, name, onSecretUsed]);
  if (needsHomeScreen(device) && !guideDone) return <HomeScreenGuide onContinue={() => setGuideDone(true)} />;
  // No endless spinner: the PC runs another version (reload first), or it did not answer an attempt (asleep, not reachable).
  const stuck = state?.pairing && !state.compare
    ? state.state === "outdated" ? "outdated" : state.state === "closed" && state.attemptsFailed > 0 ? "noAnswer" : null
    : null;
  if (state?.pairing) return <main className="remote-pair" aria-busy={!state.compare && !stuck}>
    <BrandMark size={44} />
    {state.compare ? <>
      <h1>{t("Vergleichscode")}</h1>
      <p className="remote-compare" aria-label={state.compare.split("").join(" ")}>{state.compare.slice(0, 3)} {state.compare.slice(3)}</p>
      <p>{t("Zeigt der PC dieselben Ziffern? Dann bestätige die Kopplung dort.")}</p>
    </> : stuck === "outdated" ? <>
      <p className="remote-pair-problem" role="alert"><TriangleAlert size={17} aria-hidden="true" />{t("EmberDeck auf dem PC wurde aktualisiert. Bitte diese Seite neu laden und dann koppeln.")}</p>
      <button className="primary-button" onClick={() => location.reload()}>{t("Neu laden")}</button>
    </> : stuck === "noAnswer" ? <>
      <LoaderCircle size={28} className="spin" aria-hidden="true" />
      <p className="remote-pair-problem" role="alert"><TriangleAlert size={17} aria-hidden="true" />{t("Der PC antwortet gerade nicht. Ist er wach, läuft EmberDeck dort und ist das Koppeln noch geöffnet?")}</p>
    </> : <>
      <LoaderCircle size={28} className="spin" aria-hidden="true" />
      <p>{t("Verbinde mit dem PC …")}</p>
    </>}
    {/* The PC may not answer (asleep, the code closed there): back to the form, the code can be typed again. */}
    <button className="secondary-button" onClick={() => { setSecret(null); link.forget(); }}>{t("Abbrechen")}</button>
  </main>;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const shown = name.trim().slice(0, NAME_MAX);
    if (!shown) { setError(t("Bitte einen Namen für dieses Gerät eingeben.")); return; }
    let pairSecret = secret;
    if (!pairSecret) {
      const bytes = decodeManualCode(code);
      if (!bytes) { setError(t("Der Code hat 16 Zeichen, zum Beispiel ABCD-EFGH-JKMN-PQRS.")); return; }
      pairSecret = b64u(bytes);
    } else { setSecret(null); onSecretUsed?.(); }
    setError("");
    link.pair(pairSecret, shown);
  };
  return <main className="remote-pair">
    <BrandMark size={44} />
    <h1>{t("Mit dem PC koppeln")}</h1>
    <OldBrowserNotice />
    {problem === "removed" && <p className="remote-pair-problem" role="alert"><TriangleAlert size={17} aria-hidden="true" />{t("Gerät wurde entfernt – neu koppeln")}</p>}
    {problem === "refused" && <p className="remote-pair-problem" role="alert"><TriangleAlert size={17} aria-hidden="true" />
      {t("Kopplung nicht möglich: Der Code ist abgelaufen, schon benutzt oder wurde am PC abgelehnt. Am PC einen neuen Code öffnen.")}</p>}
    <form onSubmit={submit} noValidate>
      <label>{t("Name dieses Geräts")}
        <input type="text" value={name} maxLength={NAME_MAX} autoComplete="off" onChange={(event) => setName(event.target.value)} />
      </label>
      {secret
        ? <p className="remote-pair-qr"><Link2 size={17} aria-hidden="true" />{t("QR-Code erkannt. Tippe auf „Koppeln“ und bestätige am PC.")}</p>
        : <label>{t("Code vom PC")}
          <input type="text" value={code} inputMode="text" autoCapitalize="characters" autoComplete="one-time-code" spellCheck={false}
            placeholder={codeShape} onChange={(event) => setCode(formatManualCode(event.target.value))} />
        </label>}
      {error && <p className="remote-pair-error" role="alert">{error}</p>}
      <button type="submit" className="primary-button">{t("Koppeln")}</button>
    </form>
    {!secret && <p className="muted">{t("Den Code zeigt der PC unter Einstellungen → Handy & Tablet → Gerät koppeln.")}</p>}
  </main>;
}

/** iPhone and iPad in Safari: add the page to the home screen first, then pair there with the short code. */
function HomeScreenGuide({ onContinue }: { onContinue: () => void }) {
  return <main className="remote-pair remote-guide">
    <BrandMark size={44} />
    <h1>{t("Erst zum Home-Bildschirm")}</h1>
    <p>{t("Auf iPhone und iPad läuft EmberDeck am besten als App vom Home-Bildschirm: ohne Browserleiste und mit eigener Kopplung.")}</p>
    <ol>
      <li><Share size={20} aria-hidden="true" /><span>{t("In Safari auf „Teilen“ tippen.")}</span></li>
      <li><SquarePlus size={20} aria-hidden="true" /><span>{t("„Zum Home-Bildschirm“ wählen und hinzufügen.")}</span></li>
      <li><BrandMark size={20} /><span>{t("EmberDeck dort öffnen und mit dem kurzen Code vom PC koppeln.")}</span></li>
    </ol>
    <button className="secondary-button" onClick={onContinue}>{t("Im Browser fortfahren")}</button>
  </main>;
}
