// Audio profiles: saved sets of output device, microphone and volumes, applied with one tap (large mixer, a built
// widget's button) or when the dashboard switches to the view a profile belongs to. Logic in audioProfiles.ts, the
// host applies them ("audio.profile").
import { useEffect, useRef, useState } from "react";
import { Check, Play, RefreshCw, Save, SlidersHorizontal, Trash2 } from "lucide-react";
import { useDeckActions, useProfile, useSnapshotOf } from "./DeckContext";
import { Dialog } from "./dialogs";
import { uid } from "./profile";
import { msg, t } from "./i18n";
import { modeLabels, modes, type Mode } from "./types";
import { hostRole } from "./transport";
import {
  assignMode, audioProfileForMode, audioProfileHasParts, audioProfileLimits, audioProfileMessage, audioProfilePayload, captureAudioProfile,
  type AudioProfile, type CaptureParts,
} from "./audioProfiles";

/** Applies a profile and says what happened (also which devices were missing or which apps had no sound). */
export function useApplyAudioProfile() {
  const { run, toast } = useDeckActions();
  return async (profile: AudioProfile) => {
    const result = await run("audio.profile", audioProfilePayload(profile));
    if (result === undefined) return false;
    toast(audioProfileMessage(profile.name, result).map((m) => t(m.text, m.vars)).join(" "));
    return true;
  };
}

