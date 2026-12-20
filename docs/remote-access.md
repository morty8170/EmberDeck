# Remote access over a private VPN

EmberDeck can show its dashboard on your phone or tablet **away from home**, for example on the road with mobile data.
This works through a **private VPN** that you set up yourself: **Tailscale** on the PC and on the phone, both signed in
with the same account. This is **optional and off by default**, and it builds on the
[phone and tablet display](phone-and-tablet.md): set that up first.

> [!IMPORTANT]
> So far remote access is checked with automated tests on the PC only. It has not been tried with a real phone over a
> VPN yet. Reports are welcome.

- [What it is and what it is not](#what-it-is-and-what-it-is-not)
- [Requirements](#requirements)
- [Setting it up](#setting-it-up)
- [Pairing over the VPN](#pairing-over-the-vpn)
- [The EmberDeck app (Android)](#the-emberdeck-app-android)
- [State and checks](#state-and-checks)
- [Security](#security)
- [Turning it off](#turning-it-off)
- [Limits](#limits)

## What it is and what it is not

**What it is:** Tailscale puts your own devices into one private network, wherever they are. EmberDeck then answers
on the PC's address in that network, in addition to the home network. Your phone reaches the PC the same way as at
home, with the same pairing and the same rights.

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
| **Phone or tablet** | Tailscale for [Android](https://tailscale.com/download/android) or for [iPhone and iPad](https://tailscale.com/download/ios), signed in with the **same account** as the PC, and connected. The other requirements are the same as in [Phone and tablet](phone-and-tablet.md#requirements). |
| **Firewall** | A second Windows Firewall rule, **EmberDeck Remote Access (VPN)**, only for addresses of the Tailscale network. EmberDeck creates it on your click, after one Windows prompt. |

## Setting it up

Everything is on the PC under **Settings → Remote access** (**Einstellungen → Fernzugriff**, in the group **System**).
The section explains each step and links the official Tailscale pages.

1. **Install Tailscale on the PC and sign in.**
2. **Install Tailscale on the phone and sign in with the same account.** Leave it connected.
3. **Turn on Allow access over VPN** (**Zugriff über VPN erlauben**) in EmberDeck. It is off by default.
4. **Allow the firewall for VPN** (**Firewall für VPN freigeben**): choose **Allow** (**Freigeben**). Windows asks
   once for administrator rights; confirm with **Yes**. Without this rule EmberDeck does not answer over the VPN.
5. **Pair the phone once over the VPN address**, see below.

**State of remote access** (**Stand des Fernzugriffs**) then shows five ticks: **Tailscale adapter found**, **VPN
address present**, **Firewall rule for VPN**, **Access over VPN active** and, after **Check connection** (**Verbindung
prüfen**), **Self-test over the VPN address**. Each line that is not ticked says what to do. The section also shows the
PC's address in the VPN (**Address for on the road**, **Adresse für unterwegs**).

**Optional: the Tailscale name.** Under **Advanced: Tailscale name (MagicDNS)** (**Erweitert: Tailscale-Name
(MagicDNS)**) you can enter the PC's name as the Tailscale app shows it; it ends in `.ts.net`. EmberDeck then also
accepts the page under this name. Without a name only the VPN address works.

## Pairing over the VPN

Browsers keep a pairing **per address**. A phone that you paired over the home network pairs **once more** over the
VPN address. It is then a second device in the device centre; give it its own rights there if you want.

1. On the PC, open **Pair device** (**Gerät koppeln**), for example with **Pair a device over VPN** (**Gerät über VPN
   koppeln**) in the remote access section.
2. Under **Address in the QR code** (**Adresse im QR-Code**), choose **Over VPN** (**Über VPN**). This choice appears
   while access over VPN is active.
3. With Tailscale connected on the phone, scan the QR code, or type the address and pair with the short code, as in
   [Pairing a device](phone-and-tablet.md#pairing-a-device).
4. Confirm the comparison code on the PC.

On an iPhone or iPad the Home Screen app belongs to one address. Add the page to the Home Screen again from the VPN
address and pair it there with the short code; you then have a second icon. The VPN address also works at home, as
long as Tailscale is connected on the phone.

## The EmberDeck app (Android)

The EmberDeck app (version 1.1 or later) learns its **address for on the road** over the USB cable: when you open it
from the PC with **Open and pair** (**Öffnen und koppeln**) while access over VPN is active, EmberDeck gives it the VPN
address too. The app keeps **one** pairing for all ways; no second pairing is needed.

The app tries the cable first, then the Wi-Fi address, then the address for on the road, and switches back to the
Wi-Fi when it can reach it again. On its set-up screen (**Connect to your PC**, **Mit dem PC verbinden**) you can also
type the address for on the road yourself (**Address for on the road (optional)**, **Adresse für unterwegs
(optional)**): the PC's VPN address or its `.ts.net` name, as EmberDeck shows it. The app accepts only addresses of a
private VPN there.

## State and checks

**Not working?** (**Es klappt nicht?**) has the way **On the road (VPN)** (**Unterwegs (VPN)**). Its checks only read:

| Check | What it looks at |
| --- | --- |
| **Tailscale adapter** (**Tailscale-Adapter**) | Whether Windows lists Tailscale's adapter, whether it is connected, and whether it has an address in the Tailscale network. |
| **VPN adapter's network profile** (**Netzwerkprofil des VPN-Adapters**) | How Windows calls the Tailscale adapter. **Private** and **Public** are fine; a company network (domain) is not covered by the rule. |
| **Firewall rule for VPN** (**Firewall-Freigabe für VPN**) | EmberDeck's VPN rule, read again; also whether the last Windows prompt was declined. |
| **Server in the VPN** (**Server im VPN**) | Whether EmberDeck listens on its VPN address. |
| **Server answers over VPN** (**Server antwortet über VPN**) | The PC asks its own server at its VPN address. This shows that the server answers there, not that a phone gets through. |
| **Request from the phone**, **Start of the phone page** | The same as for Wi-Fi: whether a request arrived, and the start errors the phones reported. |

The steps have buttons where EmberDeck can help: **Open remote access** (**Fernzugriff öffnen**) and **Allow the
firewall for VPN** (**Firewall für VPN freigeben**). **Report a problem** (**Problem melden**) lists these checks as
fixed codes only: never the VPN address, the Tailscale name or an adapter name.

Common causes:

| What you see | What to do |
| --- | --- |
| **No Tailscale adapter can be found on the PC** | Install Tailscale for Windows and sign in. |
| **Tailscale is not connected on the PC** | Open Tailscale on the PC and connect; EmberDeck goes on by itself. |
| **The firewall rule for VPN is missing** | Choose **Allow** and confirm the Windows prompt with **Yes**. |
| The phone does not reach the PC | Is Tailscale on the phone connected, with the same account? Phones allow only one VPN at a time: turn off another VPN on the phone. Is the PC on and EmberDeck running? |
| The phone shows **host-mismatch** (421) | Open the address exactly as EmberDeck shows it. A Tailscale name works only after you entered it under **Advanced: Tailscale name (MagicDNS)**. |
| The page asks to pair again | Browsers keep the pairing per address: pair once over the VPN address. |

## Security

- **Off by default.** Nothing changes until you turn on **Allow access over VPN** and create the firewall rule.
- **Only the Tailscale network.** EmberDeck answers only on the PC's own address in the Tailscale network (addresses in
  100.64/10, or `fd7a:115c:a1e0::/48`), only on Tailscale's adapter, never on all addresses. The firewall rule
  **EmberDeck Remote Access (VPN)** allows only TCP to EmberDeck's port, only for EmberDeck's program, and only from and
  to addresses of the Tailscale network. It covers private and public networks, because Windows usually calls the
  Tailscale adapter **Public**. The rule of the home network stays as it is.
- **Same pairing and rights.** Every device pairs with the comparison code you confirm on the PC, signs in with its
  own key, and may do on the road exactly what it may do at home. Change rights under **Devices & layouts**
  (**Geräte & Layouts**). Wrong pairing attempts lock out the address that sent them, with a limit for all addresses
  together.
- **Encryption.** EmberDeck does not use HTTPS here. The VPN encrypts the connection between your devices; the phone
  shows **Over VPN – encrypted by the VPN** (**Über VPN – verschlüsselt durch das VPN**) in the strip above the cards.
- **Who is in your Tailscale network.** Every device in your Tailscale network can reach EmberDeck's page and try to
  pair, but only a pairing you confirm on the PC gets in. If you share your Tailscale network with other people or
  devices, keep that in mind, or limit access with Tailscale's own rules.
- Details in the [threat model](security/THREAT_MODEL.md) (German, entry T38) and in [Privacy](PRIVACY.md).

## Turning it off

- Turn off **Allow access over VPN**: EmberDeck stops answering over the VPN at once. The home network and the USB
  cable stay as they are.
- **Remove the rule for VPN** (**Freigabe für VPN entfernen**) deletes the firewall rule (Windows asks first).
- Remove the devices you paired over the VPN in the device centre if you no longer use them.
- Uninstalling EmberDeck removes the VPN firewall rule too; the installer never creates it.

## Limits

- The PC must be on and awake, and EmberDeck must run. Remote access does not wake the PC.
- On the road the page uses mobile data while it is open.
- The VPN app must stay connected on the phone. Phones allow only one VPN at a time.
- Browsers and Home Screen apps pair once more over the VPN address (a second device). The EmberDeck app keeps its
  pairing.
- Only Tailscale is supported. Other VPNs are not recognised, and EmberDeck never uses their addresses.
- No HTTPS; the VPN encrypts the connection.
- Not yet tried with a real phone over a VPN.
