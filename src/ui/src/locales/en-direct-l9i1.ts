// English texts of the read-only cards with the direct controls on phones and tablets (lane L9i1) that show before
// their sheets load: the name of a value's button and the weather card's button. Spread into en.ts beside enDirect. The
// sheets' texts load with them (en-direct-l9i1-sheet.ts, imported by widgets/ReadOnlyDirect.tsx).
export const enDirectL9i1: Record<string, string> = {
  // A value's button for screen readers, e.g. "CPU: 42 % – Details zeigen".
  "{what}: {value} – Details zeigen": "{what}: {value} – show details",
  // With a state the value must not hide, e.g. "Maus: Zuletzt 73 %, nicht verbunden – Details zeigen".
  "{what}: {value}, {state} – Details zeigen": "{what}: {value}, {state} – show details",
  "Wetter: Stunden und nächste Tage": "Weather: hours and next days",
};
