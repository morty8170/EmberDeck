// The guided tour, the small cards that offer it and what's new, and the setup run again from the help.
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useDeckActions, useSnapshotStore } from "../DeckContext";
import { locale, t } from "../i18n";
import { designQuestionDue, forUsage, newsOffer, withToursOffered, type EarlierTour } from "../onboarding/newsTour";
import { remoteOfferDone } from "../onboarding/remoteOffer";
import { showWhatsNew } from "../onboarding/state";
import type { TourRun } from "../onboarding/Tour";
import type { TourChapter } from "../onboarding/tourChapters";
import { releaseNotes } from "../onboarding/releaseNotes";
import { usages, type Profile, type Usage } from "../types";
import { isNewsRun, setupBackup, tourRunFor, withTourProgress } from "./tourRuns";

/** The tour and the card top right (`hint`): the tour offer after the setup, or what's new once after an update. What's
 * new is offered only when the app gets ready or the version becomes known, never over the setup, the tour or another
 * card; later profile edits do not open it again. `leave` closes dialogs and the settings and leaves the layout editor
 * (before a tour starts and when it ends). `usage`: the PC's (null while unknown); "all chapters that fit" follow it. */
export function useTour({ profile, version, ready, blocked, setupOpen, leave, usage = null, held = false }: {
  profile: Profile;
  version: string;
  ready: boolean;
  blocked: boolean;
  setupOpen: boolean;
  leave: () => void;
  usage?: Usage | null;
  /** What's new waits (the question about the anonymous usage numbers is due or not known yet, usage/useUsagePrompt.ts). */
  held?: boolean;
}) {
  const { update, toast } = useDeckActions();
  const store = useSnapshotStore();
  const [tourRun, setTourRun] = useState<TourRun | null>(null);
  const [hint, setHint] = useState<"tour" | "news" | null>(null);
  // The release notes load only when what's new may be offered (onboarding/releaseNotes.ts); once they are there, the
  // same conditions are checked again. While they load for it, what's new is pending (`newsPending`): App keeps the
  // other cards back meanwhile, so none shows for those milliseconds and steps back when what's new comes. It ends with
  // the check that follows (offered or not) or a failed load, never later.
  const [notes, setNotes] = useState(releaseNotes.now);
  const [newsPending, setNewsPending] = useState(false);
  // The question about the design on that card. Decided when it opens: a tap on a design answers it, but the card stays on
  // it until "Weiter". Kept here, not in the card, which can step aside and come back (App.tsx, hintAside). `newsQuiet`: a
  // quiet version, so the question is all the card shows.
  const [newsDesign, setNewsDesign] = useState(false);
  const [newsQuiet, setNewsQuiet] = useState(false);
  const seen = () => update((p) => { p.settings.onboarding = { ...p.settings.onboarding, seenVersion: version }; });
  const setTourOffer = (tourOffer?: true) => update((p) => { p.settings.onboarding = { ...p.settings.onboarding, tourOffer }; });
  const offerNews = useEffectEvent(() => {
    // The tour offer of before a restart comes back once; what's new then waits for the next start.
    if (ready && !blocked && !setupOpen && !tourRun && hint === null && profile.settings.onboarding?.tourOffer) { setTourOffer(); setNewsPending(false); setHint("tour"); return; }
    if (!(ready && !blocked && !held && !setupOpen && !tourRun && hint === null && showWhatsNew(profile, version))) { setNewsPending(false); return; }
    if (!notes) {
      setNewsPending(true);
      void releaseNotes().then(setNotes, () => setNewsPending(false));
      return;
    }
    setNewsPending(false);
    const release = notes.releaseFor(version);
    if (!release) return;
    // A quiet version (whatsNew.ts, 0.33.1: only the question about the usage numbers comes) shows no card: it only
    // counts as seen, so the next version's what's new comes as always. The question about the design still comes once, on
    // its own: whoever skipped the version that brought the designs would never be asked otherwise.
    const askDesign = designQuestionDue(profile.settings, version);
    if (release.quiet && !askDesign) { seen(); return; }
    setNewsDesign(askDesign);
    setNewsQuiet(release.quiet);
    setHint("news");
  });
  useEffect(() => { offerNews(); }, [ready, version, setupOpen, notes, held]);
  const saveTour = (doneIds: string[], resume?: { chapter: string; step: number }) =>
    update((p) => { p.settings.onboarding = withTourProgress(p.settings.onboarding, doneIds, resume); });
  const onboarding = profile.settings.onboarding;
  const offer = useMemo(() => version ? newsOffer(onboarding, version) : { chapter: null, offered: [], earlier: false }, [onboarding, version]);
  const begin = (run: TourRun) => { leave(); setHint(null); setTourRun(run); };
  return {
    tourRun,
    /** The tour moved on (for resuming later). */
    moveTour: setTourRun,
    hint,
    /** What's new may come and waits for its release notes (a few ms): no other card meanwhile (App.tsx, calm). */
    newsPending,
    /** What's new as a tour (onboarding/newsTour.ts): this version's own, plus one skipped tour when it is short; null for
     * fix releases. */
    newsChapter: offer.chapter,
    /** More skipped tours than the card carries: it says so in one line, they wait in Hilfe & Info. */
    newsEarlier: offer.earlier,
    /** The card first asks for the design, Classic or Glass (once after the update that brought both). */
    newsDesign: hint === "news" && newsDesign,
    /** The question is all the card shows (a quiet version). */
    newsQuiet,
    /** "Weiter" after the question, with or without a choice: what's new follows, and it is not asked again. */
    passDesign: () => { setNewsDesign(false); update((p) => { p.settings.onboarding = { ...p.settings.onboarding, designAsked: true }; }); },
    /** "Später" for the question (a tap beside the card, or nobody there for a while, NewsSpotlight.tsx): the card goes,
     * nothing is recorded, and it comes again at the next start. */
    postponeNews: () => setHint(null),
    /** An earlier tour from the list in Hilfe & Info: it counts as offered, so it leaves the list. */
    startEarlierTour: (entry: EarlierTour) => {
      update((p) => { p.settings.onboarding = withToursOffered(p.settings.onboarding, entry.keys); });
      begin({ chapters: [forUsage(entry.chapter, usage)], chapter: 0, step: 0 });
    },
    /** The given chapters (continuing a paused one), or all that fit. */
    startTour: (ids?: string[]) => { const run = tourRunFor(profile, store.get(), ids, usage); if (run) { if (onboarding?.tourOffer) setTourOffer(); begin(run); } },
    startNewsTour: (chapter: TourChapter) => begin({ chapters: [forUsage(chapter, usage)], chapter: 0, step: 0 }),
    /** The setup finished and asks for the tour offer. */
    offerTour: () => { setHint("tour"); setTourOffer(true); },
    /** "Nein, danke" on the tour offer: the tour stays in the help. */
    declineTour: () => { setHint(null); update((p) => { p.settings.onboarding = { ...p.settings.onboarding, tourOffer: undefined, tour: { done: p.settings.onboarding?.tour?.done ?? [], dismissed: true } }; }); toast(t("Die Tour findest du unter Einstellungen → Hilfe & Info.")); },
    /** The what's-new card is answered: this version counts as seen. (Closing it never says anything about the anonymous
     * usage numbers: they are opt-in and have their own question, usage/ConsentDialog.tsx.) */
    closeNews: () => {
      setHint(null);
      // A quiet version's card carried no tour, so it records none.
      if (newsQuiet) { seen(); return; }
      // The tours the card carried count as offered, started or not; the ones it only mentioned stay in Hilfe & Info.
      update((p) => { p.settings.onboarding = { ...withToursOffered(p.settings.onboarding, newsOffer(p.settings.onboarding, version).offered), seenVersion: version }; });
    },
    pauseTour: (at: TourRun, doneIds: string[]) => {
      setTourRun(null); leave();
      if (!isNewsRun(at)) saveTour(doneIds, { chapter: at.chapters[at.chapter].id, step: at.step });
      toast(t("Tour pausiert. Weiter geht es unter Einstellungen → Hilfe & Info."));
    },
    endTour: (doneIds: string[]) => {
      const news = isNewsRun(tourRun);
      setTourRun(null); leave();
      if (!news) saveTour(doneIds);
      // Its window closed with the tour: where to find it again.
      if (doneIds.includes("devices") && usage !== "devices") toast(t("Tour beendet. „Handy & Tablet“ findest du jederzeit in den Einstellungen."));
      else if (doneIds.length && !news) toast(t("Tour beendet. Weitere Bereiche erklärt dir Einstellungen → Hilfe & Info."));
    },
  };
}

