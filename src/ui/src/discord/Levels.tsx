// How loud the programs are, lying below the faces of a call where the mixer itself is not on the page: the programs of the mixer card, the
// most important ones first, and the output. Each is the one fader of every volume (widgets/fader/Fader.tsx).
import { useRef } from "react";
import { Volume2 } from "lucide-react";
import { useElementSize } from "../featureHooks";
import { t } from "../i18n";
import { choiceOf, seat } from "../mixer";
import type { Widget } from "../types";
import { Fader } from "../widgets/fader/Fader";
import { outputChannel, programChannel, useChannel, useMixer, useSeats, type MixChannel } from "../widgets/mixerChannels";
import { ProgramSign } from "../widgets/ProgramSign";
import "./discord.css";

function Level({ channel }: { channel: MixChannel }) {
  const { set } = useChannel(channel);
  return <li><Fader axis="x" target={channel.key} name={channel.spoken} title={channel.name} tooltip={channel.whole} label={channel.label} strong={channel.kind !== "app"} sign={channel.program ? <ProgramSign program={channel.program} /> : <Volume2 />}
    value={channel.volume * 100} muted={channel.mute} onVolume={(percent) => set({ volume: percent / 100 })} onMute={(mute) => set({ mute })} /></li>;
}
/** `widget`: the mixer card whose choice counts. `most`: how many there are at most; with two of them the programs go before the output. */
export function Levels({ widget, most }: { widget: Widget; most: number }) {
  const choice = choiceOf(widget.config), { devices, output, apps, touch, resting } = useMixer(choice), box = useRef<HTMLUListElement>(null), { width } = useElementSize(box);
  const room = most > 2 ? most - 1 : most, seats = useSeats(`${widget.id}-lying`, String(room), resting, (before) => seat(before, apps, choice, room), true);
  const programs = seats.flatMap((key) => apps.find((app) => app.key === key) ?? []).map((app) => programChannel(app, touch, output?.id));
  const all = output ? [...programs, outputChannel(output, devices)].slice(0, most) : [], cols = Math.min(all.length, most < 3 && width < 230 ? 1 : width >= 760 ? 4 : 2);
  return all.length ? <ul ref={box} className="dc-levels" aria-label={t("Lautstärken")} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} {...touch.on}>{all.map((channel) => <Level key={channel.key} channel={channel} />)}</ul> : null;
}
