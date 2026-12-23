// English texts of the phone fit (lane L4, A3/E8): everything on a phone's or tablet's card fits without scrolling, what
// does not fit is behind "+N" or one tap away. Spread into en.ts like en-rights.ts.
export const enPhonefit: Record<string, string> = {
  // ---- Lists on a device: whole entries, page by page (remote/fitLevel.ts, RemoteWidgets.tsx) ----
  "Weitere Einträge ({n})": "More entries ({n})",
  // ---- Tiles of one card (widgets/direct/EvenTiles.tsx): states in fewer letters for narrow ones, nothing to show ----
  "Zu": "Shut",
  "Plan": "Plan",
  "Kein Recht": "No access",
  "Nur am PC": "PC only",
  "Am PC": "On PC",
  "Noch keine Shortcuts": "No shortcuts yet",
  // ---- Cells of chosen sensors (widgets/chosenSensors.ts): the part in one short word ----
  "Netz": "Network",
};
