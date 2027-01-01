// Pairing a phone or tablet with the PC (decision A6). Opened from the QR code, the page already holds the secret (read
// from #pair= and removed from the address at start, pairing.ts); otherwise the short code from the PC is typed in.
// The device's name is pre-filled ("iPhone", "iPad", "Android"); while the PC asks for confirmation both screens show the
// same six digits. On an iPhone or iPad in Safari the page first asks to add it to the home screen: the home-screen app
// keeps its own storage, so the pairing has to happen there. The app photographs the PC's QR code (qrPhoto.ts), or the short
// code is typed in. An Android device pairs only in the
// EmberDeck app (opened by the PC over the cable, or with the short code inside the app); a browser there shows the way to
// it instead of the form (AndroidApp.tsx).
// Safari can leave a new WebSocket hanging after the page was in the background, as it is behind the camera. Only a page
// loaded anew gets out of that, so the pairing then waits in heldPair.ts for one reload.
import "../locales/en-webapp";
import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Camera, Link2, LoaderCircle, TriangleAlert } from "lucide-react";
import { BrandMark } from "../Splash";
import { t } from "../i18n";
import { lazyModule, lazyPart } from "../lazyPart";
import { androidBrowser, appBridge } from "./appBridge";
import { b64u } from "./protocol";
import { pageAnswers } from "./ConnectionState";
import { defaultDeviceName, needsHomeScreen, type DeviceInfo } from "./device";
import { OldBrowserNotice } from "./DeviceSheet";
import { holdPair, NAME_MAX, type HeldPair } from "./heldPair";
import { HomeScreenGuide } from "./HomeScreenGuide";
import { codeCaret, decodeManualCode, formatManualCode, ICON_SEARCH } from "./pairing";
import { usePairStep } from "./pairStep";
import { PcHelp } from "./PcHelp";
import { PhotoPicture } from "./PhotoPicture";
import type { PhotoProblem } from "./qrPhoto";
import { refreshStart } from "./road";
import type { PairReason, RemoteLink } from "./remoteLink";
import { useLinkState } from "./useLink";

/** Only a browser on Android shows it: not part of what an iPhone, an iPad or the app loads. */
const AndroidAppPage = lazyPart(() => import("./AndroidApp").then((m) => m.AndroidAppPage));
/** Finding a QR code on a photo, with the first photo and never before: a paired device has no use for it. */
const photoReader = lazyModule(() => import("./qrPhoto"), { nearPcOnly: true });

/** What went wrong with a refused pairing and what to do next (3.3); without a reason the general sentence. */
function refusedText(reason: PairReason | null | undefined): string {
  switch (reason) {
    case "closed": return t("Der Code gilt nicht mehr: Er ist abgelaufen, wurde schon benutzt oder das Koppeln am PC wurde geschlossen. Am PC unter Einstellungen → Handy & Tablet → Gerät koppeln einen neuen Code öffnen.");
    case "declined": return t("Die Kopplung wurde am PC abgelehnt oder dort nicht rechtzeitig bestätigt. Neu koppeln und am PC bestätigen, wenn er dieselben Ziffern zeigt.");
    case "wrong": return t("Der Code passt nicht zu diesem PC. Den Code vom PC noch einmal genau abtippen oder am PC einen neuen öffnen.");
    case "locked": return t("Zu viele falsche Versuche. Am PC das Koppeln schließen und neu öffnen, dann den neuen Code nehmen.");
    case "handover": return t("Der Wechsel auf unterwegs hat nicht geklappt. Öffne EmberDeck noch einmal wie gewohnt – oder kopple hier mit dem kurzen Code vom PC.");
    default: return t("Kopplung nicht möglich: Der Code ist abgelaufen, schon benutzt oder wurde am PC abgelehnt. Am PC einen neuen Code öffnen.");
  }
}

