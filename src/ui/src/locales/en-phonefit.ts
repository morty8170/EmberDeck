// English texts of the phone fit (lane L4, A3/E8): everything on a phone's or tablet's card fits without scrolling, what
// does not fit is behind "+N" or one tap away. Spread into en.ts like en-rights.ts.
export const enPhonefit: Record<string, string> = {
  // ---- Discord in a call (remote/RemoteWidgets.tsx) ----
  "{count} weitere im Sprachkanal: {names}": "{count} more in the voice channel: {names}",
  // ---- Lists on a device: whole entries, page by page (remote/fitLevel.ts, RemoteWidgets.tsx) ----
  "Weitere Einträge ({n})": "More entries ({n})",
  "Weitere Kacheln: Seite {page} von {pages}": "More tiles: page {page} of {pages}",
  // ---- The device centre's editor (devices/useDeviceLayoutEditor.ts) ----
  "Kleiner passt „{name}“ auf diesem Gerät nicht.": "“{name}” does not fit any smaller on this device.",
};
