# Texts about the anonymous usage numbers

This page keeps the exact words EmberDeck shows about the
[anonymous usage numbers](PRIVACY.md#anonymous-usage-numbers), as a record of what people saw when they decided. Every
decision in the file `usage-consent` names the text version (`text=`), the EmberDeck version that showed it (`app=`)
and where it was made (`source=`). German is the original wording; the English column is what the English interface
shows. When a text changes, the new wording gets its own version here and the older one stays unchanged. `{number}` and
`{date}` stand for values filled in when the text is shown.

| Text version | Shown by |
| --- | --- |
| [2](#text-version-2) | every version after 0.36.1 |
| [1](#text-version-1) | 0.33.0 to 0.36.1 |

Deutsche Datenschutzerklärung: [PRIVACY.de.md](PRIVACY.de.md#anonyme-nutzungszahlen).

## Text version 2

New in this version: the last page of the installer has a box that is **ticked in advance** instead of a question with
two buttons, and the privacy details say differently when the ID is created. What is sent and kept is the same as in
version 1, so decisions made on version 1 still count.

### Installer: last page of a new installation

| Part | German | English |
| --- | --- | --- |
| Title | EmberDeck ist installiert | EmberDeck is installed |
| Text | So geht es weiter. Ändere, was du möchtest. | This is what happens next. Change what you like. |
| First box, ticked in advance | Jetzt starten und einrichten | Start and set up now |
| Second box, ticked in advance | Mit Windows starten | Start with Windows |
| Third box, **ticked in advance** | Anonyme Nutzungszahlen senden | Send anonymous usage numbers |
| Line below the third box | Nur Zufalls-ID und Version. In den Einstellungen abschaltbar. | Only a random ID and the version. Switch off in Settings. |
| Button beside the third box, opens the privacy details below | Details | Details |
| Main button, also with the Enter key | Fertig | Done |

The three boxes look the same; each has a line below its title. **Fertig** / **Done** records what the third box shows:

| Third box | Recorded |
| --- | --- |
| Left ticked | `choice=granted`, `source=setup-preselected` |
| Tick taken out | `choice=denied`, `source=setup` |

Nothing is recorded or sent before that button is pressed. Closing the window records nothing; EmberDeck then asks its
own question. The third box is not shown when the data folder of an earlier installation is still there: a decision in it
stays as it is, and without one EmberDeck asks. It is not shown either when the setup runs under another Windows account
than the one that is signed in.

### Privacy details

Opened by **Details** in the installer and by **Mehr zum Datenschutz** / **More about privacy** in EmberDeck's question
and settings.

Title: **Datenschutz bei den Nutzungszahlen** / **Privacy of the usage numbers**

| German label | German text | English label | English text |
| --- | --- | --- | --- |
| Was gesendet wird | Eine zufällige Installations-ID und die EmberDeck-Version. Die ID entsteht erst, wenn das Senden eingeschaltet ist, liegt in der Datei usage-id im EmberDeck-Datenordner und ist aus nichts abgeleitet – nicht aus Hardware, Windows-Konto oder Netzwerk. | What is sent | A random installation ID and the EmberDeck version. The ID is only created once sending is switched on, lives in the file usage-id in EmberDeck's data folder and is derived from nothing – not from hardware, your Windows account or the network. |
| Wiedererkennung | Über die ID erkennt der Zähldienst dieselbe Installation wieder, damit sie nur einmal zählt. Gespeichert wird nicht die ID selbst, sondern nur ein Prüfwert (Hash) davon. | Recognition | The ID lets the counting service recognise the same installation so it is counted once. It does not store the ID itself, only a hash of it. |
| Wann | Etwa eine Minute nach dem Start, danach alle 30 Minuten, solange EmberDeck läuft. | When | About a minute after start, then every 30 minutes while EmberDeck runs. |
| Wie lange | Gespeichert werden der Hash, die Version und der Zeitpunkt der letzten Meldung. 31 Tage nach der letzten Meldung wird der Eintrag automatisch gelöscht. | How long | The hash, the version and the time of the last message are stored. The entry is deleted automatically 31 days after the last message. |
| Cloudflare | Der Zähldienst läuft bei Cloudflare. Wie bei jeder Internetverbindung wird dabei deine IP-Adresse übertragen; Cloudflare verarbeitet sie zur Zustellung und zum Schutz vor Missbrauch (siehe Datenschutzerklärung von Cloudflare). EmberDeck speichert sie nicht, und alle Protokolle im Cloudflare-Konto des Projekts sind abgeschaltet. | Cloudflare | The counting service runs on Cloudflare. As with any connection, your IP address is transmitted; Cloudflare processes it to deliver the message and to protect against abuse (see Cloudflare's privacy policy). EmberDeck does not store it, and all logging in the project's Cloudflare account is switched off. |
| Widerruf | Jederzeit unter Einstellungen → Hilfe & Info → Nutzungszahlen. EmberDeck sendet dann sofort nichts mehr, löscht die ID auf deinem PC und bittet den Zähldienst, deinen Eintrag zu löschen. Schaltest du es später wieder ein, entsteht eine neue ID. | Withdrawing | Any time under Settings → Help & info → Usage numbers. EmberDeck then stops sending at once, deletes the ID on your PC and asks the counting service to delete your entry. If you switch it on again later, a new ID is created. |
| Community-Zahlen | Die Community-Zahlen ruft EmberDeck ohne ID ab. Das Anzeigen zählt nichts mit. | Community numbers | EmberDeck fetches the community numbers without any ID. Showing them counts nothing. |

The last row, **Community-Zahlen** / **Community numbers**, is shown in EmberDeck only: the installer no longer fetches
or shows these numbers. Below the rows: **Vollständige Datenschutzerklärung** / **Full privacy policy** (opens
[PRIVACY.de.md](PRIVACY.de.md) or [PRIVACY.md](PRIVACY.md) on GitHub), in the installer also **Zurück** / **Back**.

### Unchanged from version 1

Word for word as below: [EmberDeck's one-time question](#emberdeck-one-time-question) with its two equal buttons and
nothing preselected, its [thank-you page](#thank-you-page-after-ja-installer-and-emberdeck) (now in EmberDeck only), the
[community numbers](#community-numbers) (now in the question and the settings only) and the
[settings](#settings-help--info--usage-numbers).

## Text version 1

Introduced with 0.33.0 and shown up to 0.36.1, kept as a record of what people agreed to (Art. 7(1) GDPR).

### Installer: last page of a new installation

| Part | German | English |
| --- | --- | --- |
| Line above the title, with a check mark | EmberDeck ist installiert | EmberDeck is installed |
| Title, with a heart | Unterstütze EmberDeck | Support EmberDeck |
| Text | EmberDeck ist ein kostenloses Open-Source-Projekt, das ich in meiner Freizeit entwickle. Mit deiner Zustimmung hilfst du mir zu verstehen, wie viele Menschen EmberDeck nutzen und welche Versionen ich weiter unterstützen sollte. | EmberDeck is a free open-source project that I build in my spare time. With your consent you help me understand how many people use EmberDeck and which versions I should keep supporting. |
| Community area | See [Community numbers](#community-numbers) | See [Community numbers](#community-numbers) |
| Point 1, with a check mark | Kein Name, keine E-Mail, kein Konto | No name, no e-mail, no account |
| Point 2, with a check mark | EmberDeck speichert keine IP-Adressen | EmberDeck does not store IP addresses |
| Point 3, with a check mark | Keine Hardwaredaten | No hardware data |
| Point 4, with a check mark | Keine Spiel- oder Widget-Daten | No game or widget data |
| Point 5, with a check mark | Jederzeit abschaltbar | Switch off any time |
| Data sentence | Übermittelt werden nur eine zufällige Installations-ID und deine EmberDeck-Version. | Only a random installation ID and your EmberDeck version are sent. |
| Link after the data sentence, opens the [privacy details](#privacy-details-1) | Mehr zum Datenschutz | More about privacy |
| First button | Nein, danke | No, thanks |
| Second button, in the accent colour | Ja, gerne unterstützen | Yes, happy to support |

Both buttons have the same size and font; neither is preselected or answers the Enter key. Both finish the installation
and start EmberDeck if **Start and set up afterwards** (**Danach starten und einrichten**) is on. Closing the window
records no decision.

### EmberDeck: one-time question

The same title, text, community area, five points, data sentence and buttons as the installer's page, without the
line above the title. The link **Mehr zum Datenschutz** / **More about privacy** is a button below the data sentence.
The question has no close button and ends only with an answer.

Shown above the text only for installations that counted automatically in 0.32.0:

| German | English |
| --- | --- |
| Bisher hat EmberDeck automatisch mitgezählt. Ab jetzt zählt es nur noch mit deiner Zustimmung – bis du dich entscheidest, wird nichts gesendet. | Until now EmberDeck counted automatically. From now on it only counts with your consent – nothing is sent until you decide. |

Both answers become active together a moment (0.9 s) after the question appears, so a double tap on whatever was in
front of it never answers it.

Confirmation after the answer (a short message; for "Ja" only when the community invitation is answered already):

| Answer | German | English |
| --- | --- | --- |
| Ja, gerne unterstützen | Danke für deine Unterstützung! Ändern kannst du das jederzeit unter Einstellungen → Hilfe & Info → Nutzungszahlen. | Thank you for your support! You can change this any time under Settings → Help & info → Usage numbers. |
| Nein, danke | Alles klar, es wird nichts gesendet. Ändern kannst du das jederzeit unter Einstellungen → Hilfe & Info → Nutzungszahlen. | All right, nothing is sent. You can change this any time under Settings → Help & info → Usage numbers. |

### Thank-you page after "Ja" (installer and EmberDeck)

Shown after the decision is recorded; it is not part of the consent and changes nothing about it.

| Part | German | English |
| --- | --- | --- |
| Title | Danke für deine Unterstützung! | Thank you for your support! |
| Text | Schön, dass du dabei bist! Komm doch auch in die EmberDeck-Community auf Discord: Dort stellst du Fragen, teilst Ideen und erfährst als Erste von neuen Versionen. | Glad you're on board! Why not join the EmberDeck community on Discord too: ask questions, share ideas and be the first to hear about new versions. |
| Line | Ändern kannst du das jederzeit unter Einstellungen → Hilfe & Info → Nutzungszahlen. | You can change this any time under Settings → Help & info → Usage numbers. |
| Buttons | Zum Discord-Server · Vielleicht später (EmberDeck) / Jetzt einrichten or Fertig (installer) | Go to the Discord server · Maybe later (EmberDeck) / Set up now or Done (installer) |

### Community numbers

Shown on the installer's page, in the question and in the settings, under the overline **Community**. Only real
numbers from the counting service are shown.

| Case | German | English |
| --- | --- | --- |
| Main tile, number and label | `{number}` aktive Installationen | `{number}` active installations |
| Main tile, number and label for one installation | 1 aktive Installation | 1 active installation |
| Main tile, line below the label | in den letzten 30 Tagen | in the last 30 days |
| Second tile, when someone is online, with a pulsing green dot | `{number}` gerade online | `{number}` online right now |
| Second tile otherwise, when the last 7 days are not empty | `{number}` in den letzten 7 Tagen | `{number}` in the last 7 days |
| Nobody counted yet, instead of the tiles | Noch zählt niemand mit – du kannst eine der Ersten sein. | Nobody is counted yet – you could be one of the first. |
| Caption below the tiles | Gezählt werden nur Installationen, die Nutzungszahlen senden. | Only installations that send usage numbers are counted. |
| No connection, instead of the tiles and the caption | Die Community-Zahlen sind gerade nicht erreichbar. | The community numbers can't be reached right now. |

### Privacy details

Opened by **Mehr zum Datenschutz** / **More about privacy** in the installer, the question and the settings.

Title: **Datenschutz bei den Nutzungszahlen** / **Privacy of the usage numbers**

| German label | German text | English label | English text |
| --- | --- | --- | --- |
| Was gesendet wird | Eine zufällige Installations-ID und die EmberDeck-Version. Die ID entsteht erst nach deiner Zustimmung, liegt in der Datei usage-id im EmberDeck-Datenordner und ist aus nichts abgeleitet – nicht aus Hardware, Windows-Konto oder Netzwerk. | What is sent | A random installation ID and the EmberDeck version. The ID is only created after you agree, lives in the file usage-id in EmberDeck's data folder and is derived from nothing – not from hardware, your Windows account or the network. |
| Wiedererkennung | Über die ID erkennt der Zähldienst dieselbe Installation wieder, damit sie nur einmal zählt. Gespeichert wird nicht die ID selbst, sondern nur ein Prüfwert (Hash) davon. | Recognition | The ID lets the counting service recognise the same installation so it is counted once. It does not store the ID itself, only a hash of it. |
| Wann | Etwa eine Minute nach dem Start, danach alle 30 Minuten, solange EmberDeck läuft. | When | About a minute after start, then every 30 minutes while EmberDeck runs. |
| Wie lange | Gespeichert werden der Hash, die Version und der Zeitpunkt der letzten Meldung. 31 Tage nach der letzten Meldung wird der Eintrag automatisch gelöscht. | How long | The hash, the version and the time of the last message are stored. The entry is deleted automatically 31 days after the last message. |
| Cloudflare | Der Zähldienst läuft bei Cloudflare. Wie bei jeder Internetverbindung wird dabei deine IP-Adresse übertragen; Cloudflare verarbeitet sie zur Zustellung und zum Schutz vor Missbrauch (siehe Datenschutzerklärung von Cloudflare). EmberDeck speichert sie nicht, und alle Protokolle im Cloudflare-Konto des Projekts sind abgeschaltet. | Cloudflare | The counting service runs on Cloudflare. As with any connection, your IP address is transmitted; Cloudflare processes it to deliver the message and to protect against abuse (see Cloudflare's privacy policy). EmberDeck does not store it, and all logging in the project's Cloudflare account is switched off. |
| Widerruf | Jederzeit unter Einstellungen → Hilfe & Info → Nutzungszahlen. EmberDeck sendet dann sofort nichts mehr, löscht die ID auf deinem PC und bittet den Zähldienst, deinen Eintrag zu löschen. Schaltest du es später wieder ein, entsteht eine neue ID. | Withdrawing | Any time under Settings → Help & info → Usage numbers. EmberDeck then stops sending at once, deletes the ID on your PC and asks the counting service to delete your entry. If you switch it on again later, a new ID is created. |
| Community-Zahlen | Die Community-Zahlen ruft EmberDeck ohne ID ab. Das Anzeigen zählt nichts mit. | Community numbers | EmberDeck fetches the community numbers without any ID. Showing them counts nothing. |

Below the rows: **Vollständige Datenschutzerklärung** / **Full privacy policy** (opens [PRIVACY.de.md](PRIVACY.de.md)
or [PRIVACY.md](PRIVACY.md) on GitHub), in the installer also **Zurück** / **Back**.

### Settings: Help & info → Usage numbers

Switching on here is consent as well (recorded with the source "settings"); switching off is withdrawal.

| Part | German | English |
| --- | --- | --- |
| Heading | Nutzungszahlen | Usage numbers |
| Switch | Anonyme Nutzungszahlen senden | Send anonymous usage numbers |
| State: on | Eingeschaltet seit `{date}`. Danke für deine Unterstützung! | On since `{date}`. Thank you for your support! |
| State: on, without a known date | Eingeschaltet. Danke für deine Unterstützung! | On. Thank you for your support! |
| State: off | Ausgeschaltet – es wird nichts gesendet. | Off – nothing is sent. |
| State: not decided | Noch nicht entschieden – es wird nichts gesendet. | Not decided yet – nothing is sent. |
| Text below the switch | Hilft mir zu sehen, wie viele Menschen EmberDeck nutzen und welche Versionen noch laufen. Übermittelt werden nur eine zufällige Installations-ID und die EmberDeck-Version. | Helps me see how many people use EmberDeck and which versions are still running. Only a random installation ID and the EmberDeck version are sent. |
| Only in copies that never send | Diese Kopie sendet nie (eigener Datenordner, portable Kopie oder Testversion). | This copy never sends (own data folder, portable copy or test version). |
| Community area | See [Community numbers](#community-numbers) | See [Community numbers](#community-numbers) |
| Folded section, opens the [privacy details](#privacy-details-1) | Mehr zum Datenschutz | More about privacy |
| Confirmation after switching on | Danke! Die anonymen Nutzungszahlen sind eingeschaltet. | Thank you! The anonymous usage numbers are on. |
| Confirmation after switching off | Nutzungszahlen ausgeschaltet. Die ID auf diesem PC ist gelöscht. | Usage numbers off. The ID on this PC is deleted. |
