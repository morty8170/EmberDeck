// The output and input devices as buttons, and the way to the mixer, which loads with the first card that shows one.
import { useState } from "react";
import { Headphones, Mic, Volume2 } from "lucide-react";
import { deviceNameParts } from "../mixer";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { useControlHint, useMayControl } from "../remote/deviceControl";
import { hostRole } from "../transport";
import type { Widget } from "../types";
import { t } from "../i18n";
import { MixerCard } from "./audioDirectParts";
import { MixerBoard } from "./audioPanelParts";

/** A device name as words of their own (styles/new-widgets.css): lines break only between words, and a single word wider
 * than the card ends with "…" instead of breaking inside it ("Speak|ers" on a narrow card). Spaces stay text. */
function nameWords(text: string) {
  return text.split(/(\s+)/).filter(Boolean).map((part, i) => /^\s+$/.test(part) ? part : <span key={i} className="audio-device-word">{part}</span>);
}

/** Output or input devices as large buttons; tapping one makes it the Windows default (AudioService.SetDefault). The name takes at
 * most two lines and ends with "…" (the full name is the button's name and tooltip), never cut in the middle of a word. */
export function AudioDevices({ flow, label }: { flow: "Render" | "Capture"; label?: string }) {
  const { run, toast } = useDeckActions();
  const audio = useSnapshot((s) => s.audio);
  const [pending, setPending] = useState("");
  // A phone or tablet with "Nur ansehen" is told where to allow it instead of sending (the panel may always switch).
  const mayControl = useMayControl();
  const hint = useControlHint();
  const devices = audio?.devices.filter((d) => d.flow === flow) ?? [];
  if (!devices.length) return <p className="muted">{flow === "Render" ? t("Kein Ausgabegerät gefunden.") : t("Kein Mikrofon gefunden.")}</p>;
  return <div className="audio-devices" role="radiogroup" aria-label={label ?? (flow === "Render" ? t("Ausgabegerät") : t("Mikrofon"))}>
    {devices.map((device) => {
      const active = pending ? pending === device.id : device.active;
      const { main, detail } = deviceNameParts(device.name);
      return <button key={device.id} role="radio" aria-checked={active} className={active ? "active" : ""} disabled={!!pending}
        aria-label={device.name} title={device.name}
        onClick={async () => { if (device.active) return; if (!mayControl) { toast(hint); return; } setPending(device.id); try { await run("audio.default", { deviceId: device.id }); } finally { setPending(""); } }}>
        {flow === "Render" ? (/(head|kopf|ear)/i.test(device.name) ? <Headphones size={22} /> : <Volume2 size={22} />) : <Mic size={22} />}
        <span><span className="audio-device-name">{nameWords(main)}</span><small>{detail ?? (active ? t("Aktiv") : "")}</small></span>
        {active && <span className="status-dot" aria-hidden="true" />}
      </button>;
    })}
  </div>;
}
/** The mixer card: at the PC MixerPanel.tsx, on a phone or tablet MixerDirect.tsx. `untitled`: the card has no title line of its own for
 * "+N" (the Discord page). */
export function MixerWidget(props: { widget: Widget; onOpen?: () => void; untitled?: boolean }) {
  return hostRole() !== "panel" ? <MixerCard widget={props.widget} /> : <MixerBoard {...props} />;
}
export { LargeMixer } from "./audioPanelParts";
