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
// - Editing a layout in the preview (preview-edit/) is loaded only in the preview role, before the interface starts so
//   it hears the panel's first `{t:"edit"}`; a phone or tablet never loads it, and its loader refuses there
//   (notOnPhone.ts, rulings R35/R36, previewOnly.test.tsx).
import { blockLocalWrites } from "./localWrites";
import { notOnPhone } from "./notOnPhone";
import { setTransport } from "./transport";
import { currentDevice } from "./remote/device";
import { handleLoadFailure } from "./remote/loadFailure";
import { pageRole, PANEL_ORIGIN } from "./remote/pageRole";
import { socketUrl, takePairSecret } from "./remote/pairing";
import type { PreviewEditing } from "./remote/previewEdit";
import { createPreviewLink, createSocketLink, type RemoteLink } from "./remote/remoteLink";

const role = pageRole(window);
if (location.origin === PANEL_ORIGIN) blockLocalWrites(window);

let link: RemoteLink | null = null;
let pairSecret: string | null = null;
let editing: Promise<PreviewEditing | undefined> | undefined;
if (role === "preview") {
  const preview = createPreviewLink(window);
  link = preview;
  // The role first: the guarded loader below checks it. Without the editing the preview still shows, only not editable.
  setTransport(preview.transport, role);
  editing = notOnPhone("remote/preview-edit/previewEditing.tsx", () => import("./remote/preview-edit/previewEditing"))()
    .then((m) => m.attachPreviewEditing(preview.transport), () => undefined);
} else if (role === "remote") {
  pairSecret = takePairSecret(window);
  link = createSocketLink({ url: socketUrl(location), form: currentDevice().form });
}
if (link && role !== "inert") {
  setTransport(link.transport, role);
  const chosen = link;
  void Promise.all([import("./remote/RemoteApp"), editing])
    .then(([{ startRemote }, edits]) => startRemote(document.getElementById("root")!, chosen, pairSecret, edits))
    // The interface's file did not load: reload once for the current files, never in a loop (remote/loadFailure.ts).
    .catch((error: unknown) => {
      if (typeof reportError === "function") reportError(error);
      let storage: Storage | undefined;
      try { storage = sessionStorage; } catch { storage = undefined; }
      handleLoadFailure({ root: document.getElementById("root"), storage, reload: () => location.reload(), language: navigator.language ?? "", now: Date.now() });
    });
}
