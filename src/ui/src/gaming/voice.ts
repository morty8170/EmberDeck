// The person's voice on the Gaming page: the one state everywhere (discord/ownVoice.ts), in the words of a key that is about the microphone of
// Windows for all programs; and joining and leaving (discord/calls.ts) with the right they need on a phone or tablet.
import { useState } from "react";
import { useDeckActions } from "../DeckContext";
import { useJoin, useLeave } from "../discord/calls";
import { micTruth } from "../discord/micTruth";
import { useDiscordRefusal, useOwnVoice } from "../discord/ownVoice";
import { t, tIn } from "../i18n";
import "../locales/en-gaming";
import { useControlHint } from "../remote/deviceControl";
import { hostRole } from "../transport";
import type { DiscordState } from "../types";
import { discordPlace, everywhere, micSays, type DiscordPlace } from "./keyRow";

export interface Voice {
  place: DiscordPlace;
  /** What its key says, translated, the longer wording first. */
  mic: { muted: boolean; name: string; lines: string[]; missing?: true; tap: () => void; /** This device may not do what a tap would. */ locked: boolean };
  sound: { off: boolean; tap: () => void; locked: boolean };
}
export function useVoice(discord: DiscordState | undefined): Voice {
  const { toast } = useDeckActions(), hint = useControlHint(), own = useOwnVoice(discord), says = micSays(micTruth(own.state)), { turn } = says;
  const nothing = turn.windows === undefined && !turn.mute && !turn.sound, panel = hostRole() === "panel";
  return { place: discordPlace(discord),
    mic: { muted: says.muted, missing: says.missing, name: says.muted && !says.missing ? tIn("gaming", "Mikro stumm") : t(says.name),
      // (On the PC it is only not read yet: a device is the one that may not know.)
      lines: [says.unknown && panel ? t("Wird gelesen …") : t(says.line), ...(says.line === everywhere ? [t("alle Programme")] : [])], locked: says.unknown === true || own.closed(turn),
      tap: () => { if (!nothing) own.turn(turn); else if (says.unknown) { if (!panel) toast(hint); } else if (!says.missing) toast(t("Das kann nur jemand mit den Rechten dafür auf dem Server aufheben.")); } },
    sound: { off: own.off, tap: own.turnSound, locked: !!own.refusal } };
}

/** Joining and leaving with a tap; without the right it says where to allow it. */
export function useCalls(discord: DiscordState | undefined): { join: (id: string) => Promise<boolean>; leave: () => void; joining: string | null; locked: boolean } {
  const { toast } = useDeckActions(), refusal = useDiscordRefusal(), [joining, setJoining] = useState<string | null>(null), enter = useJoin(), leave = useLeave(discord?.voice?.id ? discord.voice : null);
  return { joining, locked: !!refusal,
    join: async (id) => {
      if (refusal) { toast(refusal); return false; }
      if (joining) return false;
      setJoining(id);
      try { return await enter(id); } finally { setJoining(null); }
    },
    leave: () => { if (refusal) toast(refusal); else void leave(); } };
}
