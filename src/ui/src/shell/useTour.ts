// The guided tour, the small cards that offer it and what's new, and the setup run again from the help.
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useDeckActions, useSnapshotStore } from "../DeckContext";
import { locale, t } from "../i18n";
import { newsTour } from "../onboarding/newsTour";
import { showWhatsNew } from "../onboarding/state";
import type { TourRun } from "../onboarding/Tour";
import type { TourChapter } from "../onboarding/tourChapters";
import { releaseFor } from "../onboarding/whatsNew";
import type { Profile } from "../types";
import { isNewsRun, setupBackup, tourRunFor, withTourProgress } from "./tourRuns";

/** The tour and the card top right (`hint`): the tour offer after the setup, or what's new once after an update. What's
 * new is offered only when the app gets ready or the version becomes known, never over the setup, the tour or another
 * card; later profile edits do not open it again. `leave` closes dialogs and the settings and leaves the layout editor
 * (before a tour starts and when it ends). */
export function useTour({ profile, version, ready, blocked, setupOpen, leave }: {
  profile: Profile;
  version: string;
  ready: boolean;
  blocked: boolean;
  setupOpen: boolean;
  leave: () => void;
}) {
  const { update, toast } = useDeckActions();
  const store = useSnapshotStore();
  const [tourRun, setTourRun] = useState<TourRun | null>(null);
  const [hint, setHint] = useState<"tour" | "news" | null>(null);
  const offerNews = useEffectEvent(() => {
    if (ready && !blocked && !setupOpen && !tourRun && hint === null && showWhatsNew(profile, version) && releaseFor(version)) setHint("news");
  });
  useEffect(() => { offerNews(); }, [ready, version, setupOpen]);
  const markSeen = () => update((p) => { p.settings.onboarding = { ...p.settings.onboarding, seenVersion: version }; });
  const saveTour = (doneIds: string[], resume?: { chapter: string; step: number }) =>
    update((p) => { p.settings.onboarding = withTourProgress(p.settings.onboarding, doneIds, resume); });
  const begin = (run: TourRun) => { leave(); setHint(null); setTourRun(run); };
  return {
    tourRun,
    /** The tour moved on (for resuming later). */
    moveTour: setTourRun,
    hint,
    /** What's new as a tour (onboarding/newsTour.ts): from the version seen last up to this one; null for fix releases. */
    newsChapter: version ? newsTour(profile.settings.onboarding?.seenVersion, version) : null,
    /** The given chapters (continuing a paused one), or all that fit. */
    startTour: (ids?: string[]) => { const run = tourRunFor(profile, store.get(), ids); if (run) begin(run); },
    startNewsTour: (chapter: TourChapter) => begin({ chapters: [chapter], chapter: 0, step: 0 }),
    /** The setup finished and asks for the tour offer. */
    offerTour: () => setHint("tour"),
    /** "Nein, danke" on the tour offer: the tour stays in the help. */
    declineTour: () => { setHint(null); update((p) => { p.settings.onboarding = { ...p.settings.onboarding, tour: { done: p.settings.onboarding?.tour?.done ?? [], dismissed: true } }; }); toast(t("Die Tour findest du unter Einstellungen → Hilfe & Info.")); },
    /** The what's-new card is answered: this version counts as seen. */
    closeNews: () => { setHint(null); markSeen(); },
    pauseTour: (at: TourRun, doneIds: string[]) => {
      setTourRun(null); leave();
      if (!isNewsRun(at)) saveTour(doneIds, { chapter: at.chapters[at.chapter].id, step: at.step });
      toast(t("Tour pausiert. Weiter geht es unter Einstellungen → Hilfe & Info."));
    },
    endTour: (doneIds: string[]) => {
      const news = isNewsRun(tourRun);
      setTourRun(null); leave();
      if (!news) saveTour(doneIds);
      if (doneIds.length && !news) toast(t("Tour beendet. Weitere Bereiche erklärt dir Einstellungen → Hilfe & Info."));
    },
  };
}

/** Running the setup again (help): the profile as it is now is saved as a profile slot first and kept in memory, so
 * "Abbrechen" can restore it. If saving the slot fails, the setup does not open. `closeSettings` closes the settings. */
export function useSetupRerun(profile: Profile, closeSettings: () => void) {
  const { run, update, replace, toast } = useDeckActions();
  const rerunBackup = useRef<Profile | null>(null);
  const start = async () => {
    closeSettings();
    const backup = setupBackup(profile);
    const saved = await run("profiles.create", { name: t("Vor der Einrichtung {value}", { value: new Date().toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) }), profile: backup, auto: true });
    if (!saved) return;
    rerunBackup.current = backup;
    update((p) => { p.settings.onboarding = { ...p.settings.onboarding, setup: undefined, step: "welcome", path: "custom", rerun: true, apply: undefined }; });
  };
  const cancel = () => {
    const backup = rerunBackup.current;
    rerunBackup.current = null;
    if (backup) { replace(backup); toast(t("Einrichtung abgebrochen. Der vorige Stand ist wiederhergestellt.")); }
    else update((p) => { p.settings.onboarding = { ...p.settings.onboarding, setup: "done", step: undefined, rerun: undefined, apply: undefined }; });
  };
  /** The setup finished: the kept profile is no longer needed. */
  const finish = () => { rerunBackup.current = null; };
  return { start, cancel, finish };
}
