// Small rules without React or the host bridge, so they can be tested on their own.

/** Commands that open a Windows file or folder dialog (pick, import, export, folder scan): the person may take minutes
 *  to choose, and the host cannot cancel an open dialog. */
export const opensDialog = (method: string) => /^([a-z]+\.(pick[A-Za-z]*|import|export|scanFolder)|capture\.folder)$/.test(method);
/** How long the dashboard waits for the host. Answering an agent request, a file dialog and the Spotify sign-in in the
 *  browser (the host listens up to 5 minutes) take as long as the person needs; everything else answers within seconds.
 *  A shortcut asks inside its own call and may pause for a minute after that; "shortcut.start" of a device keeps the usual
 *  time, because a call made without a connection waits as long as this and would start something much later.
 *  A device's new task or note shows on its card until then: the host answers after 5 seconds at the latest. */
export const timeoutFor = (method: string) =>
  method === "request.answer" || method === "shortcut.run" || method === "shortcut.try" || opensDialog(method) ? 600_000 : method === "spotify.signIn" ? 330_000 : /^(lists|notes)\./.test(method) ? 10_000 : 90_000;

/** Spotify extras on a media card, only where they fit: the heart from 240 px width, the library button from 320 px,
 * the next three titles on large cards from 640 px height (below that the cover and transport need the room). Without
 * a card size (the media dialog) everything is shown. */
export const spotifyExtras = (size?: { width: number; height: number }, expanded = false) => ({
  heart: !size || size.width >= 240,
  library: !size || size.width >= 320,
  next: expanded && (!size || (size.height >= 640 && size.width >= 380)),
});
