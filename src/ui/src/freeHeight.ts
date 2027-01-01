/** How much of the window's height, from its top, a panel at a button may use: what an on-screen keyboard leaves free, where the
 * browser says so (a pinch that enlarges the page is no keyboard), and above the row of a request that waits (shell/RequestNotice.tsx). */
export function freeHeight(): number {
  const view = window.visualViewport, whole = window.innerHeight;
  const free = view && Math.abs(view.scale - 1) < .02 && whole - view.height > 80 ? Math.round(view.offsetTop + view.height) : whole;
  const pill = document.querySelector("[data-in=row]")?.getBoundingClientRect();
  return pill?.height ? Math.min(free, Math.floor(pill.top)) : free;
}
