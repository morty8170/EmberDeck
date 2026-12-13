// Entry of the phone page (remote.html). Everything here runs before any other part of the interface is evaluated: the
// page decides its role, chooses its transport and only then loads the interface (a dynamic import, so no module of
// the interface – which may write local storage or bind the bridge at load – runs earlier).
//
// - At the panel's own origin (https://emberdeck.local) this file is the device center's preview, and only inside the
//   frame that carries the preview's marker (pageRole.ts). There local storage is the panel's: writes are blocked at
//   once, whatever the page turns out to be, and fragment parameters such as #pair= are never read. Any other frame or
//   window there stays empty.
// - Elsewhere (the PC's network address, or 127.0.0.1 over USB) it is a phone or tablet: the socket transport to
//   ws(s)://<host>/ws, with the key kept on the device; the QR code's secret is taken from #pair= and removed at once.
//   It never falls back to the WebView2 transport.
import { blockLocalWrites } from "./localWrites";
import { setTransport } from "./transport";
import { currentDevice } from "./remote/device";
import { pageRole, PANEL_ORIGIN } from "./remote/pageRole";
import { socketUrl, takePairSecret } from "./remote/pairing";
import { createPreviewLink, createSocketLink, type RemoteLink } from "./remote/remoteLink";

const role = pageRole(window);
if (location.origin === PANEL_ORIGIN) blockLocalWrites(window);

let link: RemoteLink | null = null;
let pairSecret: string | null = null;
if (role === "preview") link = createPreviewLink(window);
else if (role === "remote") {
  pairSecret = takePairSecret(window);
  link = createSocketLink({ url: socketUrl(location), form: currentDevice().form });
}
if (link && role !== "inert") {
  setTransport(link.transport, role);
  const chosen = link;
  void import("./remote/RemoteApp").then(({ startRemote }) => startRemote(document.getElementById("root")!, chosen, pairSecret));
}
