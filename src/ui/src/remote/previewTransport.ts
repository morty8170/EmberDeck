// The transport of the phone page as the device center shows it (remote.html#preview in a frame of the panel): the panel
// window is its host. It answers init with the PC's own profile and state, forwards the live data and answers the
// read commands (preview/previewHost.ts); the page never talks to the host itself. Both sides accept only each other:
// here only messages from the parent window of this page's own origin, and the page sends only to that origin. The
// preview shares the panel's local storage and never writes it (localWrites.ts).
import { blockLocalWrites } from "../localWrites";
import type { HostRequest, HostTransport, TransportState } from "../transportTypes";

type Page = Pick<Window, "parent" | "location" | "addEventListener"> & { localStorage?: Storage };

export function createPreviewTransport(page: Page = window): HostTransport {
  blockLocalWrites(page);
  // Not in a frame (opened on its own): there is no host, and a message of the page to itself is no host message.
  const framed = page.parent !== (page as unknown);
  const handlers = new Set<(data: unknown) => void>();
  page.addEventListener("message", (event: MessageEvent) => {
    if (!framed || event.origin !== page.location.origin || event.source !== page.parent) return;
    // What belongs together comes as one message (a list), so the page draws it at once.
    for (const frame of Array.isArray(event.data) ? event.data as unknown[] : [event.data]) for (const handler of [...handlers]) handler(frame);
  });
  const state: TransportState = framed ? "open" : "closed";
  return {
    kind: "preview",
    send(msg: HostRequest) { if (framed) page.parent.postMessage(msg, page.location.origin); },
    onMessage(handler) { handlers.add(handler); },
    ready: () => framed,
    // The panel is there for as long as the frame is; the state does not change.
    onState(fn) { fn(state); return () => undefined; },
  };
}
