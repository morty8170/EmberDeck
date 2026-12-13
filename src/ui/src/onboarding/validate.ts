// Shape check for settings.onboarding (used by validateProfile; no other imports, so no cycle with profile.ts).
import { interests, setupSteps, usages, type Onboarding } from "../types";

const chapterIds = /^[a-z]{2,20}$/;
const time = (v: unknown) => v === undefined || (typeof v === "number" && Number.isFinite(v) && v >= 0);
function validCommunity(value: unknown) {
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const c = value as Record<string, unknown>;
  return time(c.since) && time(c.later) && (c.done === undefined || typeof c.done === "boolean");
}
function validRemoteOffer(value: unknown) {
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  return time(r.shown) && time(r.later) && (r.done === undefined || typeof r.done === "boolean");
}
/** Shape check used by validateProfile. */
export function validOnboarding(value: unknown): value is Onboarding | undefined {
  if (value === undefined) return true;
  if (!value || typeof value !== "object") return false;
  const o = value as Record<string, unknown>;
  const tour = o.tour as Record<string, unknown> | undefined;
  const resume = tour?.resume as Record<string, unknown> | undefined;
  return validCommunity(o.community) && validRemoteOffer(o.remoteOffer)
    && (o.setup === undefined || o.setup === "done" || o.setup === "skipped")
    && (o.step === undefined || (setupSteps as readonly unknown[]).includes(o.step))
    && (o.path === undefined || o.path === "quick" || o.path === "custom" || o.path === "remote")
    && (o.usage === undefined || (usages as readonly unknown[]).includes(o.usage))
    && (o.devicePreset === undefined || (typeof o.devicePreset === "string" && o.devicePreset.length <= 40))
    && (o.rerun === undefined || typeof o.rerun === "boolean")
    && (o.apply === undefined || o.apply === "replace" || o.apply === "add")
    && (o.interests === undefined || (Array.isArray(o.interests) && o.interests.length <= interests.length && o.interests.every((i) => (interests as readonly unknown[]).includes(i))))
    && (o.preset === undefined || (typeof o.preset === "string" && o.preset.length <= 40))
    && (o.seenVersion === undefined || (typeof o.seenVersion === "string" && o.seenVersion.length <= 20))
    && (o.claudeLimitsNotice === undefined || typeof o.claudeLimitsNotice === "boolean")
    && (tour === undefined || (typeof tour === "object" && tour !== null && Array.isArray(tour.done) && tour.done.length <= 30 && tour.done.every((c) => typeof c === "string" && chapterIds.test(c))
      && (tour.dismissed === undefined || typeof tour.dismissed === "boolean")
      && (resume === undefined || (typeof resume === "object" && resume !== null && typeof resume.chapter === "string" && chapterIds.test(resume.chapter) && Number.isInteger(resume.step) && (resume.step as number) >= 0 && (resume.step as number) < 20))));
}
