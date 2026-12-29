// The volume card of a phone or tablet: the whole card is the slider, from its smallest size to the whole page. Drag on it
// and its fill follows (up and down on a high card, sideways on a clearly wide one), tap it to mute, hold it for the mixer
// – which also has a button of its own wherever there is room for one, and is always there for keyboards and screen
// readers. With the normal controls (a tablet card with room, „Knöpfe wie am PC“) the same card has visible buttons
// instead of the tap: −, mute, + and the mixer. The panel keeps its own tile (Controls.tsx).
import { useRef, useState, type CSSProperties } from "react";
import { LockKeyhole, Minus, Plus, SlidersVertical, Volume, Volume1, Volume2, VolumeX } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { t } from "../i18n";
import { percent } from "../numberFormat";
import { deviceNameParts, mixerSelection, outputLine, volumeStep } from "../mixer";
import { LevelName, LevelSurface, LevelValue, useLevel, useLevelStyle, WaitingSurface } from "./audioLevel";
import { parts, volumeForm } from "./audioShape";
import { textEm, useCardRoom } from "./direct/cardRoom";
import { noAudioYet, useFirstAudio } from "./firstAudio";
import { DeviceEmpty } from "./direct/DeviceEmpty";
import { dismissHint, HintChip, useOnceHint } from "./direct/OnceHint";
import { MixerSheet } from "./MixerDirect";

/** The one-time hint of the card. */
export const VOLUME_HINT = "volume-card";
/** The card with its buttons: the number and a row of three (CSS px at text size 1). */
const normalSize = { width: 172, height: 120 };

export function VolumeCard() {
  const { run } = useDeckActions();
  const profile = useProfile();
  const devices = useSnapshot((s) => s.audio?.devices), output = devices?.find((d) => d.active && d.flow === "Render"), only = outputLine(devices ?? []);
  const root = useRef<HTMLDivElement>(null), mixer = useRef<HTMLButtonElement>(null);
  const { buttons, width, height } = useLevelStyle("volume", root, normalSize);
  const { axis, row, under, lines, more, words, hint: room } = volumeForm(width, height, buttons);
  const { font } = useCardRoom(root);
  const [sheet, setSheet] = useState(false), wait = useFirstAudio();
  const openMixer = () => setSheet(true);
  const latest = useRef(output);
  latest.current = output;
  const level = useLevel({
    target: output?.id, axis, pct: Math.round((output?.volume ?? 1) * 100), mute: !!output?.mute, label: t("Lautstärke"), unmutes: true, onHold: openMixer,
    // Like Windows: changing a muted output's volume unmutes it.
    setVolume: (volume) => { const o = latest.current; if (o) void run("audio.set", { deviceId: o.id, volume, ...(o.mute ? { mute: false } : {}) }); },
    setMute: (mute) => { if (output) void run("audio.set", { deviceId: output.id, mute }); },
    onChanged: () => dismissHint(VOLUME_HINT),
  });
  const { muted, shown, mayControl } = level;
  const hint = useOnceHint(VOLUME_HINT, room && !!output && mayControl);
  const chip = hint.visible && <HintChip short={t("Ziehen oder tippen")} text={t("Ziehen stellt die Lautstärke ein, Tippen schaltet stumm, Halten öffnet den Mixer.")} onDismiss={hint.dismiss} />;
  const quiet = muted && !level.dragging;
  const Icon = quiet ? VolumeX : shown < 1 ? Volume : shown < 50 ? Volume1 : Volume2;
  // Under the number: which output it is (while calls go to another one: that this moves only this one), or what a muted one
  // is set to. No word of it is broken, nor what comes after the comma where that fits; where there is room for one line only,
  // it is there whole or not at all.
  const both = !quiet && only?.only ? [`${t("Ausgabe")},`, t("nur {name}", { name: only.name })] : null, wide = (texts: string[]) => Math.max(...texts.map((text) => textEm(text, 600, font)));
  const whole = both && lines > 1 && wide(both) * 12 <= under ? both : null;
  const line = whole ? whole.map((text) => text.replaceAll(" ", "\u00a0")).join(" ") : quiet ? percent(shown) : both?.join(" ") ?? deviceNameParts(output?.name ?? "").main;
  const em = wide(whole ?? (lines === 1 ? [line] : parts(line))), long = em * 12 > under;
  const muteLabel = muted ? t("{name}: Stummschaltung aufheben", { name: t("Ausgabe") }) : t("{name} stummschalten", { name: t("Ausgabe") });
  const step = (way: -1 | 1) => <button type="button" className="level-button"
    aria-label={way < 0 ? t("{label} verringern", { label: t("Lautstärke") }) : t("{label} erhöhen", { label: t("Lautstärke") })}
    disabled={!output || mayControl && shown === (way < 0 ? 0 : 100)} onClick={level.set(Math.round(volumeStep(level.value / 100, way) * 100))}>{way < 0 ? <Minus /> : <Plus />}</button>;
  const mixerButton = <button ref={mixer} type="button" className={`level-button volume-mixer${more ? "" : " level-tucked"}`} aria-label={t("Mixer öffnen")}
    title={t("Mixer öffnen")} disabled={!output} onClick={openMixer}><SlidersVertical />{words && <span>{t("Mixer")}</span>}</button>;
  // Before the PC's first word about its sound the same face, without a number.
  const look = `volume-level${row ? " row" : ""}${buttons ? " buttons" : ""}`, face = <div className="volume-face">
    <div className="volume-main">
      {!buttons && <Icon className="level-symbol" aria-hidden="true" />}
      <LevelValue level={output && level} />
      {!row && chip ? chip : under > 0 && (lines > 1 || !long) && <span className="volume-under" style={{ "--em": em || 1, "--room": `${under}px` } as CSSProperties}><LevelName name={line || "\u00a0"} cut={long} /></span>}
    </div>
    {buttons ? <div className="volume-buttons" style={{ ["--n" as string]: more ? 4 : 3 }}>
      {step(-1)}
      <button type="button" className="level-button" aria-pressed={muted} aria-label={muteLabel} title={muteLabel} disabled={!output} onClick={level.toggle}><Icon /></button>
      {step(1)}{mixerButton}
    </div> : row && chip ? chip : mixerButton}
  </div>;
  return <div ref={root} className="volume-card">
    {output ? <LevelSurface level={level} className={look} tap={buttons ? undefined : muteLabel}>{face}
      {!mayControl && <LockKeyhole className="level-lock" role="img" aria-label={t("Nur ansehen")} />}
    </LevelSurface> : wait === "quiet" ? <WaitingSurface axis={axis} className={look}>{face}</WaitingSurface>
      : <DeviceEmpty icon={wait ? Volume2 : VolumeX} title={wait ? noAudioYet() : t("Kein Gerät")} detail={wait ? undefined : t("Kein aktives Ausgabegerät.")} />}
    {sheet && <MixerSheet selection={mixerSelection(allPages(profile).flatMap((page) => page.widgets), [], null)} returnFocus={mixer} onClose={() => setSheet(false)} />}
  </div>;
}
