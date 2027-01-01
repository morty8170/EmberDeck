// The keys of Discord, the same on the page, in the window, on every card and on a device: the large one is the microphone and
// says the truth about it (micTruth.ts) with what a tap does, "Ton aus", and leaving in the calm red of everything that ends
// something. Each fills the box it is put in and shows as much as that holds: symbol, word and the line below it, symbol and
// word, or the symbol alone (discord.css). Leaving never stands beside the microphone: a finger that wants to be silent must
// not end the call.
import type { ComponentType, CSSProperties, MouseEvent, ReactNode } from "react";
import { HeadphoneOff, Headphones, Mic, MicOff, PhoneOff } from "lucide-react";
import { t } from "../i18n";
import { OwnFace } from "./Face";
import type { OwnVoice } from "./ownVoice";
import "../locales/en-direct-l9d";
import "../locales/en-discord37";
import "./discord.css";

interface KeyProps {
  kind: "mic" | "sound" | "leave" | "join" | "plain" | "quiet"; icon: ComponentType; /** Before its words, the symbol behind them. */ face?: ReactNode; /** On the key; `short` where that has no room. */ word: string; short?: string; note?: string;
  /** Its name for screen readers and the tooltip. */ label: string; pressed?: boolean; disabled?: boolean; locked?: boolean; opens?: boolean; onTap: (event: MouseEvent<HTMLButtonElement>) => void;
}
export function Key({ kind, icon: Icon, face, word, short = word, note, label, pressed, disabled, locked, opens, onTap }: KeyProps) {
  // (How wide its word is, in its own letters: their size follows from it, discord.css. The keys beside the microphone have
  // letters of one size, those of their longest word.)
  const letters = ["mic", "plain", "quiet"].includes(kind) ? short.length : Math.max(short.length, t("Ton aus").length, t("Verlassen").length);
  const style = { "--em": (letters * .56 + .35).toFixed(2) } as CSSProperties;
  return <button type="button" className="dc-key" style={style} data-kind={kind} data-noted={!!note || undefined} data-faced={!!face || undefined} aria-pressed={pressed} aria-label={label} aria-description={note ? `${word}, ${note}` : undefined} aria-disabled={locked || undefined}
    aria-haspopup={opens ? "dialog" : undefined} title={note ? `${word} – ${note}` : label} disabled={disabled} onClick={onTap}>
    <span className="dc-key-in" aria-hidden="true">{face}<Icon /><span className="dc-key-words"><strong className="dc-key-word">{word}</strong><strong className="dc-key-short">{short}</strong>{note && <small>{note}</small>}</span></span>
  </button>;
}
/** `own`: on a card the key carries the own picture, whose place is free among the faces. */
export const MuteKey = ({ voice: { view, tap, locked }, own }: { voice: OwnVoice; own?: boolean }) =>
  <Key kind="mic" icon={view.muted ? MicOff : Mic} face={own && <OwnFace />} word={t(view.title)} short={t(view.short)} note={locked ? t("Nur ansehen") : t(view.note)} label={t("Mikro stumm")} pressed={view.muted} locked={locked} onTap={tap} />;
export const SoundKey = ({ voice: { off, turnSound, refusal }, ready = true }: { voice: OwnVoice; ready?: boolean }) =>
  <Key kind="sound" icon={off ? HeadphoneOff : Headphones} word={t("Ton aus")} label={t("Ton aus")} pressed={off} disabled={!ready} locked={!!refusal} onTap={turnSound} />;
export const LeaveKey = ({ onLeave, disabled }: { onLeave: () => void; disabled?: boolean }) =>
  <Key kind="leave" icon={PhoneOff} word={t("Verlassen")} label={t("Gespräch verlassen")} disabled={disabled} onTap={onLeave} />;
/** Leaving in the call's own line: round, with room around it. */
export const LeaveDot = ({ onLeave, disabled }: { onLeave: () => void; disabled?: boolean }) =>
  <button type="button" className="dc-leave" aria-label={t("Gespräch verlassen")} title={t("Gespräch verlassen")} disabled={disabled} onClick={onLeave}><PhoneOff aria-hidden="true" /></button>;

/** The keys beside each other, the microphone the widest. */
export const Keys = ({ children, className = "" }: { children: ReactNode; className?: string }) => <div className={`dc-keys ${className}`} role="group" aria-label={t("Discord bedienen")}>{children}</div>;
