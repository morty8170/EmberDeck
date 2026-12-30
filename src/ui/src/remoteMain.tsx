// Entry of the phone page (remote.html). Everything here runs before any other part of the interface is evaluated: the
// page decides its role, chooses its transport and only then loads the interface (a dynamic import, so no module of
// the interface – which may write local storage or bind the bridge at load – runs earlier).
//
// - At the panel's own origin (https://emberdeck.local) this file is the PC's live preview of a device, and only inside the
//   frame that carries the preview's marker (pageRole.ts). There local storage is the panel's: writes are blocked at
//   once, whatever the page turns out to be, and fragment parameters such as #pair= are never read. Any other frame or
//   window there stays empty.
// - Elsewhere (the PC's network address, or 127.0.0.1 over USB) it is a phone or tablet: the socket transport to
//   ws(s)://<host>/ws, with the key kept on the device; the QR code's secret is taken from #pair= and removed at once.
//   It never falls back to the WebView2 transport.
// - The start is signalled on <html data-boot> (remote/bootCodes.ts) for public/assets/boot.js, which shows a notice with
//   a code when the entry never runs; the entry itself says when the interface's file takes too long (E-LOAD-TIMEOUT).
import "./inputKind";
import { blockLocalWrites } from "./localWrites";
import { setTransport } from "./transport";
import { bootGerman, bootState, LOAD_TIMEOUT_MS, markBoot } from "./remote/bootCodes";
import { forgetSlowStart } from "./remote/bootLog";
import { currentDevice, FRAGMENT_REACHES_HOME_SCREEN } from "./remote/device";
import { takeHandover } from "./remote/handover";
import { takeHeldPair, type HeldPair } from "./remote/heldPair";
import { iconSecret } from "./remote/homeIcon";
import { handleLoadFailure, showLoadTimeout } from "./remote/loadFailure";
import { pageRole, PANEL_ORIGIN } from "./remote/pageRole";
import { cablePage, socketUrl, takePairSecret } from "./remote/pairing";
import { createPreviewLink, createSocketLink, type RemoteLink } from "./remote/remoteLink";
import { refreshStart } from "./remote/road";

const role = pageRole(window);
document.documentElement.dataset.ultra = "classic";
document.documentElement.dataset.device = currentDevice().platform;
// An iPhone's Home Screen app has a page of its own size and a status bar that blurs what stands below it (remote.css).
if (currentDevice().platform === "iphone" && currentDevice().standalone) document.documentElement.dataset.homeApp = "iphone";
if (location.origin === PANEL_ORIGIN) blockLocalWrites(window);
// boot.js found the browser too old and says so, or shows its diagnosis view (#diag): nothing starts over it (no
// transport, no pairing, no sign-in).
const tooOld = bootState() === "old" || bootState() === "diag";
if (!tooOld) markBoot("module");
const root = () => document.getElementById("root");
let storage: Storage | undefined;
try { storage = sessionStorage; } catch { storage = undefined; }
let local: Storage | undefined;
try { local = localStorage; } catch { local = undefined; }
const german = bootGerman(local, navigator.language ?? "");

let link: RemoteLink | null = null;
let pairSecret: string | null = null;
// A pairing this page loaded anew for (PairScreen.tsx). A QR code scanned just now is newer and wins.
let held: HeldPair | null = null;
if (tooOld) {
  // Nothing: no transport, no #pair= taken, no interface (boot.js's notice stays).
} else if (role === "preview") {
  link = createPreviewLink(window);
} else if (role === "remote") {
  pairSecret = takePairSecret(window);
  const waited = takeHeldPair(Date.now());
  if (!pairSecret) held = waited;
  if (FRAGMENT_REACHES_HOME_SCREEN) ({ pairSecret, held } = iconSecret({ pairSecret, held }, currentDevice()));
  // The remote access's one-time handover from a page at home (#handover=, removed from the address at once).
  const handover = takeHandover(window);
  link = createSocketLink({ url: socketUrl(location), form: currentDevice().form, handover });
}
if (link && role !== "inert") {
  setTransport(link.transport, role);
  const chosen = link;
  let settled = false;
  // A file that hangs (no answer, no error) would leave the page dark for good: after LOAD_TIMEOUT_MS a notice with
  // "Neu laden"; the page keeps waiting, and the interface replaces the notice if the file still arrives.
  // Over the USB cable (the phone's 127.0.0.1) the notices ask about the cable, not the Wi-Fi.
  const cable = cablePage(location);
  const slow = window.setTimeout(() => { const r = root(); if (!settled && r) showLoadTimeout(r, german, () => location.reload(), cable); }, LOAD_TIMEOUT_MS);
  void import("./remote/RemoteApp")
    .then(({ startRemote }) => {
      settled = true;
      window.clearTimeout(slow);
      startRemote(root()!, chosen, pairSecret, held);
      markBoot("mounted");
      // Started after all: a "takes long" notice of this load (E-BOOT-TIMEOUT, E-LOAD-TIMEOUT) was no failure.
      forgetSlowStart();
    })
    // The interface's file did not load: reload once for the current files, never in a loop (remote/loadFailure.ts).
    .catch((error: unknown) => {
      settled = true;
      window.clearTimeout(slow);
      // The entry handles this itself (reload, E-LOAD-FAILED or, for a file the browser cannot read, E-BROWSER-OLD): boot.js
      // must not show E-BOOT-ERROR for the report first.
      markBoot("failed");
      if (typeof reportError === "function") reportError(error);
      handleLoadFailure({ root: root(), storage, reload: () => location.reload(), renew: refreshStart, language: german ? "de" : "en", now: Date.now(), cable, error });
    });
} else if (!tooOld) {
  // A frame at the panel's origin that is neither the preview nor a phone: it shows nothing, not even the loading text.
  root()?.replaceChildren();
  markBoot("idle");
}