/** "again": no code on the photo before it either. "unread": the reader itself could not be loaded. */
function photoText(problem: PhotoProblem | "again" | "unread", standalone: boolean): string {
  switch (problem) {
    // Mostly the written code was photographed. Missed once more, the QR code may be on it, but too small.
    case "none": return t("Auf dem Foto ist kein QR-Code. Er ist das Quadrat neben dem Code.");
    case "again": return t("Immer noch kein QR-Code. Geh näher heran.");
    case "unread": return t("Das konnte nicht geladen werden. Prüfe die Verbindung zum PC.");
    case "other": return t("Das ist nicht der Code von EmberDeck. Fotografiere den, den der PC gerade zeigt.");
    // An icon keeps the address it was made with, so a PC at a new one needs a new icon.
    case "address": return standalone ? t("Dieser Code gehört zu einer anderen Adresse. Lösche dieses EmberDeck-Symbol und scanne den Code mit der Kamera-App.")
      : t("Dieser Code gehört zu einer anderen Adresse. Scanne ihn mit der Kamera-App.");
    case "unreadable": return t("Das Bild ließ sich nicht öffnen.");
  }
}

/** A socket that says nothing for this long hangs, or the PC is away. */
export const PAIR_CONNECT_MS = 5_000;
const loadAnew = () => { void refreshStart().finally(() => location.reload()); };
/** The shape of the short code (four groups of four characters), the same in every language. */
const codeShape = "XXXX-XXXX-XXXX-XXXX";

