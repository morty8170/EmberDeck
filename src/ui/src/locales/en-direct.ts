// English texts of the direct controls on phones and tablets (lane L9a, "Das Ding selbst ist der Knopf") that a phone
// shows: the shared "+N" and the Discord reference. Spread into en.ts like en-pccontrol.ts. A
// device's setting „Bedienung“ (a PC-only lazy part) is in en-remote-pc.ts; each widget lane adds its own en-direct-<lane>.ts.
export const enDirect: Record<string, string> = {
  // The shared "+N" (widgets/direct/PlusChip.tsx).
  "{n} weitere anzeigen": "Show {n} more",
  // The reference: the own Discord avatar as the microphone switch (widgets/DiscordCallDirect.tsx).
  "Mikro stumm – {name} (du)": "Mute mic – {name} (you)",
};
