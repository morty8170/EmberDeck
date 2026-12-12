// HTTPS with Home Assistant's own (self-signed) certificate, in Settings → Home Assistant. The host reads the certificate
// an https:// address presents ("ha.certificate"); the person compares its fingerprint with the one Home Assistant or
// the browser shows and confirms exactly that certificate ("ha.trust"). The host then accepts it only for this address
// and only while it stays the same; a certificate Windows trusts needs no confirmation (HomeAssistantCertificate.cs).
import { useState } from "react";
import { LoaderCircle, ShieldAlert, ShieldCheck } from "lucide-react";
import { useDeckActions } from "./DeckContext";
import { locale, t } from "./i18n";

export type CertificatePin = { address: string; sha256: string };
type Certificate = CertificatePin & { trusted: boolean; subject: string; issuer: string; validUntil: number };

/** "AB12CD…" as "AB:12:CD:…", the way browsers show a fingerprint. */
export function formatFingerprint(sha256: string): string {
  return sha256.toUpperCase().match(/.{1,2}/g)?.join(":") ?? sha256;
}

function hostOf(address: string): string {
  try { return new URL(address).host.toLowerCase(); } catch { return ""; }
}

export function HaCertificate({ url, pinned, onPinned }: { url: string; pinned?: CertificatePin | null; onPinned: (pin: CertificatePin | null) => void }) {
  const { run, toast } = useDeckActions();
  const [certificate, setCertificate] = useState<Certificate | null>(null);
  const [busy, setBusy] = useState(false);
  const host = hostOf(url);
  // Only what belongs to the address in the field: a confirmation or a read certificate of another address is not shown.
  const pin = pinned && host && hostOf(pinned.address) === host ? pinned : null;
  const shown = certificate && hostOf(certificate.address) === host ? certificate : null;

  const check = async () => {
    setBusy(true);
    try {
      const result = await run<Certificate>("ha.certificate", { url });
      setCertificate(result && typeof result === "object" && typeof result.sha256 === "string" ? result : null);
    } finally { setBusy(false); }
  };
  const trust = async (sha256: string | null) => {
    setBusy(true);
    try {
      const result = await run<{ certificate: CertificatePin | null }>("ha.trust", { url, sha256 });
      if (result && typeof result === "object") {
        onPinned(result.certificate ?? null);
        toast(sha256 ? t("Zertifikat bestätigt. EmberDeck verbindet sich neu.") : t("Bestätigung entfernt."));
      }
    } finally { setBusy(false); }
  };
  const fingerprint = (sha256: string) => <p><small>{t("Fingerabdruck (SHA-256)")}</small><br /><code style={{ wordBreak: "break-all" }}>{formatFingerprint(sha256)}</code></p>;

  return <div className="info-box" role="group" aria-label={t("Zertifikat von Home Assistant")}>
    {pin ? <>
      <strong><ShieldCheck size={16} aria-hidden="true" /> {t("Bestätigtes Zertifikat")}</strong>
      {fingerprint(pin.sha256)}
      <p><small>{t("Bekommt Home Assistant ein neues Zertifikat, muss es hier erneut bestätigt werden.")}</small></p>
    </> : <p>{t("Nutzt Home Assistant ein eigenes (selbst signiertes) Zertifikat, vertraut Windows ihm nicht. EmberDeck kann genau diesem einen Zertifikat vertrauen, nachdem du seinen Fingerabdruck verglichen hast.")}</p>}
    {shown && <>
      <p>{t("Ausgestellt für {subject} von {issuer}, gültig bis {date}.", { subject: shown.subject || "?", issuer: shown.issuer || "?", date: new Date(shown.validUntil).toLocaleDateString(locale()) })}</p>
      {fingerprint(shown.sha256)}
      {shown.trusted ? <p>{t("Windows vertraut diesem Zertifikat. Eine Bestätigung ist nicht nötig.")}</p>
        : pin?.sha256 === shown.sha256 ? <p>{t("Dieses Zertifikat ist bestätigt.")}</p>
          : <p role="alert"><ShieldAlert size={16} aria-hidden="true" /> {t("Windows vertraut diesem Zertifikat nicht. Vergleiche den Fingerabdruck mit dem Zertifikat deiner Home-Assistant-Installation, zum Beispiel im Browser über das Schloss-Symbol. Bestätige nur, wenn er genau übereinstimmt.")}</p>}
    </>}
    <div className="button-row">
      <button className="secondary-button" disabled={busy || !host} onClick={() => void check()}>{busy && <LoaderCircle className="spin" size={16} />}{t("Zertifikat prüfen")}</button>
      {shown && !shown.trusted && pin?.sha256 !== shown.sha256 && <button className="primary-button" disabled={busy} onClick={() => void trust(shown.sha256)}>{t("Diesem Zertifikat vertrauen")}</button>}
      {pin && <button className="secondary-button" disabled={busy} onClick={() => void trust(null)}>{t("Bestätigung entfernen")}</button>}
    </div>
  </div>;
}
