// English texts of the anonymous usage numbers: the one-time question (usage/ConsentDialog.tsx), the community
// statistic (usage/CommunityStats.tsx), the privacy details (usage/PrivacyDetails.tsx) and the section in Hilfe & Info
// (usage/UsageSection.tsx). The setup's last page says the same in src/EmberDeck.Setup. Spread into en.ts like en-app.ts.
export const enUsage: Record<string, string> = {
  // ---- the question ----
  "Unterstütze EmberDeck": "Support EmberDeck",
  "EmberDeck ist ein kostenloses Open-Source-Projekt, das ich in meiner Freizeit entwickle. Mit deiner Zustimmung hilfst du mir zu verstehen, wie viele Menschen EmberDeck nutzen und welche Versionen ich weiter unterstützen sollte.":
    "EmberDeck is a free open-source project that I build in my spare time. With your consent you help me understand how many people use EmberDeck and which versions I should keep supporting.",
  "Bisher hat EmberDeck automatisch mitgezählt. Ab jetzt zählt es nur noch mit deiner Zustimmung – bis du dich entscheidest, wird nichts gesendet.":
    "Until now EmberDeck counted automatically. From now on it only counts with your consent – nothing is sent until you decide.",
  "Kein Name, keine E-Mail, kein Konto": "No name, no e-mail, no account",
  "EmberDeck speichert keine IP-Adressen": "EmberDeck does not store IP addresses",
  "Keine Hardwaredaten": "No hardware data",
  "Keine Spiel- oder Widget-Daten": "No game or widget data",
  "Jederzeit abschaltbar": "Switch off any time",
  "Übermittelt werden nur eine zufällige Installations-ID und deine EmberDeck-Version.": "Only a random installation ID and your EmberDeck version are sent.",
  "Mehr zum Datenschutz": "More about privacy",
  "Ja, gerne unterstützen": "Yes, happy to support",
  "Ändern kannst du das jederzeit unter Einstellungen → Hilfe & Info → Nutzungszahlen.": "You can change this any time under Settings → Help & info → Usage numbers.",
  "Danke für deine Unterstützung! {hint}": "Thank you for your support! {hint}",
  "Alles klar, es wird nichts gesendet. {hint}": "All right, nothing is sent. {hint}",
  // ---- thank-you page after "Ja" (community invitation) ----
  "Danke für deine Unterstützung!": "Thank you for your support!",
  "Schön, dass du dabei bist! Komm doch auch in die EmberDeck-Community auf Discord: Dort stellst du Fragen, teilst Ideen und erfährst als Erste von neuen Versionen.":
    "Glad you're on board! Why not join the EmberDeck community on Discord too: ask questions, share ideas and be the first to hear about new versions.",
  "Vielleicht später": "Maybe later",
  // ---- the community statistic ----
  "Die Community-Zahlen sind gerade nicht erreichbar.": "The community numbers can't be reached right now.",
  "Noch zählt niemand mit – du kannst eine der Ersten sein.": "Nobody is counted yet – you could be one of the first.",
  "aktive Installation": "active installation",
  "aktive Installationen": "active installations",
  "in den letzten 30 Tagen": "in the last 30 days",
  "in den letzten 7 Tagen": "in the last 7 days",
  "gerade online": "online right now",
  "Gezählt werden nur Installationen, die Nutzungszahlen senden.": "Only installations that send usage numbers are counted.",
  // ---- privacy details ----
  "Datenschutz bei den Nutzungszahlen": "Privacy of the usage numbers",
  "Was gesendet wird": "What is sent",
  "Eine zufällige Installations-ID und die EmberDeck-Version. Die ID entsteht erst, wenn das Senden eingeschaltet ist, liegt in der Datei usage-id im EmberDeck-Datenordner und ist aus nichts abgeleitet – nicht aus Hardware, Windows-Konto oder Netzwerk.":
    "A random installation ID and the EmberDeck version. The ID is only created once sending is switched on, lives in the file usage-id in EmberDeck's data folder and is derived from nothing – not from hardware, your Windows account or the network.",
  "Wiedererkennung": "Recognition",
  "Über die ID erkennt der Zähldienst dieselbe Installation wieder, damit sie nur einmal zählt. Gespeichert wird nicht die ID selbst, sondern nur ein Prüfwert (Hash) davon.":
    "The ID lets the counting service recognise the same installation so it is counted once. It does not store the ID itself, only a hash of it.",
  "Wann": "When",
  "Etwa eine Minute nach dem Start, danach alle 30 Minuten, solange EmberDeck läuft.": "About a minute after start, then every 30 minutes while EmberDeck runs.",
  "Wie lange": "How long",
  "Gespeichert werden der Hash, die Version und der Zeitpunkt der letzten Meldung. 31 Tage nach der letzten Meldung wird der Eintrag automatisch gelöscht.":
    "The hash, the version and the time of the last message are stored. The entry is deleted automatically 31 days after the last message.",
  "Der Zähldienst läuft bei Cloudflare. Wie bei jeder Internetverbindung wird dabei deine IP-Adresse übertragen; Cloudflare verarbeitet sie zur Zustellung und zum Schutz vor Missbrauch (siehe Datenschutzerklärung von Cloudflare). EmberDeck speichert sie nicht, und alle Protokolle im Cloudflare-Konto des Projekts sind abgeschaltet.":
    "The counting service runs on Cloudflare. As with any connection, your IP address is transmitted; Cloudflare processes it to deliver the message and to protect against abuse (see Cloudflare's privacy policy). EmberDeck does not store it, and all logging in the project's Cloudflare account is switched off.",
  "Widerruf": "Withdrawing",
  "Jederzeit unter Einstellungen → Hilfe & Info → Nutzungszahlen. EmberDeck sendet dann sofort nichts mehr, löscht die ID auf deinem PC und bittet den Zähldienst, deinen Eintrag zu löschen. Schaltest du es später wieder ein, entsteht eine neue ID.":
    "Any time under Settings → Help & info → Usage numbers. EmberDeck then stops sending at once, deletes the ID on your PC and asks the counting service to delete your entry. If you switch it on again later, a new ID is created.",
  "Community-Zahlen": "Community numbers",
  "Die Community-Zahlen ruft EmberDeck ohne ID ab. Das Anzeigen zählt nichts mit.": "EmberDeck fetches the community numbers without any ID. Showing them counts nothing.",
  "Vollständige Datenschutzerklärung": "Full privacy policy",
  // ---- Hilfe & Info → Nutzungszahlen ----
  "Eingeschaltet seit {date}. Danke für deine Unterstützung!": "On since {date}. Thank you for your support!",
  "Eingeschaltet. Danke für deine Unterstützung!": "On. Thank you for your support!",
  "Ausgeschaltet – es wird nichts gesendet.": "Off – nothing is sent.",
  "Noch nicht entschieden – es wird nichts gesendet.": "Not decided yet – nothing is sent.",
  "Danke! Die anonymen Nutzungszahlen sind eingeschaltet.": "Thank you! The anonymous usage numbers are on.",
  "Nutzungszahlen ausgeschaltet. Die ID auf diesem PC ist gelöscht.": "Usage numbers off. The ID on this PC is deleted.",
  "Hilft mir zu sehen, wie viele Menschen EmberDeck nutzen und welche Versionen noch laufen. Übermittelt werden nur eine zufällige Installations-ID und die EmberDeck-Version.":
    "Helps me see how many people use EmberDeck and which versions are still running. Only a random installation ID and the EmberDeck version are sent.",
  "Diese Kopie sendet nie (eigener Datenordner, portable Kopie oder Testversion).": "This copy never sends (own data folder, portable copy or test version).",
};