/** Running the setup again (help): the profile as it is now is saved as a profile slot first and kept in memory, so
 * "Abbrechen" can restore it. If saving the slot fails, the setup does not open. `closeSettings` closes the settings.
 * The usage (panel, phones and tablets, both) lives on the PC, not in the profile: the re-run starts with the PC's and
 * "Abbrechen" gives it back if the setup changed it. Paired devices stay paired. `remote` (the update card,
 * onboarding/remoteOffer.ts): only the phone and tablet part, starting at the usage with `remote.usage` preselected; the
 * card counts as answered, also in the backup, so "Abbrechen" does not bring it back. */
export function useSetupRerun(profile: Profile, closeSettings: () => void) {
  const { run, update, replace, toast } = useDeckActions();
  const rerunBackup = useRef<Profile | null>(null);
  const start = async (remote?: { usage: Usage }) => {
    closeSettings();
    const backup = setupBackup(profile);
    if (remote) backup.settings.onboarding = { ...backup.settings.onboarding, remoteOffer: remoteOfferDone(backup.settings.onboarding?.remoteOffer) };
    const saved = await run("profiles.create", { name: t("Vor der Einrichtung {value}", { value: new Date().toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) }), profile: backup, auto: true });
    if (!saved) return;
    rerunBackup.current = backup;
    const status = await run("remote.status", {}, { quiet: true });
    const usage = (usages as readonly unknown[]).includes(status?.usage) ? status!.usage : undefined;
    // Kept in the setup's own memory in the profile (not only here), so "Abbrechen" after a restart in the middle gives
    // back exactly this; removed when the setup ends.
    const rerunBefore = usage ? { usage, enabled: status!.enabled === true, startHidden: status!.startHidden === true } : undefined;
    update((p) => {
      const o = p.settings.onboarding;
      // A device choice left from an earlier run never preselects this one (types.ts: removed when the setup ends).
      const fresh = { setup: undefined, rerun: true, apply: undefined, devicePreset: undefined, remoteDevice: undefined, remoteVia: undefined, pairedDevice: undefined, rerunBefore } as const;
      p.settings.onboarding = remote
        ? { ...o, ...fresh, step: "usage", path: "remote", usage: remote.usage, remoteOffer: remoteOfferDone(o?.remoteOffer) }
        : { ...o, ...fresh, step: "welcome", path: "custom", usage };
    });
  };
  const cancel = async () => {
    // The phone and tablet part always starts on the panel with remote access off (the update card only shows then):
    // also without a kept state (a profile from before it was kept), "Abbrechen" goes back to exactly that.
    const o = profile.settings.onboarding;
    const remotePath = o?.path === "remote";
    const backup = rerunBackup.current;
    const before = o?.rerunBefore ?? (remotePath ? { usage: "panel" as const, enabled: false } : null);
    rerunBackup.current = null;
    if (backup) { if (replace(backup)) toast(t("Einrichtung abgebrochen. Der vorige Stand ist wiederhergestellt.")); }
    else update((p) => { p.settings.onboarding = { ...p.settings.onboarding, setup: "done", step: undefined, rerun: undefined, apply: undefined, usage: undefined, devicePreset: undefined,
      remoteDevice: undefined, remoteVia: undefined, pairedDevice: undefined, rerunBefore: undefined, ...(remotePath ? { path: undefined } : {}) }; });
    // The usage step may have told the PC another usage already ("Weiter"): it gets the one from before the re-run, and
    // remote access and the hidden start as they were. Judged by the PC's answer to the usage (a usage for devices can
    // switch remote access on by itself), and sent anyway when the PC's state is not known.
    if (before) {
      let now = await run("remote.status", {}, { quiet: true }) ?? null;
      if (now?.usage !== before.usage) now = await run("remote.usage", { usage: before.usage }) ?? null;
      const change: { enabled?: boolean; startHidden?: boolean } = {};
      if (!now || now.enabled !== before.enabled) change.enabled = before.enabled;
      if (before.startHidden !== undefined && (!now || now.startHidden !== before.startHidden)) change.startHidden = before.startHidden;
      if (change.enabled !== undefined || change.startHidden !== undefined) await run("remote.configure", change);
    }
  };
  /** The setup finished: the kept profile is no longer needed (the setup's end writes its memory away, rerunBefore too). */
  const finish = () => { rerunBackup.current = null; };
  return { start, cancel, finish };
}
