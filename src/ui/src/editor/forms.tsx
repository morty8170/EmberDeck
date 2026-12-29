// What the shelf asks before it can add something: an address, a text, a link, a task. Shared by both editors.
import "../locales/en-editors";
import { useId, useState, type ReactNode } from "react";
import { t } from "../i18n";
import { webAddress } from "./custom/things";

export function UrlForm({ onAnswer, onBack }: { onAnswer: (url: string) => void; onBack: () => void }) {
  const [typed, setTyped] = useState(""), [wrong, setWrong] = useState(false);
  const go = () => { const url = webAddress(typed); if (url) onAnswer(url); else setWrong(true); };
  return <form className="we-form" onSubmit={(event) => { event.preventDefault(); go(); }}>
    <h3>{t("Welche Webseite?")}</h3>
    <label className="we-field"><span>{t("Adresse")}</span><input className="we-input" autoFocus inputMode="url" value={typed} maxLength={2000} placeholder="example.com" autoComplete="off" spellCheck={false} aria-invalid={wrong || undefined} onChange={(event) => { setTyped(event.target.value); setWrong(false); }} /></label>
    {wrong && <p className="we-wrong" role="alert">{t("Das ist keine Webadresse. Sie sieht zum Beispiel so aus: example.com")}</p>}
    <div className="we-starts"><button type="button" className="we-quiet" onClick={onBack}>{t("Zurück")}</button><button type="submit" className="we-quiet we-yes" disabled={!typed.trim()}>{t("Hinzufügen")}</button></div>
  </form>;
}

/** A form of the shelf with one field. `read`: what the step takes, or null for something it cannot. */
export function AskForm({ title, label, wrong: why, read, area, placeholder, children, max = 500, onAnswer, onBack }: {
  title: string; label: string; wrong: string; read: (typed: string) => string | null; /** Several lines. */ area?: boolean; placeholder?: string; children?: ReactNode; max?: number; onAnswer: (value: string) => void; onBack: () => void;
}) {
  const id = useId(), [typed, setTyped] = useState(""), [wrong, setWrong] = useState(false);
  const go = () => { const value = read(typed); if (value === null) setWrong(true); else onAnswer(value); };
  const field = { id, className: "we-input", autoFocus: true, value: typed, maxLength: max, placeholder, autoComplete: "off", spellCheck: false, "aria-invalid": wrong || undefined };
  return <form className="we-form" onSubmit={(event) => { event.preventDefault(); go(); }}>
    <h3>{title}</h3>
    {children}
    <label className="we-field" htmlFor={id}><span>{label}</span>{area ? <textarea {...field} rows={4} onChange={(event) => { setTyped(event.target.value.replace(/[\u2028\u2029]/g, "\n")); setWrong(false); }} />
      : <input {...field} onChange={(event) => { setTyped(event.target.value); setWrong(false); }} />}</label>
    {wrong && <p className="we-wrong" role="alert">{why}</p>}
    <div className="we-starts"><button type="button" className="we-quiet" onClick={onBack}>{t("Zurück")}</button><button type="submit" className="we-quiet we-yes" disabled={!typed.trim()}>{t("Hinzufügen")}</button></div>
  </form>;
}
