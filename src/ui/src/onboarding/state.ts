// First-run setup state. The setup only opens for a profile that started as a first run (it carries
// `onboarding.step`); profiles from before 0.14 have no onboarding field and are never sent through it.
import { defaultProfile, profileSchema } from "../profile";
import { setupSteps, usages, type Onboarding, type Profile, type SetupStep, type Usage } from "../types";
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

/** The usage the setup starts with when nothing was chosen (installer, a step): a second monitor means a panel, a
 * single one means a phone or tablet. */
export const defaultUsage = (monitors: number): Usage => monitors > 1 ? "panel" : "devices";
/** The usage of a setup in progress: the one chosen (or taken from the installer), else the default. */
export const setupUsage = (onboarding: Onboarding | undefined, monitors: number): Usage => onboarding?.usage ?? defaultUsage(monitors);
const isUsage = (value: unknown): value is Usage => (usages as readonly unknown[]).includes(value);

/** The choices of a new installation win over the profile once: the update mode always, the usage as the preselection
 * of a setup that is still open (it never goes into a finished profile, see Onboarding.usage). */
export function withInstallerChoice(profile: Profile, updates?: string | null, usage?: string | null): Profile {
  if (updates === "auto" || updates === "manual") { profile.settings.updateMode = updates; delete profile.settings.updateCheck; }
  if (isUsage(usage) && needsSetup(profile)) profile.settings.onboarding = { ...profile.settings.onboarding, usage };
  return profile;
}

/**
 * Steps of a path. The usage comes right after the welcome, also with one monitor. Panel: the display (only with more
 * than one monitor to choose from), and on the own way interests, dashboard, design and connections. Phones and tablets:
 * network, pairing and the device layout, on the own way also keeping the screen awake, interests, design and connections
 * (the device layout takes the dashboard's place). Both: the panel's way plus network, pairing, device layout and
 * keeping awake. Always in the order of setupSteps. "remote" (from the update card, onboarding/remoteOffer.ts): only the
 * phone and tablet part, without the welcome: usage, network, pairing, device layout, keeping awake and the summary.
 */
export type SetupPath = NonNullable<Onboarding["path"]>;
export function stepsFor(path: SetupPath, monitors: number, usage: Usage = "panel"): SetupStep[] {
  if (path === "remote") return setupSteps.filter((s) => s === "usage" || s === "summary" || (usage !== "panel" && ["network", "pair", "devicelayout", "keepawake"].includes(s)));
  const wanted = new Set<SetupStep>(["welcome", "usage", "summary"]);
  const add = (...steps: SetupStep[]) => { for (const s of steps) wanted.add(s); };
  if (usage !== "devices") {
    if (monitors > 1) add("display");
    if (path === "custom") add("interests", "preset", "design", "integrations");
  }
  if (usage !== "panel") {
    add("network", "pair", "devicelayout");
    if (usage === "both" || path === "custom") add("keepawake");
    if (path === "custom") add("interests", "design", "integrations");
  }
  return setupSteps.filter((s) => wanted.has(s));
}
export function nextStep(path: SetupPath, monitors: number, usage: Usage, step: SetupStep): SetupStep | null {
  const steps = stepsFor(path, monitors, usage);
  const index = steps.indexOf(step);
  return index >= 0 && index < steps.length - 1 ? steps[index + 1] : null;
}
export function previousStep(path: SetupPath, monitors: number, usage: Usage, step: SetupStep): SetupStep | null {
  const steps = stepsFor(path, monitors, usage);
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
