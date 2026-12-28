// English texts of the HDR card (hdr/). Loaded with it, not with the start (bundleBudget.ts): importing this module adds its
// texts to the catalog in en.ts (never replacing one there).
import { en } from "./en";

export const enHdr: Record<string, string> = {
  "HDR an": "HDR on", "HDR aus": "HDR off", "Schaltet um …": "Switching …", "Moment …": "Wait …", "Moment": "Wait …",
  "{n} von {count} an": "{n} of {count} on",
  "Kann kein HDR": "Does not support HDR", "Kein HDR": "No HDR",
  "Pausiert von Windows": "Paused by Windows",
  "Vom Administrator gesperrt": "Blocked by the administrator", "Gesperrt@hdr": "Blocked",
  "Nicht bei doppeltem Bild": "Not while mirrored", "Gespiegelt": "Mirrored", "Doppelt": "Mirrored",
  "Gerade nicht erkennbar": "Cannot tell right now", "Unklar": "Unclear",
  "Der EmberDeck-Bildschirm kann kein HDR": "The EmberDeck screen has no HDR", "{names}: kann kein HDR": "{names}: no HDR", "{names}: kein HDR": "{names}: no HDR",
  "Kein Bildschirm gefunden": "No screen found",
  "Dein Bildschirm kann kein HDR": "Your screen does not support HDR", "Kein Bildschirm kann HDR": "No screen supports HDR",
  "Geprüft: {names}. Bei manchen Bildschirmen musst du HDR zuerst im Menü des Bildschirms einschalten.": "Checked: {names}. On some screens you have to switch HDR on in the screen's own menu first.",
};

for (const [german, english] of Object.entries(enHdr)) if (!(german in en)) en[german] = english;
