// The one-time card after the update that brought phone and tablet (shell/useOffers.ts, shell/HintCards.tsx). A profile
// from before gets the mark once (migration 5 in profile.ts); a new installation never does, its setup asks for the usage
// right away. Nothing switches on by itself: the card only offers the phone and tablet part of the setup, and it is shown
// in one session at a time, so it never nags.
import type { Profile, RemoteOffer, Usage } from "../types";

/** "Später": the card comes back once after this pause. */
export const remoteOfferPause = 7 * 86_400_000;

/** Whether the card may appear at `now`: marked, not answered, and not shown yet, or shown before a "Später" that is over.
 * The caller checks the PC's usage and keeps it away from the setup, the tour and the other cards. */
export function remoteOfferDue(offer: RemoteOffer | undefined, now: number): boolean {
  if (!offer || offer.done) return false;
  if (offer.later === undefined) return offer.shown === undefined;
  return now >= offer.later && (offer.shown === undefined || offer.shown < offer.later);
}

/** Shown in this session: left unanswered, it does not come again (like "Kein Interesse"). */
export const remoteOfferShown = (offer: RemoteOffer | undefined, now: number): RemoteOffer => ({ ...offer, shown: now });
/** "Später": once more after the pause (pressed again then, once more after another pause). */
export const remoteOfferLater = (offer: RemoteOffer | undefined, now: number): RemoteOffer => ({ ...offer, later: now + remoteOfferPause });
/** "Einrichten" or "Kein Interesse". */
export const remoteOfferDone = (offer: RemoteOffer | undefined): RemoteOffer => ({ ...offer, done: true });

/** EmberDeck runs as a window, not full screen on a chosen panel: the card adds that no second monitor is needed. */
export const windowUse = (settings: Profile["settings"]) => settings.fullscreen !== true || !settings.displayId;
/** The usage the phone and tablet setup starts with: both next to a panel, else phone or tablet alone. */
export const remoteSetupUsage = (settings: Profile["settings"]): Usage => windowUse(settings) ? "devices" : "both";
