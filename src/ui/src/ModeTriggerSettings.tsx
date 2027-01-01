// Settings → Automatic modes: the own triggers of one view. Programs in the foreground are entered like Development's
// "Weitere Programme" (process names, one per line) and compared with the same foreground program; the time window
// uses whole hours like "Abends dunkler" and may run past midnight (modeTriggers.ts). Development keeps its program
// list above, so it only gets the time window here.
import { useEffect, useState } from "react";
import { useDeckActions, useProfile } from "./DeckContext";
import { Stepper, Toggle } from "./dialogs";
import { t } from "./i18n";
import { modeRules, type AutoMode } from "./modes";
import { modeTriggerLimits, withTrigger, type ModeTrigger } from "./modeTriggers";
import { hourLabel } from "./numberFormat";
import "./locales/en-settings35";

const lines = (value: string) => value.split("\n").map((s) => s.trim()).filter(Boolean);
/** A first window when the time trigger is switched on: the night for Standby, the evening for the other views. */
const firstWindow = (mode: AutoMode) => mode === "standby" ? { from: 23, to: 7 } : { from: 20, to: 23 };

export function ModeTriggerFields({ mode, label }: { mode: AutoMode; label: string }) {
  const { update } = useDeckActions();
  const profile = useProfile();
  const trigger = modeRules(profile.settings).triggers?.[mode];
  const apps = trigger?.apps ?? [];
  const time = trigger?.time, clock24 = profile.settings.clock24 !== false;
  const change = (next: ModeTrigger) => update((p) => {
    const rules = modeRules(p.settings);
    p.settings.modeRules = { ...rules, triggers: withTrigger(rules.triggers, mode, next) };
  });
  // The text as typed (an empty line stays while typing the next name); the profile keeps only the names.
  const saved = apps.join("\n");
  const [text, setText] = useState(saved);
  useEffect(() => { setText((typed) => lines(typed).join("\n") === saved ? typed : saved); }, [saved]);
  const [open, setOpen] = useState(!!trigger);
  const summary = [apps.length ? t("Programme: {n}", { n: apps.length }) : "", time ? `${hourLabel(time.from, clock24)}–${hourLabel(time.to, clock24)}` : ""].filter(Boolean).join(" · ");
  return <details className="mode-more" data-tour="mode-triggers" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
    <summary>{t("Eigene Auslöser")}{summary ? ` · ${summary}` : ""}</summary>
    {mode !== "development" && <label className="field">{t("Programme im Vordergrund (Prozessname, einer pro Zeile)")}
      <textarea value={text} placeholder={t("z. B. vlc")} aria-label={t("Programme, die {v} einschalten", { v: label })}
        onChange={(e) => { setText(e.target.value); change({ ...trigger, apps: lines(e.target.value).slice(0, modeTriggerLimits.apps).map((a) => a.slice(0, modeTriggerLimits.name)) }); }} />
    </label>}
    <Toggle label={t("{v} zu festen Uhrzeiten", { v: label })} checked={!!time} onChange={(on) => change({ ...trigger, time: on ? firstWindow(mode) : undefined })}
      detail={t("Täglich im gewählten Zeitfenster, auch über Mitternacht (z. B. 21 bis 7 Uhr).")} />
    {time && <div className="form-row">
      <Stepper label={t("Ab")} format={(hour) => hourLabel(hour, clock24)} value={time.from} min={0} max={23} onChange={(from) => change({ ...trigger, time: { ...time, from: from ?? time.from } })} />
      <Stepper label={t("Bis")} format={(hour) => hourLabel(hour, clock24)} value={time.to} min={0} max={23} onChange={(to) => change({ ...trigger, time: { ...time, to: to ?? time.to } })} />
    </div>}
    {time && time.from === time.to && <p className="info-box">{t("Ab und Bis sind gleich: So greift das Zeitfenster nie.")}</p>}
    <p className="muted"><small>{t("Trifft ein Programm oder das Zeitfenster zu, gilt diese Ansicht. Treffen mehrere Ansichten zu, gewinnt weiterhin die obere.")}
      {mode === "standby" ? " " + t("Den OLED-Schutz startet weiterhin nur die Inaktivität.") : ""}</small></p>
  </details>;
}