/** Applies the profile of a view when the dashboard switches to that view (automatically or by hand); not at start. */
export function useAudioProfileForMode(mode: Mode) {
  const profile = useProfile();
  const apply = useApplyAudioProfile();
  const last = useRef<Mode | null>(null);
  const target = audioProfileForMode(profile.settings.audioProfiles, mode);
  useEffect(() => {
    const previous = last.current;
    last.current = mode;
    // The PC's sound devices follow the panel's view only, never a phone's or the preview's.
    if (previous === null || previous === mode || !target || hostRole() !== "panel") return;
    void apply(target);
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps -- only a view change applies a profile
}

const summary = (p: AudioProfile) => [
  p.output && t("Ausgabe: {name}", { name: p.output.name }),
  p.input && t("Mikrofon: {name}", { name: p.input.name }),
  p.devices?.length && t("{n} Gerätelautstärken", { n: p.devices.length }),
  p.apps?.length && t("{n} Apps", { n: p.apps.length }),
].filter(Boolean).join(" · ");

/** Profile chips for the large mixer: tap applies, "Verwalten" opens the list. */
export function AudioProfilesSection() {
  const profile = useProfile();
  const apply = useApplyAudioProfile();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const list = profile.settings.audioProfiles ?? [];
  return <div className="audio-profiles-section" data-tour="audio-profiles">
    <h4>{t("Audioprofile")}</h4>
    <div className="audio-profile-chips">
      {list.map((p) => <button key={p.id} className="secondary-button" disabled={!!busy} aria-label={t("Audioprofil {name} anwenden", { name: p.name })}
        onClick={async () => { setBusy(p.id); try { await apply(p); } finally { setBusy(""); } }}>
        <Play size={15} />{p.name}{p.mode && <small>{modeLabels[p.mode]}</small>}</button>)}
      <button className="text-button" onClick={() => setOpen(true)}><SlidersHorizontal size={15} />{list.length ? t("Verwalten") : t("Audioprofil anlegen")}</button>
    </div>
    {open && <AudioProfilesDialog onClose={() => setOpen(false)} />}
  </div>;
}

/** Settings → "Automatische Modi": the same list as in the large mixer, because a profile can come with a view. */
export function AudioProfilesSettings() {
  const count = useProfile().settings.audioProfiles?.length ?? 0;
  const [open, setOpen] = useState(false);
  return <section className="audio-profiles-settings">
    <h3>{t("Audioprofile")}</h3>
    <p className="muted">{t("Ausgabe, Mikrofon und Lautstärken mit einem Tipp; ein Profil kann beim Wechsel in eine Ansicht von selbst gelten. Dieselbe Liste hat der große Mixer.")}</p>
    <button className="secondary-button" onClick={() => setOpen(true)}><SlidersHorizontal size={16} />
      <span>{count ? t("Audioprofile verwalten ({n})", { n: count }) : t("Audioprofil anlegen")}</span></button>
    {open && <AudioProfilesDialog onClose={() => setOpen(false)} />}
  </section>;
}

const partLabels: [keyof CaptureParts, string][] = [["output", msg("Ausgabegerät")], ["input", msg("Mikrofon")], ["volumes", msg("Gerätelautstärken")], ["apps", msg("App-Lautstärken")]];
const partsOf = (p: AudioProfile): CaptureParts => ({ output: !!p.output, input: !!p.input, volumes: !!p.devices?.length, apps: !!p.apps?.length });

/** List of the saved profiles and a new one from the current state. */
export function AudioProfilesDialog({ onClose }: { onClose: () => void }) {
  const profile = useProfile();
  const snapshot = useSnapshotOf("audio");
  const { update, toast } = useDeckActions();
  const apply = useApplyAudioProfile();
  const list = profile.settings.audioProfiles ?? [];
  const [name, setName] = useState("");
  const [parts, setParts] = useState<CaptureParts>({ output: true, input: true, volumes: true, apps: false });
  const [deleting, setDeleting] = useState("");
  const save = (next: AudioProfile[]) => update((p) => { p.settings.audioProfiles = next; });
  const create = () => {
    const created = captureAudioProfile(snapshot.audio, name, parts, uid());
    if (!created.name || !audioProfileHasParts(created)) return;
    save([...list, created]);
    setName("");
    toast(t("Audioprofil „{name}“ gespeichert.", { name: created.name }));
  };
  const audioMissing = !snapshot.audio?.devices.length;
  return <Dialog title={t("Audioprofile")} subtitle={t("Ausgabe, Mikrofon und Lautstärken mit einem Tipp")} icon={<SlidersHorizontal size={22} />} onClose={onClose}>
    {list.length ? <div className="audio-profile-list">
      {list.map((p) => <div key={p.id} className="audio-profile-row">
        <span className="audio-profile-text"><strong>{p.name}</strong><small>{summary(p)}</small></span>
        <label className="audio-profile-mode"><span>{t("Bei Ansicht")}</span>
          <select aria-label={t("Ansicht für {name}", { name: p.name })} value={p.mode ?? ""} onChange={(e) => save(assignMode(list, p.id, (e.target.value || undefined) as Mode | undefined))}>
            <option value="">{t("Keine")}</option>
            {modes.map((m) => <option key={m} value={m}>{modeLabels[m]}</option>)}
          </select></label>
        <div className="audio-profile-actions">
          <button className="icon-button small" aria-label={t("Audioprofil {name} anwenden", { name: p.name })} onClick={() => void apply(p)}><Play size={17} /></button>
          <button className="icon-button small" aria-label={t("{name} mit dem aktuellen Zustand überschreiben", { name: p.name })} disabled={audioMissing}
            onClick={() => { save(list.map((x) => x.id === p.id ? { ...captureAudioProfile(snapshot.audio, p.name, partsOf(p), p.id), ...(p.mode ? { mode: p.mode } : {}) } : x)); toast(t("Audioprofil „{name}“ aktualisiert.", { name: p.name })); }}>
            <RefreshCw size={17} /></button>
          {deleting === p.id
            ? <button className="secondary-button danger" onClick={() => { save(list.filter((x) => x.id !== p.id)); setDeleting(""); }}>{t("Wirklich löschen")}</button>
            : <button className="icon-button small" aria-label={t("Audioprofil {name} löschen", { name: p.name })} onClick={() => setDeleting(p.id)}><Trash2 size={17} /></button>}
        </div>
      </div>)}
    </div> : <p className="muted">{t("Noch keine Audioprofile. Geräte und Lautstärken einstellen, dann hier speichern.")}</p>}
    {list.length < audioProfileLimits.profiles && <section className="audio-profile-new">
      <h4>{t("Aktuellen Zustand speichern")}</h4>
      <label className="field"><span className="field-label">{t("Name")}</span>
        <input value={name} maxLength={audioProfileLimits.name} placeholder={t("z. B. Headset oder Lautsprecher")} onChange={(e) => setName(e.target.value)} /></label>
      <div className="audio-profile-parts" role="group" aria-label={t("Was gespeichert wird")}>
        {partLabels.map(([key, label]) => <button key={key} aria-pressed={parts[key]} className={parts[key] ? "on" : ""} onClick={() => setParts({ ...parts, [key]: !parts[key] })}>
          {parts[key] && <Check size={15} />}{t(label)}</button>)}
      </div>
      <p className="muted">{t("App-Lautstärken gelten nur für Apps, die beim Anwenden Ton haben. Fehlende Geräte werden übersprungen und genannt.")}</p>
      <button className="primary-button" disabled={audioMissing || !name.trim() || !Object.values(parts).some(Boolean)} onClick={create}><Save size={17} />{t("Als Audioprofil speichern")}</button>
    </section>}
  </Dialog>;
}
