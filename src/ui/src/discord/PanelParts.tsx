// The parts of the Discord page and window that only the PC has: a stream on its panel, switching the chat on, the two keys beside the
// mixer, and the ways to a connection. Never loaded on a phone or tablet (bundleBudget.ts).
import type { ReactNode } from "react";
import { Bell, BellOff, BookOpen, Camera, Check, History, MessageSquareText, MonitorUp, TriangleAlert } from "lucide-react";
import { captureState, type CaptureState } from "../capture/captureTypes";
import { useCaptureTaps } from "../capture/useCaptureTaps";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { openGuidePage } from "../guidePages";
import { t } from "../i18n";
import { Key } from "./Keys";
import "../locales/en-discord37";
import "../locales/en-discord37-pc";
import "./panelPage.css";

/** A stream popped out of Discord goes onto a monitor from here (StreamTools.tsx). */
export const StreamKey = ({ onOpen }: { onOpen: () => void }) =>
  <button type="button" className="dc-stream" aria-label={t("Stream aufs Panel")} title={t("Stream aufs Panel")} onClick={onOpen}><MonitorUp aria-hidden="true" /><span>{t("Stream")}</span></button>;

/** In the mixer's line while the text channels are off: one tap switches reading on, and the chat takes this place. */
export function ChatKey() {
  const { update } = useDeckActions();
  return <button type="button" className="dc-all dc-chat-on" title={t("Hier mitlesen und Erwähnungen sehen. Schreiben nur in Discord.")} onClick={() => update((p) => { p.settings.discordText = true; })}><MessageSquareText aria-hidden="true" /><span>{t("Chat einschalten")}</span></button>;
}

const CLIP = 30, none = { screens: [], missing: [], replay: { mode: "off", state: "off", asked: false, holds: 0, memory: 0 }, shots: "testCopy", clips: "unchecked", game: false, busy: null, result: null, waiting: null, last: null, since: 0, count: 0 } as unknown as CaptureState;
/** "Nicht stören" and, as on the Gaming page, the last seconds as a clip where the PC keeps them, else a screenshot. */
export function useQuickKeys(): { keys: ReactNode[]; layer: ReactNode } {
  const { update } = useDeckActions(), { dnd } = useProfile().settings, state = captureState(useSnapshot((s) => s.capture)) ?? none;
  const clips = state.clips === "ok" && state.replay.mode !== "off" && state.replay.holds >= CLIP, taps = useCaptureTaps([clips ? `clip:${CLIP}` : "screen:main"], state, 1), [key] = taps.keys;
  const keys = [<Key key="dnd" kind="quiet" icon={dnd ? BellOff : Bell} word={t("Nicht stören")} label={t("Nicht stören")} pressed={dnd} onTap={() => update((p) => { p.settings.dnd = !p.settings.dnd; })} />];
  if (key && (clips || state.shots === "ok")) {
    const { face, name, spoken } = key, word = name.names[0];
    keys.push(<Key key="capture" kind="plain" icon={face.tone === "wrong" ? TriangleAlert : face.done ? Check : clips ? History : Camera} word={word} label={spoken(word, face.words?.[0] ?? "")} onTap={() => taps.tap(key)} />);
  }
  return { keys, layer: taps.layer };
}

export function SetupWays() {
  const { run } = useDeckActions();
  return <div className="dc-ways"><button type="button" className="primary-button setup-cta" onClick={() => openGuidePage("discord")}><BookOpen aria-hidden="true" />{t("Anleitung und Einrichtung")}</button>
    <button type="button" className="secondary-button" onClick={() => void run("system.open", { name: "discord" })}><DiscordLogo size={20} />{t("Discord öffnen")}</button></div>;
}
