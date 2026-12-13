// The guided tour, the small cards that offer it and what's new, and the setup run again from the help.
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useDeckActions, useSnapshotStore } from "../DeckContext";
import { locale, t } from "../i18n";
import { newsTour } from "../onboarding/newsTour";
import { remoteOfferDone } from "../onboarding/remoteOffer";
import { showWhatsNew } from "../onboarding/state";
import type { TourRun } from "../onboarding/Tour";
import type { TourChapter } from "../onboarding/tourChapters";
import { releaseFor } from "../onboarding/whatsNew";
import { usages, type Profile, type Usage } from "../types";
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
 * "Abbrechen" can restore it. If saving the slot fails, the setup does not open. `closeSettings` closes the settings.
 * The usage (panel, phones and tablets, both) lives on the PC, not in the profile: the re-run starts with the PC's and
 * "Abbrechen" gives it back if the setup changed it. Paired devices stay paired. `remote` (the update card,
 * onboarding/remoteOffer.ts): only the phone and tablet part, starting at the usage with `remote.usage` preselected; the
 * card counts as answered, also in the backup, so "Abbrechen" does not bring it back. */
export function useSetupRerun(profile: Profile, closeSettings: () => void) {
  const { run, update, replace, toast } = useDeckActions();
  const rerunBackup = useRef<Profile | null>(null);
  const rerunUsage = useRef<{ usage: Usage; enabled: boolean } | null>(null);
  const start = async (remote?: { usage: Usage }) => {
    closeSettings();
    const backup = setupBackup(profile);
    if (remote) backup.settings.onboarding = { ...backup.settings.onboarding, remoteOffer: remoteOfferDone(backup.settings.onboarding?.remoteOffer) };
    const saved = await run("profiles.create", { name: t("Vor der Einrichtung {value}", { value: new Date().toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) }), profile: backup, auto: true });
    if (!saved) return;
    rerunBackup.current = backup;
    const status = await run("remote.status", {}, { quiet: true });
    const usage = (usages as readonly unknown[]).includes(status?.usage) ? status!.usage : undefined;
    rerunUsage.current = usage ? { usage, enabled: status!.enabled === true } : null;
    update((p) => {
      const o = p.settings.onboarding;
      p.settings.onboarding = remote
        ? { ...o, setup: undefined, step: "usage", path: "remote", rerun: true, apply: undefined, usage: remote.usage, devicePreset: undefined, remoteOffer: remoteOfferDone(o?.remoteOffer) }
        : { ...o, setup: undefined, step: "welcome", path: "custom", rerun: true, apply: undefined, usage, devicePreset: undefined };
    });
  };
  const cancel = async () => {
    // The phone and tablet part always starts on the panel with remote access off (the update card only shows then):
    // also after a restart in the middle, when nothing was kept in memory, "Abbrechen" goes back to exactly that.
    const remotePath = profile.settings.onboarding?.path === "remote";
    const backup = rerunBackup.current, before = rerunUsage.current ?? (remotePath ? { usage: "panel" as const, enabled: false } : null);
    rerunBackup.current = null;
    rerunUsage.current = null;
    if (backup) { replace(backup); toast(t("Einrichtung abgebrochen. Der vorige Stand ist wiederhergestellt.")); }
    else update((p) => { p.settings.onboarding = { ...p.settings.onboarding, setup: "done", step: undefined, rerun: undefined, apply: undefined, usage: undefined, devicePreset: undefined, ...(remotePath ? { path: undefined } : {}) }; });
    // The usage step may have told the PC another usage already ("Weiter"): it gets the one from before the re-run, and
    // remote access as it was.
    if (before) {
      const now = await run("remote.status", {}, { quiet: true });
      if (now?.usage !== before.usage) await run("remote.usage", { usage: before.usage });
      if (now && now.enabled !== before.enabled) await run("remote.configure", { enabled: before.enabled });
    }
  };
  /** The setup finished: the kept profile is no longer needed. */
  const finish = () => { rerunBackup.current = null; rerunUsage.current = null; };
  return { start, cancel, finish };
}
