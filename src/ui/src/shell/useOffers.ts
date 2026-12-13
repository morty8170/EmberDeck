// The offers in the small card top right that come by themselves: an update, once the card about phone and tablet, and
// once the invitation to the community server. All wait while the setup, the tour, another card or the layout editor is
// open (`calm`).
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { t } from "../i18n";
import { communityDone, communityLater, communityOfferDue, communityProgress } from "../onboarding/community";
import { remoteOfferDone, remoteOfferDue, remoteOfferLater, remoteOfferShown, remoteSetupUsage, windowUse } from "../onboarding/remoteOffer";
import { needsSetup } from "../onboarding/state";
import { autoUpdatePresentSeconds, autoUpdateReady, autoUpdateWaitingUntil, updateAvailable, updateFailed, updateModeOf } from "../onboarding/updatePolicy";
import { onRemoteStatus } from "../remote/remoteApi";
import type { CommunityOffer, Onboarding, Profile, RemoteOffer, Usage } from "../types";

/** Updates (onboarding/updatePolicy.ts). Mode "auto": countdown card, then the host installs (not while a game runs;
 * "Später" waits 6 hours; after a failed attempt only the notice, and a version whose update did not arrive is never
 * tried again by itself). It also waits until a release is 24 hours old and, for all users, starts only while someone
 * is at the PC; the notice then says why it waits. Mode "manual" (and copies that cannot update themselves): the notice
 * once per version until "Später". Only whether someone used the PC in the last two minutes is read: the idle seconds
 * themselves would render the caller on every host update. */
export function useUpdateOffer(settings: Profile["settings"], calm: boolean, gameRunning: boolean) {
  const { run, update, toast } = useDeckActions();
  const updateState = useSnapshot((s) => s.update);
  const present = useSnapshot((s) => s.activity ? s.activity.idleSeconds < autoUpdatePresentSeconds : undefined);
  const updateMode = updateModeOf(settings);
  const [updateLater, setUpdateLater] = useState(0);
  const autoUpdate = calm && autoUpdateReady(updateState, { mode: updateMode, game: gameRunning, laterUntil: updateLater, idleSeconds: present === undefined ? undefined : present ? 0 : autoUpdatePresentSeconds, now: Date.now() });
  const updateNotice = calm && !autoUpdate && updateMode !== "off" && updateAvailable(updateState)
    && (updateMode === "manual" || !updateState.canInstall || !!updateState.error || updateFailed(updateState) || autoUpdateWaitingUntil(updateState, updateMode, Date.now()) !== null)
    && updateState.latest !== settings.updateSkip;
  // "automatic": the host checks for a game once more right before the installer starts.
  const installAutomatic = useCallback(() => void run("update.install", { automatic: true }), [run]);
  /** "Später" on the countdown card. */
  const later = () => { setUpdateLater(Date.now() + 6 * 3600_000); toast(t("Das Update wartet. EmberDeck fragt in 6 Stunden wieder.")); };
  /** "Später" on the notice: this version is not offered again. */
  const skip = () => update((p) => { p.settings.updateSkip = updateState?.latest ?? undefined; });
  return { updateState, updateMode, autoUpdate, updateNotice, installAutomatic, later, skip };
}

/** "Neu: EmberDeck auf Handy oder Tablet" (onboarding/remoteOffer.ts): for a profile from before phone and tablet whose
 * setup is finished or skipped, while the PC shows on the panel with remote access off. The PC's status is read once
 * (and kept current by its "remote" event); without an answer there is no card. `active`: a ready PC window (not a
 * device, no failed start). `free`: calm, after what's new, not in standby or with OLED protection, and no card before
 * it. Shown in one session at a time; "Einrichten" hands the preselected usage to `start` (the phone and tablet part of
 * the setup as a re-run, shell/useTour.ts), which also marks the card as answered. */
