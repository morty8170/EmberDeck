// Which role the phone page (remote.html) takes, decided once before anything else of the page is loaded
// (remoteMain.tsx). The panel's virtual host https://emberdeck.local serves the same file for the device center's
// preview frame; any other frame there (a web wallpaper frame may navigate itself to this address, the frame rule allows
// it for every frame) or a window of its own must not act: no transport, no pairing, no fragment parameters. On the
// PC's network address (or 127.0.0.1 over USB) the page is a phone or tablet.
export type PageRole = "remote" | "preview" | "inert";

/** The dashboard's origin (UiSecurity.PreviewPage in the host). */
export const PANEL_ORIGIN = "https://emberdeck.local";
/** Set by PreviewFrame on its iframe; a same-origin page can read its frame element. */
export const PREVIEW_MARKER = "data-emberdeck-preview";

export interface PageLike {
  location: { origin: string; hash: string };
  parent: unknown;
  frameElement?: Pick<Element, "hasAttribute"> | null;
}

export function pageRole(page: PageLike): PageRole {
  if (page.location.origin !== PANEL_ORIGIN) return "remote";
  let frame: Pick<Element, "hasAttribute"> | null | undefined;
  try { frame = page.frameElement; } catch { frame = null; }
  const framed = page.parent !== page;
  return framed && page.location.hash === "#preview" && !!frame?.hasAttribute(PREVIEW_MARKER) ? "preview" : "inert";
}
