// Shape check for settings.onboarding (used by validateProfile; no other imports, so no cycle with profile.ts).
import { interests, retiredSetupSteps, setupDeviceKinds, setupSteps, setupVias, usages, type Onboarding } from "../types";

const chapterIds = /^[a-z]{2,20}$/;
const deviceId = /^[A-Za-z0-9_-]{1,64}$/;
const time = (v: unknown) => v === undefined || (typeof v === "number" && Number.isFinite(v) && v >= 0);
/** An offer's state (community invitation, phone and tablet card): the given times and `done`. */
function validOffer(value: unknown, times: readonly string[]) {
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const c = value as Record<string, unknown>;
  return times.every((key) => time(c[key])) && (c.done === undefined || typeof c.done === "boolean");
}
/** Shape check used by validateProfile. */
export function validOnboarding(value: unknown): value is Onboarding | undefined {
  if (value === undefined) return true;
  if (!value || typeof value !== "object") return false;
  const o = value as Record<string, unknown>;
  const tour = o.tour as Record<string, unknown> | undefined;
  const resume = tour?.resume as Record<string, unknown> | undefined;
  const before = o.rerunBefore as Record<string, unknown> | undefined;
  const validBefore = before === undefined || (!!before && typeof before === "object" && !Array.isArray(before)
    && (usages as readonly unknown[]).includes(before.usage) && typeof before.enabled === "boolean"
    && (before.startHidden === undefined || typeof before.startHidden === "boolean"));
  return validOffer(o.community, ["since", "later"]) && validOffer(o.remoteOffer, ["later"]) && validBefore
    && (o.setup === undefined || o.setup === "done" || o.setup === "skipped")
    && (o.step === undefined || ([...setupSteps, ...retiredSetupSteps] as readonly unknown[]).includes(o.step))
    && (o.path === undefined || o.path === "quick" || o.path === "custom" || o.path === "remote")
    && (o.usage === undefined || (usages as readonly unknown[]).includes(o.usage))
    && (o.devicePreset === undefined || (typeof o.devicePreset === "string" && o.devicePreset.length <= 40))
    && (o.remoteDevice === undefined || (setupDeviceKinds as readonly unknown[]).includes(o.remoteDevice))
    && (o.remoteVia === undefined || (setupVias as readonly unknown[]).includes(o.remoteVia))
    && (o.pairedDevice === undefined || (typeof o.pairedDevice === "string" && deviceId.test(o.pairedDevice)))
    && (o.rerun === undefined || typeof o.rerun === "boolean")
    && (o.apply === undefined || o.apply === "replace" || o.apply === "add")
    && (o.interests === undefined || (Array.isArray(o.interests) && o.interests.length <= interests.length && o.interests.every((i) => (interests as readonly unknown[]).includes(i))))
    && (o.preset === undefined || (typeof o.preset === "string" && o.preset.length <= 40))
    && (o.seenVersion === undefined || (typeof o.seenVersion === "string" && o.seenVersion.length <= 20))
    && (o.tourOffer === undefined || typeof o.tourOffer === "boolean")
    && (o.designAsked === undefined || typeof o.designAsked === "boolean")
    && (o.toursOffered === undefined || (Array.isArray(o.toursOffered) && o.toursOffered.length <= 60 && o.toursOffered.every((v) => typeof v === "string" && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(v))))
    && (o.claudeLimitsNotice === undefined || typeof o.claudeLimitsNotice === "boolean")
    && (tour === undefined || (typeof tour === "object" && tour !== null && Array.isArray(tour.done) && tour.done.length <= 30 && tour.done.every((c) => typeof c === "string" && chapterIds.test(c))
      && (tour.dismissed === undefined || typeof tour.dismissed === "boolean")
      && (resume === undefined || (typeof resume === "object" && resume !== null && typeof resume.chapter === "string" && chapterIds.test(resume.chapter) && Number.isInteger(resume.step) && (resume.step as number) >= 0 && (resume.step as number) < 20))));
}
