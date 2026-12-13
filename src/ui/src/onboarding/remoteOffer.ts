// The one-time card after the update that brought phone and tablet (shell/useOffers.ts, shell/HintCards.tsx). A profile
// from before gets the mark once (migration 5 in profile.ts); a new installation never does, its setup asks for the usage
// right away. Nothing switches on by itself: the card only offers the phone and tablet part of the setup. Like the other
// offers it stays, session after session, until it is answered.
import type { Profile, RemoteOffer, Usage } from "../types";

/** "Später": the card comes back once after this pause. */
export const remoteOfferPause = 7 * 86_400_000;

/** Whether the card may appear at `now`: marked, not answered, and no "Später" pause running. The caller checks the PC's
 * usage and keeps it away from the setup, the tour and the other cards. */
export function remoteOfferDue(offer: RemoteOffer | undefined, now: number): boolean {
  if (!offer || offer.done) return false;
  return offer.later === undefined || now >= offer.later;
}

/** "Später": the card comes back once after the pause; "Später" on the card that came back ends the offer. */
export const remoteOfferLater = (offer: RemoteOffer | undefined, now: number): RemoteOffer =>
  offer?.later === undefined ? { ...offer, later: now + remoteOfferPause } : { ...offer, done: true };
/** "Einrichten" or "Kein Interesse". */
export const remoteOfferDone = (offer: RemoteOffer | undefined): RemoteOffer => ({ ...offer, done: true });

/** EmberDeck runs as a window, not full screen on a chosen panel: the card adds that no second monitor is needed. */
export const windowUse = (settings: Profile["settings"]) => settings.fullscreen !== true || !settings.displayId;
/** The usage the phone and tablet setup starts with: both next to a panel, else phone or tablet alone. */
export const remoteSetupUsage = (settings: Profile["settings"]): Usage => windowUse(settings) ? "devices" : "both";
