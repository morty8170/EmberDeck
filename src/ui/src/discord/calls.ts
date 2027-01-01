// Joining and leaving a voice channel, the same from every place. Leaving shows its way back ("Wieder beitreten") in the notice
// and as the first channel for the rest of a minute: a finger that hit the wrong key is back with one tap. On a phone or tablet
// the host lets the session join the call it left within a minute (RemoteCommands.Launch.cs RejoinValid).
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { useLinkState } from "../remote/useLink";
import { hostRole } from "../transport";
import type { DiscordState } from "../types";
import "../locales/en-direct-l9d";

export type Call = Pick<NonNullable<DiscordState["voice"]>, "id" | "name">;
/** What a call is called where a name is needed: Discord gives some none (private ones). */
export const callName = ({ name }: Pick<Call, "name">) => name || t("Gespräch");

/** How long the way back is offered after the PC answered "left" (ms): a little under the minute the PC allows a device, counted
 * from the PC's own leave, so it never offers what the PC refuses. */
const REJOIN_OFFER_MS = 55_000;
/** `session`: the one with the PC that left (remoteLink.ts sessionAt); in the next the PC knows neither the handle nor the way back. */
interface WayBack { id: string; name: string; until: number; session: number | null | undefined }
let wayBack: WayBack | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const read = () => wayBack;
function setWayBack(next: WayBack | null) { wayBack = next; for (const listener of listeners) listener(); }
/** Tests only: no way back of one test reaches the next. */
export function forgetWayBackForTests() { setWayBack(null); }
/** The call just left while it may still be joined again (null otherwise); re-renders when the offer ends. */
export function useWayBack(): { id: string; name: string } | null {
  const current = useSyncExternalStore(subscribe, read, read), session = useLinkState()?.sessionAt;
  const [, setTick] = useState(0);
  const left = current ? current.until - Date.now() : 0;
  useEffect(() => {
    if (!current || left <= 0) return;
    const timer = window.setTimeout(() => setTick((n) => n + 1), left + 50);
    return () => window.clearTimeout(timer);
  }, [current, left]);
  return current && left > 0 && current.session === session ? current : null;
}

/** Joins a voice channel – a favourite, one of a server, or the call just left (that offer is used up then) – and says whether
 * the PC did. In the preview nothing goes out, and the card goes on as if it had. */
export function useJoin() {
  const { run } = useDeckActions();
  return async (id: string): Promise<boolean> => {
    if (hostRole() === "preview") return true;
    if (wayBack?.id === id) setWayBack(null);
    return (await run("discord.action", { action: "join", id })) !== undefined;
  };
}
/** Leaves the call, once however quickly the finger comes down again, and says whether the PC did. */
export function useLeave(call: Call | null | undefined) {
  const { run, toast } = useDeckActions(), session = useLinkState()?.sessionAt, join = useJoin(), busy = useRef(false);
  return async (): Promise<boolean> => {
    if (!call || busy.current || hostRole() === "preview") return false;
    busy.current = true;
    try {
      if ((await run("discord.action", { action: "leave" })) === undefined) return false;
      setWayBack({ id: call.id, name: callName(call), until: Date.now() + REJOIN_OFFER_MS, session });
      toast(call.name ? t("Gespräch „{name}“ verlassen.", { name: call.name }) : t("Gespräch verlassen."), { label: t("Wieder beitreten"), run: () => void join(call.id) });
      return true;
    } finally { busy.current = false; }
  };
}
