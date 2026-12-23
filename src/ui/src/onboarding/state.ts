// First-run setup state. The setup only opens for a profile that started as a first run (it carries
// `onboarding.step`); profiles from before 0.14 have no onboarding field and are never sent through it.
import { defaultProfile, profileSchema } from "../profile";
import { everyPageFine } from "../finePages";
import { setupSteps, usages, type Onboarding, type Profile, type SavedSetupStep, type SetupDeviceKind, type SetupStep, type Usage } from "../types";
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
 * (reduced motion on), in the extra fine raster, plus the setup at its first step. The 12/24-hour clock starts as Windows
 * has it; existing profiles are never changed by this. The profile starts at the current migration state: the one-time
 * migrations are for older profiles and must not undo what is chosen in the setup (for example the animations). */
export function firstRunProfile(language: Language = "de", system: SystemPreferences = systemPreferences()): Profile {
  const profile = defaultProfile();
  everyPageFine(profile);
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
 * of a setup that is still open (it never goes into a finished profile, see Onboarding.usage), and "Zum Discord-Server"
 * on the setup's thank-you page answers the community invitation (onboarding/community.ts; the setup keeps it). */
export function withInstallerChoice(profile: Profile, updates?: string | null, usage?: string | null, community?: boolean | null): Profile {
  if (updates === "auto" || updates === "manual") { profile.settings.updateMode = updates; delete profile.settings.updateCheck; }
  if (isUsage(usage) && needsSetup(profile)) profile.settings.onboarding = { ...profile.settings.onboarding, usage };
  if (community === true) profile.settings.onboarding = { ...profile.settings.onboarding, community: { ...profile.settings.onboarding?.community, done: true } };
  return profile;
}

/**
 * Steps of a path. The usage comes right after the welcome, also with one monitor. Panel: the display (only with more
 * than one monitor to choose from), and on the own way interests, dashboard, design and connections. Phones and tablets:
 * network, pairing and the device layout, on the own way also keeping the screen awake, interests, design and connections
 * (the device layout takes the dashboard's place). Both: the panel's way plus network, pairing, device layout and
 * keeping awake. Always in the order of setupSteps. "remote" (from the update card, onboarding/remoteOffer.ts): only the
 * phone and tablet part, without the welcome: usage, network, pairing, device layout, keeping awake and the summary.
 * The phone and tablet part starts with the kind of device. An Android device gets the EmberDeck app over the USB cable
 * once (the USB assistant installs and pairs it); then the network check, so the app runs on over the Wi-Fi without the
 * cable – no QR code and no browser. iPhone and iPad, and a device not chosen yet, take the Wi-Fi's way: network check and
 * QR code. Right after the kind of device comes "Was darf das Gerät?" (RightsStep): the rights a device gets when it
 * pairs, so it comes before both.
 */
export type SetupPath = NonNullable<Onboarding["path"]>;
export type DeviceChoice = Pick<Onboarding, "remoteDevice" | "remoteVia">;
/** An Android phone or tablet: it gets the EmberDeck app over the cable; everything else connects over the Wi-Fi. */
export const isAndroid = (kind: SetupDeviceKind | undefined) => !!kind?.startsWith("android");
/** How the chosen device connects: an Android device over the cable and the Wi-Fi, unless the person said that it stays
 * on the cable; an old "only Wi-Fi" choice counts as both, since the app comes over the cable. */
export const setupVia = (choice: DeviceChoice) => !isAndroid(choice.remoteDevice) ? "wlan" : choice.remoteVia === "usb" ? "usb" : "both";
const phoneSteps = (choice: DeviceChoice): SetupStep[] => ["device", "rights", ...(isAndroid(choice.remoteDevice) ? ["usb", "network"] as const : ["network", "pair"] as const), "devicelayout"];
export function stepsFor(path: SetupPath, monitors: number, usage: Usage = "panel", choice: DeviceChoice = {}): SetupStep[] {
  const phone = usage === "panel" ? [] : phoneSteps(choice);
  if (path === "remote") return setupSteps.filter((s) => s === "usage" || s === "summary" || phone.includes(s) || (usage !== "panel" && s === "keepawake"));
  const wanted = new Set<SetupStep>(["welcome", "usage", "summary", ...phone]);
  const add = (...steps: SetupStep[]) => { for (const s of steps) wanted.add(s); };
  if (usage !== "devices") {
    if (monitors > 1) add("display");
    if (path === "custom") add("interests", "preset", "design", "integrations");
  }
  if (usage !== "panel") {
    if (usage === "both" || path === "custom") add("keepawake");
    if (path === "custom") add("interests", "design", "integrations");
  }
  return setupSteps.filter((s) => wanted.has(s));
}
export function nextStep(path: SetupPath, monitors: number, usage: Usage, step: SetupStep, choice: DeviceChoice = {}): SetupStep | null {
  const steps = stepsFor(path, monitors, usage, choice);
  const index = steps.indexOf(step);
  return index >= 0 && index < steps.length - 1 ? steps[index + 1] : null;
}
export function previousStep(path: SetupPath, monitors: number, usage: Usage, step: SetupStep, choice: DeviceChoice = {}): SetupStep | null {
  const steps = stepsFor(path, monitors, usage, choice);
  const index = steps.indexOf(step);
  return index > 0 ? steps[index - 1] : null;
}

/** Where a setup that was interrupted goes on (once, when it opens again). On an Android device the app comes over the
 * cable first: a setup saved until 0.34 at "Wie verbinden?", the network check or the QR code goes on there, never past
 * the device. A step that does not apply any more ("display" after the panel was unplugged) moves to the next one. */
export function resumeStep(saved: SavedSetupStep, steps: readonly SetupStep[], choice: DeviceChoice): SetupStep {
  const from: SetupStep = isAndroid(choice.remoteDevice) && (saved === "connect" || saved === "network" || saved === "pair") ? "usb"
    : saved === "connect" ? "network" : saved;
  return fittingStep(from, steps);
}
/** The saved step, or the next one of this way when it does not apply. */
export const fittingStep = (step: SetupStep, steps: readonly SetupStep[]): SetupStep =>
  steps.includes(step) ? step : steps.find((s) => setupSteps.indexOf(s) > setupSteps.indexOf(step)) ?? steps[steps.length - 1];

/** "What's new" once per version after an update; not on a first run (that one shows the setup). */
export function showWhatsNew(profile: Profile, version: string): boolean {
  if (!version) return false;
  const o = profile.settings.onboarding;
  if (o?.step !== undefined && !o.setup) return false;
  return o?.seenVersion !== version;
}

export { validOnboarding } from "./validate";
