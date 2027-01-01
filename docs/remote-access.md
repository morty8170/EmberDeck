# Remote access over a private VPN

Your paired phones and tablets can reach EmberDeck **away from home** too, for example on the road with mobile data.
This works through a **private VPN** that you set up yourself: **Tailscale** on the PC and on the phone, both signed in
with the same account. You switch it on once on the PC, and the devices you already paired use it with **the same
pairing and the same rights**: no second pairing, no second address to handle. This is **optional and off by
default**, and it builds on the [phone and tablet display](phone-and-tablet.md): set that up first.

> [!IMPORTANT]
> So far remote access is checked with automated tests and, for the EmberDeck app, in the Android emulator only. It has not
> been tried with a real phone over a VPN yet. Reports are welcome.

- [What it is and what it is not](#what-it-is-and-what-it-is-not)
- [Requirements](#requirements)
- [Setting it up](#setting-it-up)
- [On the phone](#on-the-phone)
- [State and checks](#state-and-checks)
- [Security](#security)
- [Turning it off](#turning-it-off)
- [Limits](#limits)

## What it is and what it is not

**What it is:** Tailscale puts your own devices into one private network, wherever they are. EmberDeck then also answers
on the PC's address in that network and tells every paired device that address over its existing, signed connection.

**What it is not:**

- No port forwarding in your router and no open access from the internet. Only devices in your own Tailscale network
  reach the PC.
- No cloud service of EmberDeck's. EmberDeck has no server of its own in between.
- EmberDeck does **not** install, control or ask Tailscale. It does not call Tailscale's programs or its web service; it
  only sees Tailscale's network adapter in Windows. You install, sign in to and update Tailscale yourself.

Tailscale is a product of another company. It is free for personal use; the terms are on the
[Tailscale website](https://tailscale.com/pricing).

## Requirements

| | |
| --- | --- |
| **PC** | EmberDeck with **Phone & tablet** (**Handy & Tablet**) turned on, and [Tailscale for Windows](https://tailscale.com/download/windows), signed in. The PC must be on and not asleep, and EmberDeck must run. |
| **Phone or tablet** | Paired with EmberDeck at home as usual. Tailscale for [Android](https://tailscale.com/download/android) or for [iPhone and iPad](https://tailscale.com/download/ios), signed in with the **same account** as the PC, and connected. |
| **Firewall** | A second Windows Firewall rule, **EmberDeck Remote Access (VPN)**, only for addresses of the Tailscale network. EmberDeck creates it on your click, after one Windows prompt. |

## Setting it up

Everything is on the PC under **Settings → Phone & tablet**, at the bottom in the part **On the road (via Tailscale)**
(**Einstellungen → Handy & Tablet → Unterwegs (über Tailscale)**). **How to set up Tailscale** (**So richtest du
Tailscale ein**) there folds out the steps and the official Tailscale pages.

1. **Install Tailscale on the PC and sign in.**
2. **Install Tailscale on the phone and sign in with the same account.** Leave it connected.
3. **Turn on Reachable on the road too** (**Auch unterwegs erreichbar**). It is off by default.
4. **Allow the firewall for VPN**: choose **Allow** (**Freigeben**) in the list below the switch. Windows asks once for
   administrator rights; confirm with **Yes**. Without this rule EmberDeck does not answer over the VPN.

That is all on the PC. The list below the switch shows five ticks: **Tailscale adapter found**, **VPN address present**,
**Firewall rule for VPN**, **Access over VPN active** and, after **Check connection** (**Verbindung prüfen**),
**Self-test over the VPN address**. Each line that is not ticked says what to do.

**Optional: the Tailscale name.** Under **Advanced: Tailscale name (MagicDNS)** (**Erweitert: Tailscale-Name
(MagicDNS)**) you can enter the PC's name as the Tailscale app shows it; it ends in `.ts.net`. Devices then open
EmberDeck on the road by this name instead of the VPN address.

Pairing does not change: **Pair a device** (**Gerät koppeln**) still pairs at home: Android in the EmberDeck app over
the USB cable, iPhone and iPad over Wi-Fi.

## On the phone

**The EmberDeck app (Android, version 1.1 or later)** needs nothing: as soon as it is connected to the PC, the PC tells
it the address for on the road over its signed connection. The app keeps it with the same pairing and switches by itself:
the cable first, then the Wi-Fi, then the way through Tailscale, and back to the Wi-Fi when it can reach it again. When
you turn the remote access off, the app drops that way at its next connection. When a newer version of the app is ready
on the PC, the app says so on the road too; it is installed [over the USB cable only](phone-and-tablet.md#updating-it).

**In a browser** (Safari on iPhone and iPad, also as an icon on the home screen, and an Android browser you paired before
the app was the way) nothing has to be done either. While the page is connected to the PC at home, it learns the address
for on the road over its signed connection and keeps it with its pairing. When the PC does not answer at home, the page
tries the VPN address beside it by itself, and it goes back when home answers again: it looks each time you open it, and
once a minute while it is in front. The page, its pairing and its icon stay the same: no question, no second icon, no
browser bars, no new pairing. The device's menu then says **Over VPN – encrypted by the VPN** (**Über VPN –
verschlüsselt durch das VPN**) under **Connection** (**Verbindung**).

Two things to know:

- **Open EmberDeck once at home** on the device after you turned on **Reachable on the road too**, and leave it open for
  some seconds. It learns the way then, and the browser keeps the page, so that the icon also opens on the road.
- **After an EmberDeck update on the PC** the page loads anew at home. If the phone is on the road at that moment, the
  new page opens at the PC's VPN address instead, signed in by itself as the same device. On an iPhone or iPad the
  browser's bars show there until you open EmberDeck at home again.

## State and checks

<p align="center"><img src="media/remote-access.webp" width="80%" alt="Settings, Phone and tablet, On the road (via Tailscale): the switch Reachable on the road too is on, and the checks show the adapter, the VPN address, the firewall rule, access over the VPN and the self-test as done (demo values)"></p>

**Not working?** (**Es klappt nicht?**) has the way **On the road (VPN)** (**Unterwegs (VPN)**). Its checks only read:

| Check | What it looks at |
| --- | --- |
| **Tailscale adapter** (**Tailscale-Adapter**) | Whether Windows lists Tailscale's adapter, whether it is connected, and whether it has an address in the Tailscale network. |
| **VPN adapter's network profile** (**Netzwerkprofil des VPN-Adapters**) | How Windows calls the Tailscale adapter. **Private** and **Public** are fine; a company network (domain) is not covered by the rule. |
| **Firewall rule for VPN** (**Firewall-Freigabe für VPN**) | EmberDeck's VPN rule, read again; also whether the last Windows prompt was declined. |
| **Server in the VPN** (**Server im VPN**) | Whether EmberDeck listens on its VPN address. |
| **Server answers over VPN** (**Server antwortet über VPN**) | The PC asks its own server at its VPN address. This shows that the server answers there, not that a phone gets through. |
| **Request from the phone**, **Start of the phone page** | The same as for Wi-Fi: whether a request arrived, and the start errors the phones reported. |

The steps have buttons where EmberDeck can help: **Open the road settings** (**Unterwegs-Einstellungen öffnen**) and
**Allow the firewall for VPN** (**Firewall für VPN freigeben**). **Report a problem** (**Problem melden**) lists these
checks as fixed codes only: never the VPN address, the Tailscale name or an adapter name.

Common causes:

| What you see | What to do |
| --- | --- |
| **No Tailscale adapter can be found on the PC** | Install Tailscale for Windows and sign in. |
| **Tailscale is not connected on the PC** | Open Tailscale on the PC and connect; EmberDeck goes on by itself. |
| **The firewall rule for VPN is missing** | Choose **Allow** and confirm the Windows prompt with **Yes**. |
| The phone does not reach the PC on the road | Is Tailscale on the phone connected, with the same account? Phones allow only one VPN at a time: turn off another VPN on the phone. Is the PC on and EmberDeck running? |
| The icon does not open on the road, or the page says **PC not reachable** (**PC nicht erreichbar**) there although the VPN is connected | Open EmberDeck once at home and leave it open for some seconds, so the device knows the way and keeps the page. |
| A page asks to pair at the VPN address | Open EmberDeck again as usual, with its icon or the address of home. Or, on an iPhone or iPad, pair there with the code from the PC. |
| An Android browser shows **EmberDeck app for Android** (**EmberDeck-App für Android**) | A new Android device uses the EmberDeck app. A browser you paired before opens EmberDeck again at the address of home. |
| The phone shows **host-mismatch** (421) | Open the address exactly as EmberDeck shows it. A Tailscale name works only after you entered it under **Advanced: Tailscale name (MagicDNS)**. |

## Security

- **Off by default.** Nothing changes until you turn on **Reachable on the road too** and create the firewall rule.
- **Only the Tailscale network.** EmberDeck answers only on the PC's own address in the Tailscale network (addresses in
  100.64/10, or `fd7a:115c:a1e0::/48`), only on Tailscale's adapter, never on all addresses. The firewall rule
  **EmberDeck Remote Access (VPN)** allows only TCP to EmberDeck's port, only for EmberDeck's program, and only from and
  to addresses of the Tailscale network. It covers private and public networks, because Windows usually calls the
  Tailscale adapter **Public**. The rule of the home network stays as it is.
- **The address comes signed.** A device learns the address for on the road only over its signed-in connection, with a
  signature of that connection's key; nothing else on the network can point it elsewhere. The app keeps it only from a
  page it trusts with its key. "Off" reaches the devices only when you turn the remote access off: while it is on, they
  keep the way even if Tailscale or EmberDeck does not run for a while.
- **Only the PC with the device's key counts there.** At the VPN address the page signs in with its own key, which never
  goes over the network, and the PC has to prove that it knows it too. Whatever else might answer there gets no
  connection, runs no code in the page and cannot end the pairing. From the page of home, EmberDeck accepts only this
  sign-in at its VPN address: no pairing, no handover, and it names the address in the page's security rules only while
  the remote access runs. The page itself and its code always come from the address of home.
- **The handover is single use.** It is needed only when the PC was updated while the phone is on the road: the page then
  asks the PC for a one-time code over its signed connection and works out the handover from it with its own key, so the
  code alone is worth nothing. The handover is valid for one minute and once, only for that device and only on the VPN
  address; too many failed tries pause it for everyone. The page on the VPN address gets a credential of its own for the
  same device, which works only over the VPN; the key of home is never copied. Removing the device on the PC ends both.
- **Same rights.** A device may do on the road exactly what it may do at home. Change rights under **Phone & tablet →
  device → Settings → Rights** (**Handy & Tablet → Gerät → Einstellungen → Rechte**). Wrong pairing attempts lock out
  the address that sent them, with a limit for all addresses together.
- **Encryption.** EmberDeck does not use HTTPS here. The VPN encrypts the connection between your devices; the phone
  says **Over VPN – encrypted by the VPN** in its menu under **Connection**.
- **Who is in your Tailscale network.** Every device in your Tailscale network can reach EmberDeck's page and try to
  pair, but only a pairing you confirm on the PC, or a handover from a device paired before, gets in. If you share your
  Tailscale network with other people or devices, keep that in mind, or limit access with Tailscale's own rules.
- Details in the [threat model](security/THREAT_MODEL.md) (German, entry T38) and in [Privacy](PRIVACY.md).

## Turning it off

- Turn off **Reachable on the road too**: EmberDeck stops answering over the VPN at once and tells the connected devices
  that the way is gone. The home network and the USB cable stay as they are.
- **Remove the rule for VPN** (**Freigabe für VPN entfernen**) deletes the firewall rule (Windows asks first).
- Uninstalling EmberDeck removes the VPN firewall rule too; the installer never creates it.

## Limits

- The PC must be on and awake, and EmberDeck must run. Remote access does not wake the PC.
- On the road the page uses mobile data while it is open.
- An iPhone or iPad cannot send photos and files to the PC on the road; that works at home. The EmberDeck app sends them on the
  road, too.
- The VPN app must stay connected on the phone. Phones allow only one VPN at a time.
- The browser must have kept the page for the icon to open on the road. Browsers delete what they keep when space runs out
  or after a long time without use; then open EmberDeck once at home again.
- On the road the PC's pictures come from another address than the page, so cards do not take their colour from the album
  cover there.
- Only Tailscale is supported. Other VPNs are not recognised, and EmberDeck never uses their addresses.
- No HTTPS; the VPN encrypts the connection.
- Checked with automated tests and, for the EmberDeck app, in the Android emulator; the browser way not yet with a real
  iPhone or iPad.