export function useRemoteOffer(profile: Profile, { active, free, start }: { active: boolean; free: boolean; start: (usage: Usage) => void }) {
  const { run, update, toast } = useDeckActions();
  const offer = profile.settings.onboarding?.remoteOffer;
  const open = active && !!offer && !offer.done && !needsSetup(profile);
  const [pc, setPc] = useState<{ usage?: unknown; enabled?: unknown } | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const take = (status: unknown) => { if (live && status && typeof status === "object") setPc(status as { usage?: unknown; enabled?: unknown }); };
    const stop = onRemoteStatus(take);
    void run("remote.status", {}, { quiet: true }).then(take);
    return () => { live = false; stop(); };
  }, [open, run]);
  // Shown in this session and not answered yet: it stays until answered, also after another card or the tour.
  const [session, setSession] = useState(false);
  const notice = free && open && pc?.usage === "panel" && pc.enabled === false && (session || remoteOfferDue(offer, Date.now()));
  const setOffer = (change: (offer: RemoteOffer | undefined) => RemoteOffer, history = true) =>
    update((p) => { p.settings.onboarding = { ...p.settings.onboarding, remoteOffer: change(p.settings.onboarding?.remoteOffer) }; }, { history });
  const shown = useEffectEvent(() => { setSession(true); setOffer((o) => remoteOfferShown(o, Date.now()), false); });
  useEffect(() => { if (notice && !session) shown(); }, [notice, session]);
  return {
    notice,
    windowUse: windowUse(profile.settings),
    later: () => { setSession(false); setOffer((o) => remoteOfferLater(o, Date.now())); toast(t("EmberDeck zeigt den Hinweis in 7 Tagen noch einmal.")); },
    decline: () => { setSession(false); setOffer(remoteOfferDone); },
    setUp: () => start(remoteSetupUsage(profile.settings)),
  };
}

/** Invitation to the community server (onboarding/community.ts): once, days after the setup, never to a member, and
 * never in a session that already showed the setup, the tour or what's new (`busy`); at the earliest two minutes after
 * the start, and only while nothing else is offered (`free`). */
export function useCommunityOffer(onboarding: Onboarding | undefined, { ready, blocked, setupOpen, editing, busy, free }: {
  ready: boolean;
  blocked: boolean;
  setupOpen: boolean;
  editing: boolean;
  /** The setup, the tour or a hint card is shown now. */
  busy: boolean;
  /** Calm, and no update card is shown. */
  free: boolean;
}) {
  const { run, update, toast } = useDeckActions();
  const community = onboarding?.community;
  const discordMember = useSnapshot((s) => s.discord?.community);
  const [startedAt] = useState(Date.now);
  const [busySession, setBusySession] = useState(false);
  useEffect(() => { if (busy) setBusySession(true); }, [busy]);
  // Bookkeeping outside the card: starts the waiting time once and ends the offer for a member. Only when one of
  // these values changes; other profile edits do not run it again.
  const progress = useEffectEvent(() => {
    const next = communityProgress(community, Date.now(), discordMember);
    if (next) update((p) => { p.settings.onboarding = { ...p.settings.onboarding, community: next }; }, { history: false });
  });
  useEffect(() => {
    if (!ready || blocked || setupOpen || editing) return;
    progress();
  }, [ready, blocked, setupOpen, editing, community?.since, community?.done, discordMember]);
  const now = Date.now();
  const notice = free && !busySession && now - startedAt > 120_000 && communityOfferDue(onboarding, now, discordMember);
  const setCommunity = (change: (offer: CommunityOffer | undefined) => CommunityOffer) =>
    update((p) => { p.settings.onboarding = { ...p.settings.onboarding, community: change(p.settings.onboarding?.community) }; });
  return {
    notice,
    /** The offer came back after "Später": its quiet answer is now "Nein, danke". */
    lastChance: community?.later !== undefined,
    later: () => { const last = community?.later !== undefined; setCommunity((c) => communityLater(c, Date.now())); if (!last) toast(t("EmberDeck fragt in zwei Wochen noch ein letztes Mal.")); },
    member: () => setCommunity(communityDone),
    join: () => { setCommunity(communityDone); void run("system.open", { name: "community" }); },
  };
}
