// First-run setup state. The setup only opens for a profile that started as a first run (it carries
// `onboarding.step`); profiles from before 0.14 have no onboarding field and are never sent through it.
import { defaultProfile, profileSchema } from "../profile";
import { setupSteps, type Profile, type SetupStep } from "../types";
import type { Language } from "../i18n";

export { setupSteps };

/** What Windows says about the clock, read once for a new profile (later the settings decide). Reduced motion is on
 * in every new profile anyway (profile.ts), whatever Windows' "Animation effects" say. */
export interface SystemPreferences {
  /** The region's usual clock: true for 12 hours (am/pm). */
  hour12?: boolean;
}

export function systemPreferences(): SystemPreferences {
  let hour12: boolean | undefined;
  try { hour12 = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12; } catch { hour12 = undefined; }
  return { hour12 };
}

/** Default profile for a PC without a saved profile, and for "Alles zurücksetzen" and "Neu einrichten": same defaults
 * (reduced motion on), plus the setup at its first step. The 12/24-hour clock starts as Windows has it; existing
 * profiles are never changed by this. The profile starts at the current migration state: the one-time migrations are
 * for older profiles and must not undo what is chosen in the setup (for example the animations). */
export function firstRunProfile(language: Language = "de", system: SystemPreferences = systemPreferences()): Profile {
  const profile = defaultProfile();
  profile.settings.language = language;
  profile.settings.onboarding = { step: "welcome" };
  profile.settings.schema = profileSchema;
  if (system.hour12 !== undefined) profile.settings.clock24 = !system.hour12;
  return profile;
}

export const needsSetup = (profile: Profile) => {
  const o = profile.settings.onboarding;
  return !!o && !o.setup && o.step !== undefined;
};

/** Steps of a path. The display step only appears when there is more than one monitor to choose from. */
export function stepsFor(path: "quick" | "custom", monitors: number): SetupStep[] {
  const steps: SetupStep[] = path === "quick" ? ["welcome", "display", "summary"] : [...setupSteps];
  return monitors > 1 ? steps : steps.filter((s) => s !== "display");
}
export function nextStep(path: "quick" | "custom", monitors: number, step: SetupStep): SetupStep | null {
  const steps = stepsFor(path, monitors);
  const index = steps.indexOf(step);
  return index >= 0 && index < steps.length - 1 ? steps[index + 1] : null;
}
export function previousStep(path: "quick" | "custom", monitors: number, step: SetupStep): SetupStep | null {
  const steps = stepsFor(path, monitors);
  const index = steps.indexOf(step);
  return index > 0 ? steps[index - 1] : null;
}

/** "What's new" once per version after an update; not on a first run (that one shows the setup). */
export function showWhatsNew(profile: Profile, version: string): boolean {
  if (!version) return false;
  const o = profile.settings.onboarding;
  if (o?.step !== undefined && !o.setup) return false;
  return o?.seenVersion !== version;
}

export { validOnboarding } from "./validate";