export function PairScreen({ link, secret: qrSecret, device, onSecretUsed, cable = false, held = null, reload = loadAnew, answers = pageAnswers }: {
  link: RemoteLink; secret: string | null; device: DeviceInfo;
  /** The QR secret went to the PC: the page drops it (single-use; a new screen must not offer it again). */
  onSecretUsed?: () => void;
  /** Opened over the USB cable (127.0.0.1): EmberDeck's assistant put the one-time secret there, so it pairs at once. */
  cable?: boolean;
  /** What waited for this page over a reload (heldPair.ts). */
  held?: HeldPair | null;
  /** Loads the page anew, as the PC has it now; whether the PC answers at all (tests pass their own). */
  reload?: () => void; answers?: () => Promise<boolean>;
}) {
  const state = useLinkState();
  const [guideDone, setGuideDone] = useState(held?.go === true);
  const [name, setName] = useState(() => held?.name ?? defaultDeviceName(device) ?? t("Mein Gerät"));
  // The QR secret is single-use: once sent, only the short code remains (for a refused or cancelled attempt).
  const [secret, setSecret] = useState(qrSecret ?? (held && !held.go ? held.secret : null));
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const problem = state?.problem ?? null;
  useEffect(() => { if (problem === "refused") setSecret(null); }, [problem]);
  // What went to the PC, for the one reload a hanging socket may need.
  const tried = useRef<Omit<HeldPair, "go"> | null>(held?.go ? held : null);
  const pairWith = (pairSecret: string, called: string) => {
    tried.current = { secret: pairSecret, name: called, again: false };
    setError("");
    link.pair(pairSecret, called);
  };
  // Over the cable nothing needs typing: the PC still asks for its own confirmation with the comparison code.
  const sent = useRef(false);
  // Perhaps Android, perhaps a Linux computer with a touch screen (device.ts): the page on the app has a way out.
  const unsure = device.maybeAndroid === true && appBridge() === null;
  const [notAndroid, setNotAndroid] = useState(false);
  const appOnly = androidBrowser(device) || (unsure && !notAndroid);
  useEffect(() => {
    if (appOnly || !cable || !qrSecret || sent.current) return;
    sent.current = true;
    setSecret(null);
    onSecretUsed?.();
    link.pair(qrSecret, name.trim().slice(0, NAME_MAX) || t("Mein Gerät"));
  }, [appOnly, cable, qrSecret, link, name, onSecretUsed]);
  // Back from the reload it needed: the pairing goes on by itself.
  useEffect(() => {
    if (!held?.go || sent.current) return;
    sent.current = true;
    link.pair(held.secret, held.name);
  }, [held, link]);

  const apple = device.platform === "iphone" || device.platform === "ipad";
  const guide = needsHomeScreen(device) && !guideDone;
  usePairStep(apple ? guide ? "home" : "code" : null, !appOnly && !state?.pairing, () => {
    if (secret) holdPair({ secret, name, go: false, again: false }, Date.now());
    reload();
  });

  // No answer to the very first word, neither the number nor a refusal: the socket hangs, or the PC is away.
  const silent = !!state?.pairing && !state.compare && state.state === "connecting" && state.attemptsFailed === 0;
  const [hangs, setHangs] = useState(false);
  useEffect(() => {
    if (!silent || cable || appBridge()) return;
    let live = true;
    const timer = window.setTimeout(() => void (async () => {
      const pair = tried.current;
      const helps = !!pair && !pair.again && await answers();
      if (!live) return;
      if (helps && holdPair({ ...pair!, go: true, again: true }, Date.now())) reload(); else setHangs(true);
    })(), PAIR_CONNECT_MS);
    return () => { live = false; window.clearTimeout(timer); setHangs(false); };
  }, [silent, cable, answers, reload]);

  // ---- The photo of the PC's code ----
  const picker = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  // What was wrong with the last photo: said in the place of the sentence below the picture, right above the button.
  const [missed, setMissed] = useState<PhotoProblem | "again" | "unread" | null>(null);
  // Whether the page went to the background while the camera was open.
  const left = useRef(false);
  useEffect(() => {
    const note = () => { if (document.visibilityState === "hidden") left.current = true; };
    document.addEventListener("visibilitychange", note);
    return () => document.removeEventListener("visibilitychange", note);
  }, []);
  const onPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setReading(true);
    setError("");
    const result = await photoReader().then(({ readPhoto }) => readPhoto(file, location.origin), () => null);
    const secretRead = result && "secret" in result ? result.secret : null;
    // Never loaded anew without the PC: the browser's own error page would take the place of this one.
    const anew = !!secretRead && left.current && await answers();
    setReading(false);
    if (!result) { setMissed("unread"); return; }
    if ("problem" in result) { setMissed(result.problem === "none" && (missed === "none" || missed === "again") ? "again" : result.problem); return; }
    setMissed(null);
    const called = name.trim().slice(0, NAME_MAX) || (defaultDeviceName(device) ?? t("Mein Gerät"));
    if (anew && holdPair({ secret: result.secret, name: called, go: true, again: true }, Date.now())) { reload(); return; }
    pairWith(result.secret, called);
  };

  // What is wrong stands below the form, or above it for a photo: on a small screen it comes into sight.
  const says = useRef<HTMLDivElement>(null), shot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (error) says.current?.scrollIntoView?.({ block: "nearest" }); }, [error]);
  useLayoutEffect(() => { if (missed) shot.current?.scrollIntoView?.({ block: "nearest" }); }, [missed]);

  // ---- The typed code: a character corrected in the middle leaves the cursor there ----
  const codeField = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const onCode = ({ currentTarget: field }: ChangeEvent<HTMLInputElement>) => {
    const next = formatManualCode(field.value), at = field.selectionStart ?? field.value.length;
    caret.current = at < field.value.length ? codeCaret(next, field.value.slice(0, at).replace(/[^0-9a-z]/gi, "").length) : null;
    setCode(next);
    setError("");
    setMissed(null);
  };
  useLayoutEffect(() => {
    if (caret.current === null) return;
    codeField.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  if (appOnly) return <AndroidAppPage why={state?.pairReason === "handover" ? "handover" : problem ? "unpaired" : undefined}
    onOther={unsure ? () => setNotAndroid(true) : undefined} />;
  if (guide) return <HomeScreenGuide platform={device.platform} fromIcon={location.search === ICON_SEARCH} onContinue={() => setGuideDone(true)} />;
  // No endless spinner: the PC runs another version (reload first), or it did not answer an attempt (asleep, not reachable).
  const stuck = state?.pairing && !state.compare
    ? state.state === "outdated" ? "outdated" : hangs || state.attemptsFailed > 0 ? "noAnswer" : null
    : null;
  if (state?.pairing) return <main className="remote-pair" aria-busy={!state.compare && !stuck}>
    <BrandMark size={44} />
    {state.compare ? <>
      <h1>{t("Vergleichscode")}</h1>
      <p className="remote-compare" aria-label={state.compare.split("").join(" ")}>{state.compare.slice(0, 3)} {state.compare.slice(3)}</p>
      <p>{t("Zeigt der PC dieselben Ziffern? Dann bestätige die Kopplung dort.")}</p>
    </> : stuck === "outdated" ? <>
      <p className="remote-pair-problem" role="alert"><TriangleAlert size={17} aria-hidden="true" />{t("EmberDeck auf dem PC wurde aktualisiert. Bitte diese Seite neu laden und dann koppeln.")}</p>
      <button className="primary-button" onClick={reload}>{t("Neu laden")}</button>
    </> : stuck === "noAnswer" ? <>
      <LoaderCircle size={28} className="spin" aria-hidden="true" />
      <p className="remote-pair-problem" role="alert"><TriangleAlert size={17} aria-hidden="true" />{t("Der PC antwortet gerade nicht. Ist er wach, läuft EmberDeck dort und ist das Koppeln noch geöffnet?")}</p>
      <PcHelp />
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
    let pairSecret = secret;
    if (!pairSecret) {
      const bytes = decodeManualCode(code);
      if (!bytes) { setError(t("Der Code hat 16 Zeichen, zum Beispiel ABCD-EFGH-JKMN-PQRS.")); return; }
      pairSecret = b64u(bytes);
    }
    if (!shown) { setError(t("Bitte einen Namen für dieses Gerät eingeben.")); return; }
    if (secret) { setSecret(null); onSecretUsed?.(); }
    pairWith(pairSecret, shown);
  };
  const photo = apple && !secret;
  return <main className="remote-pair">
    <div className="remote-pair-told">
      <BrandMark size={44} />
      <h1>{t("Mit dem PC koppeln")}</h1>
      <OldBrowserNotice />
      {/* 4403 from the PC: removed there, expired, or never known (a saved pairing from another PC or data folder) – the PC
          cannot tell these apart, so the text does not claim a removal. */}
      {problem === "removed" && <p className="remote-pair-problem" role="alert"><TriangleAlert size={17} aria-hidden="true" />{t("Nicht mit diesem PC gekoppelt – neu koppeln")}</p>}
      {problem === "refused" && <p className="remote-pair-problem" role="alert"><TriangleAlert size={17} aria-hidden="true" />
        {refusedText(state?.pairReason)}</p>}
      {problem === "refused" && <PcHelp />}
      {photo && <div ref={shot} className="remote-pair-shot">
        <PhotoPicture />
        {missed ? <p className="remote-pair-error" role="alert"><TriangleAlert size={17} aria-hidden="true" /><span>{photoText(missed, device.standalone)}</span></p>
          : <p>{t("Fotografiere am PC das Quadrat im Rahmen.")}</p>}
      </div>}
    </div>
    <form onSubmit={submit} noValidate>
      {photo && <>
        <button type="button" className="primary-button" aria-busy={reading} onClick={() => { left.current = false; if (!reading) picker.current?.click(); }}>
          {reading ? <LoaderCircle size={19} className="spin" aria-hidden="true" /> : <Camera size={19} aria-hidden="true" />}{missed && missed !== "address" ? t("Erneut versuchen") : t("QR-Code fotografieren")}</button>
        {/* No camera is asked for by name: some Home Screen apps show it black, and the library works everywhere. */}
        <input ref={picker} type="file" accept="image/*" hidden onChange={(event) => void onPhoto(event)} />
        <p className="remote-pair-or">{t("oder eintippen")}</p>
      </>}
      {secret
        ? <p className="remote-pair-qr"><Link2 size={17} aria-hidden="true" />{t("QR-Code erkannt. Tippe auf „Koppeln“ und bestätige am PC.")}</p>
        : <label>{t("Code vom PC")}
          <input ref={codeField} type="text" value={code} inputMode="text" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go"
            placeholder={codeShape} onChange={onCode} />
        </label>}
      <label>{t("Name dieses Geräts")}
        <input type="text" value={name} maxLength={NAME_MAX} autoComplete="off" autoCorrect="off" enterKeyHint="go" onChange={(event) => setName(event.target.value)} />
      </label>
      <button type="submit" className={photo ? "secondary-button" : "primary-button"}>{t("Koppeln")}</button>
    </form>
    {/* What is wrong takes the place of the hint: the same room either way, so nothing above it moves. */}
    <div ref={says} className="remote-pair-say">{error ? <p className="remote-pair-error" role="alert"><TriangleAlert size={17} aria-hidden="true" /><span>{error}</span></p>
      : !secret && <p>{t("Den Code zeigt der PC unter Einstellungen → Handy & Tablet → Gerät koppeln.")}</p>}</div>
  </main>;
}
