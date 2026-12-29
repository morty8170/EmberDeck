// English texts of the EmberDeck app on Android (Android app plan, lane L3): the phone page in the app, the USB
// assistant's app step, the app's state in a device's settings and in "Es klappt nicht?". Spread into en.ts like
// en-rights.ts.
export const enApp: Record<string, string> = {
  // ---- The phone page in the app (remote/AppUpdateNotice.tsx) ----
  "Hinweis schließen": "Close note",
  "Eine neue App-Version ist da.": "There is a new app version.",
  "Kommt sie nicht gleich von selbst, tippe am PC unter „Handy & Tablet“ auf „App aktualisieren“.": "If it does not come by itself in a moment, choose “Update app” on the PC under “Phone & tablet”.",
  "Stecke das Handy bitte per USB-Kabel am PC an (USB-Debugging an), dann aktualisiert sich die App von selbst.": "Please plug the phone into the PC with a USB cable (USB debugging on) and the app updates by itself.",
  "Stecke das Handy bitte per USB-Kabel am PC an (USB-Debugging an) und tippe dort auf „App aktualisieren“.": "Please plug the phone into the PC with a USB cable (USB debugging on) and choose “Update app” there.",
  "Hat der PC eine neue Adresse? Stecke das Handy einmal per USB-Kabel am PC an, dann bekommt die App sie.":
    "Does the PC have a new address? Plug the phone into the PC with a USB cable once, then the app gets it.",
  // ---- The phone's notifications on the PC (remote/NoticeEntry.tsx); the switch is named as on the PC (en-devices35.ts) ----
  "Mitteilungen am PC zeigen": "Show notifications on the PC",
  "Der PC zeigt, was auf diesem Handy ankommt, von den Apps, die du wählst.": "The PC shows what arrives on this phone, from the apps you choose.",
  "Der PC zeigt, was auf diesem Tablet ankommt, von den Apps, die du wählst.": "The PC shows what arrives on this tablet, from the apps you choose.",
  "Auf diesem Handy eingeschaltet.": "On this phone it is turned on.",
  "Auf diesem Tablet eingeschaltet.": "On this tablet it is turned on.",
  "Am PC muss „Mitteilungen dieses Handys zeigen“ an sein.": "“Show this phone's notifications” has to be on at the PC.",
  "Am PC muss „Mitteilungen dieses Tablets zeigen“ an sein.": "“Show this tablet's notifications” has to be on at the PC.",
  // ---- A browser on Android (remote/KeepAwakeHelp.tsx; its other texts: en-app-browser.ts) ----
  "Die EmberDeck-App hält den Bildschirm von selbst an (einrichten am PC: „Gerät koppeln“ → „Android“).":
    "The EmberDeck app keeps the screen on by itself (set it up on the PC: “Pair a device” → “Android”).",
};
