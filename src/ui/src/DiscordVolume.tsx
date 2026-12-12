// Discord volumes in the opened Discord view: own microphone and speakers, and the volume or mute of each member in the
// voice channel. Member settings are local to this Discord client, like the right-click menu in Discord itself. Sliders
// send "newest wins" (latestWins.ts); the host checks every value again before it reaches Discord.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Mic, MicOff, Volume2 } from "lucide-react";
import { useDeckActions } from "./DeckContext";
import { throttleLatest, type Throttled } from "./latestWins";
import { t } from "./i18n";
import type { DiscordVoiceMember } from "./types";

type Audio = { input?: { volume: number }; output?: { volume: number } };

/** One volume slider that keeps its own position while the finger is on it and follows Discord otherwise. */
function VolumeSlider({ label, value, max, onChange, disabled }: { label: string; value: number | undefined; max: number; onChange: (value: number) => void; disabled?: boolean }) {
  const [draft, setDraft] = useState(value ?? 0);
  const [dragging, setDragging] = useState(false);
  useEffect(() => { if (!dragging && value !== undefined) setDraft(value); }, [value, dragging]);
  const percent = Math.round(draft);
  return <label className="discord-volume-row">
    <span className="discord-volume-label">{label}<small>{t("{percent} %", { percent })}</small></span>
    <input className="touch-slider" type="range" min={0} max={max} step={1} value={percent} disabled={disabled || value === undefined}
      aria-label={label} aria-valuetext={t("{percent} %", { percent })}
      style={{ "--slider-fill": `${Math.round((draft / max) * 100)}%` } as CSSProperties}
      onPointerDown={() => setDragging(true)} onPointerUp={() => setDragging(false)} onPointerCancel={() => setDragging(false)} onBlur={() => setDragging(false)}
      onChange={(e) => { const next = Number(e.target.value); setDraft(next); onChange(next); }} />
  </label>;
}

const memberName = (m: DiscordVoiceMember) => m.nick || m.user.global_name || m.user.username;

export function DiscordVolumes({ audio, members, self }: { audio: Audio | undefined; members: DiscordVoiceMember[]; self?: string }) {
  const { run } = useDeckActions();
  const send = useMemo(() => ({
    input: throttleLatest((value: number) => void run("discord.action", { action: "inputVolume", value })),
    output: throttleLatest((value: number) => void run("discord.action", { action: "outputVolume", value })),
  }), [run]);
  // One throttle per member, so moving one slider never swallows the last value of another.
  const memberSend = useRef(new Map<string, Throttled<number>>());
  useEffect(() => () => { send.input.cancel(); send.output.cancel(); memberSend.current.forEach((s) => s.cancel()); }, [send]);
  const volumeFor = (id: string) => {
    let throttled = memberSend.current.get(id);
    if (!throttled) memberSend.current.set(id, throttled = throttleLatest((value: number) => void run("discord.action", { action: "userVolume", id, value })));
    return throttled;
  };
  // Optimistic local mute until Discord reports the member again.
  const [muted, setMuted] = useState<Record<string, boolean>>({});
  const reported = members.map((m) => `${m.user.id}:${m.mute ? 1 : 0}`).join();
  useEffect(() => { setMuted({}); }, [reported]);
  const others = members.filter((m) => m.user.id !== self).sort((a, b) => memberName(a).localeCompare(memberName(b)));
  return <section className="discord-volumes">
    <h4>{t("Lautstärke")}</h4>
    <VolumeSlider label={t("Mikrofon (Eingang)")} value={audio?.input?.volume} max={100} onChange={send.input} />
    <VolumeSlider label={t("Lautsprecher (Ausgang)")} value={audio?.output?.volume} max={200} onChange={send.output} />
    {others.length > 0 && <>
      <h4>{t("Teilnehmer")}</h4>
      {others.map((m) => {
        const name = memberName(m), isMuted = muted[m.user.id] ?? !!m.mute;
        return <div key={m.user.id} className="discord-member-volume">
          <VolumeSlider label={name} value={m.volume ?? 100} max={200} disabled={isMuted} onChange={volumeFor(m.user.id)} />
          <button className="icon-button" aria-pressed={isMuted} aria-label={isMuted ? t("{name}: Stummschaltung aufheben", { name }) : t("{name} für mich stumm schalten", { name })}
            onClick={async () => {
              setMuted((s) => ({ ...s, [m.user.id]: !isMuted }));
              if (await run("discord.action", { action: "userMute", id: m.user.id, mute: !isMuted }) === undefined) setMuted((s) => ({ ...s, [m.user.id]: isMuted }));
            }}>{isMuted ? <MicOff size={20} /> : <Mic size={20} />}</button>
        </div>;
      })}
    </>}
    <p className="muted discord-hint"><Volume2 size={14} />{" "}{t("Teilnehmer-Lautstärke und -Stumm gelten nur für dich, wie in Discord selbst.")}</p>
  </section>;
}
