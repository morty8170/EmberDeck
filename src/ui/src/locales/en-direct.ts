// English texts of the direct controls on phones and tablets (lane L9a, "Das Ding selbst ist der Knopf"): the device
// setting „Bedienung“ in the device centre, the widget sheet, the one-time hints and the Discord reference. Spread into
// en.ts like en-pccontrol.ts.
export const enDirect: Record<string, string> = {
  // „Bedienung“ in the device centre (devices/ControlModeChoice.tsx; its label „Bedienung“ is in en.ts).
  "Automatisch (nach Gerät)": "Automatic (by device)",
  "Auf diesem Tablet: Knöpfe wie am PC. Wird eine Karte dafür zu klein, wird sie direkt bedient.": "On this tablet: buttons as on the PC. A card that gets too small for them is controlled directly.",
  "Auf diesem Handy: direkt auf Avatar, Cover oder Lampe tippen und ziehen. Sehr große Karten zeigen die Knöpfe.": "On this phone: tap and drag right on the avatar, cover or lamp. Very large cards show the buttons.",
  "Direkt (für kleine Bildschirme)": "Direct (for small screens)",
  "Der Inhalt selbst ist der Knopf. Was nicht in die Karte passt, öffnet sich in einem Blatt.": "The content itself is the button. Whatever does not fit the card opens in a sheet.",
  "Knöpfe wie am PC": "Buttons as on the PC",
  "Solange sie in die Karte passen; sonst wird die Karte direkt bedient.": "As long as they fit the card; otherwise the card is controlled directly.",
  // The reference: the own Discord avatar as the microphone switch (widgets/DiscordDirect.tsx).
  "Mikro stumm – {name} (du)": "Mute mic – {name} (you)",
  "Tippe auf dich, um dein Mikrofon stummzuschalten.": "Tap yourself to mute your microphone.",
};
