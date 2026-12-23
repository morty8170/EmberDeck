// How a connected integration looks in the settings. Until 0.23 a saved key or token showed only an empty input with
// the placeholder "Gespeichert · zum Ersetzen neu eingeben", so a working connection looked like one still to be set
// up. Now a saved secret is a clear "connected" row with "Ersetzen" and "Entfernen"; the input appears only when the
// person wants to replace it (or nothing is saved yet). The secret itself never comes back from the host.
import { useState, type ReactNode } from "react";
import { AlertTriangle, Check, CheckCircle2, CircleDashed, KeyRound, LoaderCircle, Pencil, Trash2, X } from "lucide-react";
import { ConfirmDialog } from "./ConfirmDialog";
import { t } from "./i18n";

/** Same three states and symbols as the checks in Help. Setup and loading stay neutral. */
export function ServiceState({ ok, failed, children }: { ok: boolean; failed?: boolean; children: ReactNode }) {
  const state = failed ? "warn" : ok ? "ok" : "off";
  const Icon = failed ? AlertTriangle : ok ? CheckCircle2 : CircleDashed;
  return <span className={`service-state ${state} state-${state}`} role="status">
    <Icon size={18} aria-hidden="true" />{children}
  </span>;
}

/** Prominent banner at the top of a connected integration (Home Assistant, Discord, Spotify). */
export function ConnectedBanner({ title, detail, children }: { title: string; detail?: ReactNode; children?: ReactNode }) {
  return <div className="connected-banner" role="status">
    <span className="connected-banner-icon" aria-hidden="true"><Check size={20} /></span>
    <span className="connected-banner-text"><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
    {children && <span className="connected-banner-actions">{children}</span>}
  </div>;
}

/** A saved secret as a row: what is saved, and the ways to replace or remove it. Removing deletes it from this PC for
 *  good (it would have to be fetched again), so it asks first (ConfirmDialog). */
export function SavedSecret({ label, detail, busy, onReplace, onRemove, replaceLabel, removeLabel, confirmTitle }: {
  label: string; detail?: string; busy?: boolean; onReplace?: () => void; onRemove?: () => void; replaceLabel?: string; removeLabel?: string;
  /** Question before removing; without it "{label} entfernen?". */
  confirmTitle?: string;
}) {
  const [asking, setAsking] = useState(false);
  return <div className="saved-secret">
    <span className="saved-secret-icon" aria-hidden="true"><KeyRound size={17} /></span>
    <span className="saved-secret-text"><strong>{label}</strong><small>{detail ?? t("Gespeichert in der Windows-Anmeldeinformationsverwaltung.")}</small></span>
    <span className="saved-secret-actions">
      {onReplace && <button className="secondary-button" disabled={busy} onClick={onReplace}><Pencil size={15} />{replaceLabel ?? t("Ersetzen")}</button>}
      {onRemove && <button className="secondary-button" disabled={busy} onClick={() => setAsking(true)}>{busy ? <LoaderCircle className="spin" size={15} /> : <Trash2 size={15} />}{removeLabel ?? t("Entfernen")}</button>}
    </span>
    {asking && onRemove && <ConfirmDialog title={confirmTitle ?? t("{name} entfernen?", { name: label })} label={removeLabel ?? t("Entfernen")}
      detail={t("Der gespeicherte Zugang wird von diesem PC gelöscht. Zum erneuten Verbinden brauchst du ihn noch einmal.")}
      onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); onRemove(); }} />}
  </div>;
}

/** Key, token or secret: a saved one shows as {@link SavedSecret}; the input appears for a new or replacing value. */
export function SecretField({ label, saved, savedLabel, savedDetail, placeholder, busy, onSave, onRemove, saveLabel, type = "password", inputMode }: {
  label: string; saved: boolean; savedLabel?: string; savedDetail?: string; placeholder?: string; busy: boolean;
  onSave: (value: string) => void; onRemove?: () => void; saveLabel?: string; type?: string; inputMode?: "numeric" | "text";
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  if (saved && !editing) return <SavedSecret label={savedLabel ?? t("{label} hinterlegt", { label })} detail={savedDetail} busy={busy}
    onReplace={() => { setValue(""); setEditing(true); }} onRemove={onRemove} confirmTitle={t("{name} entfernen?", { name: label })} />;
  return <>
    <label className="field">{label}<input type={type} inputMode={inputMode} autoComplete="off" spellCheck={false} value={value}
      placeholder={placeholder ?? (saved ? t("Neuen Wert eingeben") : t("Nicht hinterlegt"))} onChange={(e) => setValue(e.target.value)} /></label>
    <div className="button-row">
      <button className="primary-button" disabled={busy || !value.trim()} onClick={() => { onSave(value.trim()); setValue(""); setEditing(false); }}>
        {busy ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />}{saveLabel ?? t("Speichern und prüfen")}</button>
      {saved && <button className="secondary-button" disabled={busy} onClick={() => { setEditing(false); setValue(""); }}><X size={16} />{t("Abbrechen")}</button>}
    </div>
  </>;
}
