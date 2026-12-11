// Small rules without React or the host bridge, so they can be tested on their own.

/** How long the dashboard waits for the host. Answering an agent request and the Spotify sign-in in the browser (the
 *  host listens up to 5 minutes) take as long as the person needs; everything else answers within seconds. */
export const timeoutFor = (method: string) =>
  method === "request.answer" ? 600_000 : method === "spotify.signIn" ? 330_000 : 90_000;

/** Spotify extras on a media card, only where they fit: the heart from 240 px width, the library button from 320 px,
 * the next three titles on large cards from 640 px height (below that the cover and transport need the room). Without
 * a card size (the media dialog) everything is shown. */
export const spotifyExtras = (size?: { width: number; height: number }, expanded = false) => ({
  heart: !size || size.width >= 240,
  library: !size || size.width >= 320,
  next: expanded && (!size || (size.height >= 640 && size.width >= 380)),
});
