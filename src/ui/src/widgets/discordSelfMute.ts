// The PC's own Discord microphone from a phone or tablet. The card's button (remote/DiscordCard.tsx), the own person on it and
// their row in the sheet of "+N" (DiscordCallDirect.tsx) are one switch: it flips at once, and the pushed Discord state
// confirms or corrects it. The flip lives here for the page, so all of them show it, and opening or closing one never resets
// it. It remembers the pushed state it was made from (its basis), shows while the pushed state is still that one, and is
// spent as soon as it changes (the PC confirmed or someone switched at the PC). Loaded only on a device, with its card.
import { useContext, useEffect, useSyncExternalStore } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import type { LinkState } from "../remote/remoteLink";
import { useLinkState } from "../remote/useLink";
import { hostRole } from "../transport";
import { RefusalTextContext } from "../widgetContext";

/** Whether this device may switch the PC's Discord: the right "Discord bedienen" with "Bedienen" or more. */
export const mayControlDiscord = (link: LinkState | null) => link?.discordControl === true && (link.tier === "control" || link.tier === "launch");

interface SelfMuteFlip { value: boolean; basis: boolean }
let flip: SelfMuteFlip | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const read = () => flip;
/** A new flip (muted or on, made from the pushed state `basis`), or null: show the pushed state (refused, or spent). */
export function setSelfMuteFlip(next: SelfMuteFlip | null) {
  if (flip === next || (flip && next && flip.value === next.value && flip.basis === next.basis)) return;
  flip = next;
  for (const listener of listeners) listener();
}

/** Whether the microphone shows as muted, and the switch. `pushed`: its state as the PC pushed it. Without the right a tap
 * says where on the PC it is switched on, instead of a command the host would refuse (RefusalTextContext, ruling R43); the
 * preview shows the switch but never sends. */
export function useDiscordSelfMute(pushed: boolean) {
  const allowed = mayControlDiscord(useLinkState());
  const { run, toast } = useDeckActions();
  const refusal = useContext(RefusalTextContext);
  const current = useSyncExternalStore(subscribe, read, read);
  // A flip is spent once the pushed state moved on (any place may notice it; mounting never resets it).
  useEffect(() => { if (current && current.basis !== pushed) setSelfMuteFlip(null); }, [current, pushed]);
  const muted = current && current.basis === pushed ? current.value : pushed;
  const toggle = async () => {
    if (!allowed) { toast(refusal?.("discord.action") ?? t("Für dieses Gerät nicht freigegeben.")); return; }
    if (hostRole() !== "remote") return;
    setSelfMuteFlip({ value: !muted, basis: pushed });
    if ((await run("discord.action", { action: "mute" })) === undefined) setSelfMuteFlip(null);
  };
  return { muted, toggle };
}
