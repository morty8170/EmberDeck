// The guided tour and the setup re-run as values: which run starts, what is saved afterwards, what is kept as a backup.
import { isNewsChapter } from "../onboarding/newsTour";
import type { TourRun } from "../onboarding/Tour";
import { chapterById, chaptersFor } from "../onboarding/tourChapters";
import type { Onboarding, Profile, Snapshot, Usage } from "../types";

/** The run for the tour: the given chapters, or all that fit this profile, PC and usage (null: not known). With given
 * chapters it continues where the tour was paused when that chapter is among them. Null when no chapter fits. */
export function tourRunFor(profile: Profile, snapshot: Snapshot, ids?: string[], usage?: Usage | null): TourRun | null {
  const all = chaptersFor(profile, snapshot, { usage });
  const list = ids ? ids.map(chapterById).filter((c): c is NonNullable<typeof c> => !!c) : all;
  if (!list.length) return null;
  const resume = profile.settings.onboarding?.tour?.resume;
  const at = !ids || !resume ? 0 : Math.max(0, list.findIndex((c) => c.id === resume.chapter));
  return { chapters: list, chapter: at, step: resume && list[at]?.id === resume.chapter ? Math.min(resume.step, list[at].steps.length - 1) : 0 };
}

/** The onboarding state after a tour: the finished chapters added (the last 30 kept) and where to continue. */
export function withTourProgress(onboarding: Onboarding | undefined, doneIds: string[], resume?: { chapter: string; step: number }): Onboarding {
  const tour = onboarding?.tour ?? { done: [] };
  return { ...onboarding, tour: { done: [...new Set([...tour.done, ...doneIds])].slice(-30), dismissed: tour.dismissed, resume } };
}

/** The what's-new tour leaves the regular tour's progress alone: its chapter "news-<version>" is no chapter name of
 * the regular tour, and saving it would make the stored onboarding state invalid (which then drops all of it). */
export const isNewsRun = (run: TourRun | null) => !!run?.chapters.length && run.chapters.every((c) => isNewsChapter(c.id));

/** The profile as it is before the setup runs again, as a finished setup (for the profile slot and for "Abbrechen"). */
export function setupBackup(profile: Profile): Profile {
  const backup = structuredClone(profile);
  if (backup.settings.onboarding) backup.settings.onboarding = { ...backup.settings.onboarding, step: undefined, rerun: undefined, apply: undefined, usage: undefined, devicePreset: undefined,
    remoteDevice: undefined, remoteVia: undefined, pairedDevice: undefined, setup: backup.settings.onboarding.setup ?? "done" };
  return backup;
}
