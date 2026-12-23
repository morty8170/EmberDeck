// Setup step "Welches Gerät?": the same four devices, with the same names and lines, as "Gerät koppeln" in "Handy & Tablet"
// (devices/pair/KindStep.tsx). The answer decides the way (onboarding/state.ts stepsFor), what the pages and pictures of the
// later steps are about, and the platform (devices/displayOf.ts) instead of a guess from the name after pairing. Without an
// answer the pairing asks once more (PairPage.tsx).
import "../locales/en-pair35";
import "../locales/en-setup-device";
import "../locales/en-start35";
import { isApple, kindName, kinds } from "../devices/pair/kinds";
import { msg, t } from "../i18n";
import type { SetupDeviceKind, SetupVia } from "../types";
import { PictureChoices } from "./PictureChoices";
import { WayArt } from "./SetupArt";

/** How the device connects, as the summary shows it. */
export const viaSummary: Record<SetupVia, string> = { wlan: msg("WLAN"), usb: msg("USB-Kabel"), both: msg("USB-Kabel und WLAN") };

export function DeviceStep({ kind, onChange }: { kind: SetupDeviceKind | undefined; onChange: (kind: SetupDeviceKind) => void }) {
  return <div className="setup-step usage-step device-step">
    {/* "android": chosen before the setup told phones and tablets apart. */}
    <PictureChoices label={t("Welches Gerät?")} value={kind === "android" ? "android-phone" : kind} onChange={onChange}
      options={kinds.map((id) => ({ id, name: kindName(id), detail: isApple(id) ? t("Ohne Kabel, per QR-Code") : t("Einmal per Kabel, dann über WLAN"), art: <WayArt kind={id} /> }))} />
    {/* Always one note, about the answer above it. */}
    <p className="setup-note" role="note">{!kind ? t("Noch nicht sicher? Geh einfach weiter, EmberDeck fragt beim Koppeln noch einmal.")
      : isApple(kind) ? t("Das Gerät muss im selben Heimnetz sein wie dieser PC.")
      : t("Leg das USB-Kabel bereit. Gerade keins da? Die App kannst du auch später einrichten.")}</p>
  </div>;
}
