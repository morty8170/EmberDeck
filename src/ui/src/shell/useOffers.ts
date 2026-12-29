// The offers in the small card top right that come by themselves: an update, once the card about phone and tablet, and
// once the invitation to the community server. All wait while the setup, the tour, another card or the layout editor is
// open (`calm`).
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { t } from "../i18n";
import { communityDone, communityLater, communityOfferDue, communityProgress } from "../onboarding/community";
import { remoteOfferDone, remoteOfferDue, remoteOfferLater, remoteSetupUsage, windowUse } from "../onboarding/remoteOffer";
import { needsSetup } from "../onboarding/state";
import { autoUpdatePresentSeconds, autoUpdateReady, autoUpdateWaitingUntil, updateAvailable, updateFailed, updateModeOf, updateReady } from "../onboarding/updatePolicy";
import { onRemoteStatus } from "../remote/remoteApi";
import type { CommunityOffer, Onboarding, Profile, RemoteOffer, Usage } from "../types";

/** Updates (onboarding/updatePolicy.ts). The host downloads and verifies a new version in the background first; only
 * then does it show up. Mode "auto": countdown card, then the host installs (not while a game runs; "Später" waits 6
 * hours; after a failed attempt only the notice, and a version whose update did not arrive is never tried again by
 * itself). It also waits until a release is 30 minutes old and, for all users, starts only while someone is at the PC; the
 * notice then says why it waits. Mode "manual" (and copies that cannot update themselves): the notice at every start;
 * "Später" hides it until the next start. Only whether someone used the PC in the last two minutes is read: the idle
 * seconds themselves would render the caller on every host update. `unattended`: calm except
 * for a card that has stepped aside for now (App.tsx, hintAside): only the automatic update does not wait for it. */
export function useUpdateOffer(settings: Profile["settings"], calm: boolean, gameRunning: boolean, unattended = false) {
  const { run, toast } = useDeckActions();
  const updateState = useSnapshot((s) => s.update);
  const present = useSnapshot((s) => s.activity ? s.activity.idleSeconds < autoUpdatePresentSeconds : undefined);
  // An update closes EmberDeck: a capture that is not saved yet waits ten minutes at most, and the countdown with it.
  const unsaved = useSnapshot((s) => !!s.capture?.waiting);
  const updateMode = updateModeOf(settings);
  const [updateLater, setUpdateLater] = useState(0);
  // "Später" on the notice: the version hidden in this session (EmberDeck reminds again at the next start).
  const [hidden, setHidden] = useState<string | null>(null);
  const autoUpdate = (calm || unattended) && autoUpdateReady(updateState, { mode: updateMode, game: gameRunning || unsaved, laterUntil: updateLater, idleSeconds: present === undefined ? undefined : present ? 0 : autoUpdatePresentSeconds, now: Date.now() });
  const updateNotice = calm && !autoUpdate && updateAvailable(updateState)
    && (!updateState.canInstall || updateReady(updateState))
    && (updateMode === "manual" || !updateState.canInstall || !!updateState.error || updateFailed(updateState) || autoUpdateWaitingUntil(updateState, updateMode, Date.now()) !== null)
    && updateState.latest !== hidden;
  // "automatic": the host checks for a game once more right before the installer starts.
  const installAutomatic = useCallback(() => void run("update.install", { automatic: true }), [run]);
  /** "Später" on the countdown card. */
  const later = () => { setUpdateLater(Date.now() + 6 * 3600_000); toast(t("Das Update wartet. EmberDeck fragt in 6 Stunden wieder.")); };
  /** "Später" on the notice: hidden until the next start. */
  const skip = () => { setHidden(updateState?.latest ?? null); toast(t("EmberDeck erinnert beim nächsten Start wieder an das Update.")); };
  return { updateState, updateMode, autoUpdate, updateNotice, installAutomatic, later, skip };
}

/** "Neu: EmberDeck auf Handy oder Tablet" (onboarding/remoteOffer.ts): for a profile from before phone and tablet whose
 * setup is finished or skipped, while the PC shows on the panel with remote access off. The PC's status is read once
 * (and kept current by its "remote" event); without an answer there is no card. `active`: a ready PC window (not a
 * device, no failed start). `free`: calm, after what's new, not in standby or with OLED protection, and no card before
 * it. It comes in every session until it is answered. "Einrichten" hands the preselected usage to `start` (the phone and
 * tablet part of the setup as a re-run, shell/useTour.ts), which also marks the card as answered; a second tap while
 * that starts does nothing. */
export function useRemoteOffer(profile: Profile, { active, free, start }: { active: boolean; free: boolean; start: (usage: Usage) => unknown }) {
  const { run, update, toast } = useDeckActions();
  const starting = useRef(false);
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
  const notice = free && open && pc?.usage === "panel" && pc.enabled === false && remoteOfferDue(offer, Date.now());
  const setOffer = (change: (offer: RemoteOffer | undefined) => RemoteOffer, options?: { history: boolean }) =>
    update((p) => { p.settings.onboarding = { ...p.settings.onboarding, remoteOffer: change(p.settings.onboarding?.remoteOffer) }; }, options);
  // Switched on elsewhere (the settings, "Handy & Tablet"): the card is answered for good, it never comes back.
  const switchedOn = open && !!pc && (pc.usage === "devices" || pc.usage === "both" || pc.enabled === true);
  const answered = useEffectEvent(() => setOffer(remoteOfferDone, { history: false }));
  useEffect(() => { if (switchedOn) answered(); }, [switchedOn]);
  return {
    notice,
    windowUse: windowUse(profile.settings),
    /** The first "Später" pauses for 7 days; on the card that came back it ends the offer. */
    later: () => {
      const first = offer?.later === undefined;
      setOffer((o) => remoteOfferLater(o, Date.now()));
      if (first) toast(t("EmberDeck zeigt den Hinweis in 7 Tagen noch einmal."));
    },
    decline: () => setOffer(remoteOfferDone),
    setUp: () => {
      if (starting.current) return;
      starting.current = true;
      void Promise.resolve(start(remoteSetupUsage(profile.settings))).finally(() => { starting.current = false; });
    },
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
