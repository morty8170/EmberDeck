// English texts of the direct controls on phones and tablets (lane L9a, "Das Ding selbst ist der Knopf") that a phone
// shows: the shared "+N", the Discord reference and its one-time hint. Spread into en.ts like en-pccontrol.ts. The device
// centre's „Bedienung“ (a PC-only lazy part) is in en-remote-pc.ts; each widget lane adds its own en-direct-<lane>.ts.
export const enDirect: Record<string, string> = {
  // The shared "+N" (widgets/direct/PlusChip.tsx).
  "{n} weitere anzeigen": "Show {n} more",
  // The reference: the own Discord avatar as the microphone switch (widgets/DiscordDirect.tsx).
  "Mikro stumm – {name} (du)": "Mute mic – {name} (you)",
  "Tippe auf dich, um dein Mikrofon stummzuschalten.": "Tap yourself to mute your microphone.",
};
